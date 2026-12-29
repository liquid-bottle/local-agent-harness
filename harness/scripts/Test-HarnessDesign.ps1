#Requires -Version 7.0
[CmdletBinding(PositionalBinding=$false)]
param(
    [Parameter(Mandatory,ParameterSetName='Color')][ValidatePattern('\A#[\da-fA-F]{6}\z')][string] $Foreground,
    [Parameter(Mandatory,ParameterSetName='Color')][ValidatePattern('\A#[\da-fA-F]{6}\z')][string] $Background,
    [Parameter(Mandatory,ParameterSetName='File')][ValidateNotNullOrEmpty()][string] $Path,
    [Parameter(ParameterSetName='File')][ValidateRange(1,100)][double] $MinSlidePt = 18,
    [Parameter(ParameterSetName='File')][ValidateCount(1,12)][string[]] $TextSample,
    [Parameter(ParameterSetName='File')][string] $ProjectRoot = $PWD.ProviderPath
)

$ErrorActionPreference = 'Stop'
function Get-RelativeLuminance([string] $Color) {
    $linear = foreach ($offset in 1,3,5) {
        $x = [Convert]::ToInt32($Color.Substring($offset,2),16) / 255.0
        if ($x -le 0.04045) { $x / 12.92 } else { [Math]::Pow(($x + 0.055) / 1.055,2.4) }
    }
    0.2126 * $linear[0] + 0.7152 * $linear[1] + 0.0722 * $linear[2]
}

if ($PSCmdlet.ParameterSetName -eq 'Color') {
    $a = Get-RelativeLuminance $Foreground
    $b = Get-RelativeLuminance $Background
    $ratio = ([Math]::Max($a,$b) + 0.05) / ([Math]::Min($a,$b) + 0.05)
    # 显示用的小数不能代替判据，4.499 仍低于普通正文的门槛。
    return [pscustomobject]@{
        Foreground=$Foreground; Background=$Background; Ratio=[Math]::Round($ratio,4)
        NormalTextAA=($ratio -ge 4.5); LargeTextAA=($ratio -ge 3); NonText3to1=($ratio -ge 3)
    }
}

$root = & (Join-Path $PSScriptRoot 'Resolve-HarnessRoot.ps1') -ProjectRoot $ProjectRoot
. (Join-Path $PSScriptRoot 'lib/project-files.ps1')
$file = Get-HarnessLocalFile -Root $root -Path $Path

function Read-DesignXml($Stream) {
    $settings = [Xml.XmlReaderSettings]::new()
    $settings.DtdProcessing = 'Ignore'
    $settings.XmlResolver = $null
    $settings.MaxCharactersInDocument = 32MB
    $reader = [Xml.XmlReader]::Create($Stream,$settings)
    try {
        $xml = [Xml.XmlDocument]::new()
        $xml.XmlResolver = $null
        $xml.Load($reader)
        $xml
    } finally { $reader.Dispose() }
}

function Read-OfficePart([string] $Name) {
    $entry = $archive.GetEntry($Name)
    if (!$entry -or $entry.Length -gt 32MB) { throw '文件结构不完整或 XML 过大。' }
    $stream = $entry.Open()
    try { Read-DesignXml $stream } finally { $stream.Dispose() }
}

function Get-WordChecks {
    $doc = Read-OfficePart 'word/document.xml'
    $uri = $doc.DocumentElement.NamespaceURI
    if ($uri -cnotin 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
                     'http://purl.oclc.org/ooxml/wordprocessingml/main') { throw '无法识别 Word 文档格式。' }
    $ns = [Xml.XmlNamespaceManager]::new($doc.NameTable)
    $ns.AddNamespace('w',$uri)
    $body = $doc.SelectSingleNode('/w:document/w:body',$ns)
    if (!$body) { throw '找不到 Word 正文。' }

    # 只报 XML 中明示的尺寸。缺省、继承和非缇值留给实际排版引擎。
    function Get-WordMillimetres($Node,[string]$Name) {
        if (!$Node) { return $null }
        $value = $Node.GetAttribute($Name,$uri)
        if ($value -cmatch '^-?[0-9]+$') { [Math]::Round([double]$value * 25.4 / 1440,1) }
    }
    $sections = @(foreach ($s in $body.SelectNodes('./w:sectPr | .//w:p/w:pPr/w:sectPr',$ns)) {
        $size = $s.SelectSingleNode('w:pgSz',$ns)
        $margin = $s.SelectSingleNode('w:pgMar',$ns)
        [pscustomobject]@{
            WidthMm = Get-WordMillimetres $size 'w'
            HeightMm = Get-WordMillimetres $size 'h'
            TopMm = Get-WordMillimetres $margin 'top'
            BottomMm = Get-WordMillimetres $margin 'bottom'
            LeftMm = Get-WordMillimetres $margin 'left'
            RightMm = Get-WordMillimetres $margin 'right'
            GutterMm = Get-WordMillimetres $margin 'gutter'
        }
    })
    $index = 0
    $tables = @(foreach ($table in $body.SelectNodes('.//w:tbl',$ns)) {
        $index++
        $rows = $table.SelectNodes('w:tr',$ns)
        $headers = 0
        $fixed = @(for ($i=0; $i -lt $rows.Count; $i++) {
            $props = $rows[$i].SelectSingleNode('w:trPr',$ns)
            if (!$props) { continue }
            $header = $props.SelectSingleNode('w:tblHeader',$ns)
            if ($headers -eq $i -and $header -and
                $header.GetAttribute('val',$uri) -in '','true','1','on') { $headers++ }
            if ($props.SelectSingleNode('w:trHeight[@w:hRule="exact"]',$ns)) { $i+1 }
        })
        [pscustomobject]@{
            Table=$index; RowCount=$rows.Count; HeaderRows=$headers; FixedHeightRows=$fixed
            PageBreaks=$table.SelectNodes('w:tr/w:tc/w:p//w:br[@w:type="page"]',$ns).Count
        }
    })
    # 不能从缓存分页位置或文档属性推断重排后的页数。
    [pscustomobject]@{PageCount=$null; NeedsVisualReview=$true; Sections=$sections; Tables=$tables}
}

function Get-SlideChecks {
    $deck = Read-OfficePart 'ppt/presentation.xml'
    $rels = Read-OfficePart 'ppt/_rels/presentation.xml.rels'
    $size = $deck.SelectSingleNode('/*/*[local-name()="sldSz"]')
    if ([long]$size.cx -le 0 -or [long]$size.cy -le 0) { throw '缺少幻灯片尺寸。' }
    $targets = @{}
    foreach ($rel in $rels.DocumentElement.ChildNodes) {
        if ($rel.Type -match '/slide$' -and $rel.TargetMode -ne 'External' -and
            $rel.Target -cmatch '^(?:/ppt/)?(slides/[^/\\]+\.xml)$') {
            $targets[$rel.Id] = 'ppt/' + $Matches[1]
        }
    }
    $index = 0
    foreach ($id in $deck.SelectNodes('/*/*[local-name()="sldIdLst"]/*[local-name()="sldId"]')) {
        $ref = $id.SelectSingleNode('@*[local-name()="id" and namespace-uri()!=""]').Value
        if (!$ref -or !$targets[$ref]) { throw '无法按放映顺序找到页，需手动核对。' }
        $slide = Read-OfficePart $targets[$ref]
        $index++
        $flags = @()
        $known = 0
        $outside = 0
        $small = 0
        $latin = [Collections.Generic.HashSet[string]]::new()
        $eastAsian = [Collections.Generic.HashSet[string]]::new()
        $unresolved = 0
        $runs = @($slide.SelectNodes('//*[local-name()="r" and *[local-name()="t" and normalize-space()]]'))
        foreach ($run in $runs) {
            $props = $run.SelectSingleNode('./*[local-name()="rPr"]')
            $font = $null
            $cjk = $null
            if ($props) {
                $font = $props.GetAttributeNode('sz')
                $cjk = $props.SelectSingleNode('./*[local-name()="ea"]/@typeface').Value
                $face = $props.SelectSingleNode('./*[local-name()="latin"]/@typeface').Value
                if ($face -and !$face.StartsWith('+')) { $null = $latin.Add($face) }
            }
            # 主题、母版与字体回退都可能决定最终字形。这里只列直接声明。
            if ($cjk -and !$cjk.StartsWith('+')) { $null = $eastAsian.Add($cjk) }
            elseif ($run.InnerText -match '[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff]|[\ud840-\ud88f][\udc00-\udfff]') { $unresolved++ }
            if ($font) {
                $known++
                if ([long]$font.Value -lt $MinSlidePt * 100) { $small++ }
            }
        }
        # 仅判断顶层、未旋转、明确给出位置和尺寸的文字框。图片出血不计入。
        foreach ($shape in $slide.SelectNodes('//*[local-name()="spTree"]/*[local-name()="sp" and .//*[local-name()="t" and normalize-space()]]')) {
            $x = $shape.SelectSingleNode('./*[local-name()="spPr"]/*[local-name()="xfrm"]')
            if (!$x.off -or !$x.ext -or [long]$x.rot -ne 0) { continue }
            if ([long]$x.off.x -lt 0 -or [long]$x.off.y -lt 0 -or
                [long]$x.off.x + [long]$x.ext.cx -gt [long]$size.cx -or
                [long]$x.off.y + [long]$x.ext.cy -gt [long]$size.cy) { $outside++ }
        }
        if (!$runs.Count) { $flags += 'check-text-layer' }
        if ($outside) { $flags += 'box-outside' }
        if ($small) { $flags += 'small-text' }
        if ($known -lt $runs.Count) { $flags += 'inherited-size' }
        if ($unresolved) { $flags += 'check-east-asian-font' }
        [pscustomobject]@{
            Page=$index; Flags=$flags; ExplicitSizes=$known; SmallRuns=$small; OutsideBoxes=$outside
            LatinFonts=@($latin | Sort-Object); EastAsianFonts=@($eastAsian | Sort-Object); UnresolvedEastAsianRuns=$unresolved
        }
    }
}

function Get-PdfFontReport {
    # pdffonts 缺失时，仍保留 pdftotext 的页级结果。未检查的数量不能报成零。
    $result = [pscustomobject]@{
        Status='unavailable'; Entries=@(); UnembeddedCount=$null; NoMapCount=$null
    }
    $tool = Get-Command pdffonts -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (!$tool) { return $result }
    $result.Status = 'failed'
    try { $rows = @(& $tool.Source $file.FullName 2>$null) }
    catch { return $result }
    if ($LASTEXITCODE -ne 0 -or $rows.Count -lt 2 -or $rows[0] -notmatch 'emb\s+sub\s+uni\s+object ID') { return $result }

    $result.Status = 'checked'
    # 类型列可含空格，文件中的字体名可能带子集前缀。无法识别的行不作安全判断。
    $pattern = '^(?<name>.+?)\s+(?:Type 1C?|Type 3|TrueType|CID Type 0C?|CID TrueType|unknown)(?: \(OT\))?\s+\S+\s+' +
               '(?<emb>yes|no)\s+(?<sub>yes|no)\s+(?<uni>yes|no)\s+\d+\s+\d+\s*$'
    $result.Entries = @(foreach ($row in ($rows | Select-Object -Skip 2)) {
        if (!$row.Trim()) { continue }
        if ($row -notmatch $pattern) { $result.Status = 'partial'; continue }
        [pscustomobject]@{
            Name=$Matches.name.Trim(); Embedded=($Matches.emb -eq 'yes')
            Subset=($Matches.sub -eq 'yes'); UnicodeMap=($Matches.uni -eq 'yes')
        }
    })
    if ($result.Status -eq 'checked') {
        $result.UnembeddedCount = @($result.Entries | Where-Object { !$_.Embedded }).Count
        $result.NoMapCount = @($result.Entries | Where-Object { !$_.UnicodeMap }).Count
    }
    $result
}

function Get-PdfChecks {
    $tool = Get-Command pdftotext -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (!$tool) { throw '检查 PDF 需要 Poppler 的 pdftotext。当前未检查，请用可用的阅读器实际渲染。' }
    $lines = & $tool.Source -enc UTF-8 -bbox-layout $file.FullName - 2>$null
    if ($LASTEXITCODE -ne 0 -or !$lines) { throw '无法提取 PDF 的文字位置，请检查文件是否加密或损坏。' }
    $inputText = [IO.StringReader]::new([string]::Join([Environment]::NewLine,[string[]]$lines))
    try { $pdf = Read-DesignXml $inputText } finally { $inputText.Dispose() }
    $index = 0
    foreach ($page in $pdf.SelectNodes('//*[local-name()="page"]')) {
        $index++
        $flags = @()
        $outside = 0
        $words = $page.SelectNodes('.//*[local-name()="word"]')
        foreach ($word in $words) {
            if ([double]$word.xMin -lt -0.5 -or [double]$word.yMin -lt -0.5 -or
                [double]$word.xMax -gt [double]$page.width + 0.5 -or
                [double]$word.yMax -gt [double]$page.height + 0.5) { $outside++ }
        }
        if ($checks.Count) {
            # 只在同一文本块中匹配，忽略排版空白，不拼接不同栏或跨页内容。
            foreach ($block in $page.SelectNodes('.//*[local-name()="block"]')) {
                $characters = $block.InnerText -replace '\s',''
                for ($i = 0; $i -lt $checks.Count; $i++) {
                    if ($characters.Contains($samples[$i]) -and $index -notin $checks[$i].Pages) {
                        $checks[$i].Pages += $index
                    }
                }
            }
        }
        if (!$words.Count) { $flags += 'check-text-layer' }
        if ($page.InnerText.Contains([char]0xfffd)) { $flags += 'replacement-character' }
        if ($outside) { $flags += 'text-outside' }
        [pscustomobject]@{
            Page=$index; Flags=$flags; TextFragments=$words.Count; OutsideFragments=$outside
            WidthMm=[Math]::Round([double]$page.width * 25.4 / 72,1)
            HeightMm=[Math]::Round([double]$page.height * 25.4 / 72,1)
        }
    }
}

if ($file.Extension -in '.pptx','.docx') {
    if ($TextSample) { throw '文字抽查只适用于 PDF，请传入导出的 PDF。' }
    $archive = [IO.Compression.ZipFile]::OpenRead($file.FullName)
    try {
        if ($file.Extension -eq '.docx') { return Get-WordChecks }
        $pages = @(Get-SlideChecks)
    } finally { $archive.Dispose() }
} elseif ($file.Extension -eq '.pdf') {
    $samples = @(foreach ($sample in $TextSample) {
        if ([string]::IsNullOrWhiteSpace($sample) -or $sample.Length -gt 256) { throw '请用不超过 256 个字符的非空短句抽查。' }
        $sample -replace '\s',''
    })
    $checks = @(for ($i = 0; $i -lt $samples.Count; $i++) {
        [pscustomobject]@{Number=$i+1; Pages=@()}
    })
    $pages = @(Get-PdfChecks)
} else { throw '仅支持 DOCX、PDF 或 PPTX。其他版式可先导出 PDF。' }
if (!$pages.Count) { throw '没有找到可核对的页面。' }
$report = [ordered]@{PageCount=$pages.Count; NeedsVisualReview=$true; Pages=$pages}
if ($file.Extension -eq '.pdf') {
    $report.FontReport = Get-PdfFontReport
    $report.TextChecks = $checks
}
[pscustomobject]$report
