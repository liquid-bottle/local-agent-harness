#Requires -Version 7.0
[CmdletBinding(PositionalBinding=$false)]
param(
    [Parameter(Mandatory,ParameterSetName='Color')][ValidatePattern('\A#[\da-fA-F]{6}\z')][string] $Foreground,
    [Parameter(Mandatory,ParameterSetName='Color')][ValidatePattern('\A#[\da-fA-F]{6}\z')][string] $Background,
    [Parameter(Mandatory,ParameterSetName='File')][ValidateNotNullOrEmpty()][string] $Path,
    [Parameter(ParameterSetName='File')][ValidateRange(1,100)][double] $MinSlidePt = 18,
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

function Read-SlidePart([string] $Name) {
    $entry = $archive.GetEntry($Name)
    if (!$entry -or $entry.Length -gt 32MB) { throw '演示文件结构不完整或 XML 过大。' }
    $stream = $entry.Open()
    try { Read-DesignXml $stream } finally { $stream.Dispose() }
}

function Get-SlideChecks {
    $deck = Read-SlidePart 'ppt/presentation.xml'
    $rels = Read-SlidePart 'ppt/_rels/presentation.xml.rels'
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
        $slide = Read-SlidePart $targets[$ref]
        $index++
        $flags = @()
        $known = 0
        $outside = 0
        $small = 0
        $runs = @($slide.SelectNodes('//*[local-name()="r" and *[local-name()="t" and normalize-space()]]'))
        foreach ($run in $runs) {
            $font = $run.SelectSingleNode('./*[local-name()="rPr"]/@sz')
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
        [pscustomobject]@{
            Page=$index; Flags=$flags; ExplicitSizes=$known; SmallRuns=$small; OutsideBoxes=$outside
        }
    }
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
        if (!$words.Count) { $flags += 'check-text-layer' }
        if ($page.InnerText.Contains([char]0xfffd)) { $flags += 'replacement-character' }
        if ($outside) { $flags += 'text-outside' }
        [pscustomobject]@{Page=$index; Flags=$flags; TextFragments=$words.Count; OutsideFragments=$outside}
    }
}

if ($file.Extension -eq '.pptx') {
    $archive = [IO.Compression.ZipFile]::OpenRead($file.FullName)
    try { $pages = @(Get-SlideChecks) } finally { $archive.Dispose() }
} elseif ($file.Extension -eq '.pdf') {
    $pages = @(Get-PdfChecks)
} else { throw '仅支持 PDF 或 PPTX。其他版式可先导出 PDF。' }
if (!$pages.Count) { throw '没有找到可核对的页面。' }
[pscustomobject]@{PageCount=$pages.Count; NeedsVisualReview=$true; Pages=$pages}
