#Requires -Version 7.0
$ErrorActionPreference = 'Stop'
$tool = Join-Path (Split-Path -Parent $PSScriptRoot) 'scripts/Test-HarnessDesign.ps1'
foreach ($pair in @(
    @{fg='#ffffff';bg='#000000';ratio=21;normal=$true;large=$true}
    @{fg='#777777';bg='#FFFFFF';ratio=4.4781;normal=$false;large=$true}
    @{fg='#FFFFFF';bg='#767676';ratio=4.5422;normal=$true;large=$true}
    @{fg='#eeeeee';bg='#eeeeee';ratio=1;normal=$false;large=$false}
)) {
    $result = & $tool -Foreground $pair.fg -Background $pair.bg
    if ($result.Ratio -ne $pair.ratio -or $result.NormalTextAA -ne $pair.normal -or
        $result.LargeTextAA -ne $pair.large -or $result.NonText3to1 -ne $pair.large) { throw '对比度或分级错误。' }
}

$temp = (Get-Item ([IO.Path]::GetTempPath())).FullName
$work = Join-Path $temp ('harness-design-' + [guid]::NewGuid().ToString('N'))
$null = [IO.Directory]::CreateDirectory($work)
function Add-CheckPart([string] $Name,[string] $Body) {
    $entry = $archive.CreateEntry($Name)
    $writer = [IO.StreamWriter]::new($entry.Open())
    try { $writer.Write($Body) } finally { $writer.Dispose() }
}
try {
    $pdfPath = $null
    $docxPath = Join-Path $work '排版样本.docx'
    $archive = [IO.Compression.ZipFile]::Open($docxPath,'Create')
    try {
        Add-CheckPart 'word/document.xml' @'
<d:document xmlns:d="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><d:body>
  <d:p><d:pPr><d:sectPr><d:pgSz d:w="11906" d:h="16838"/></d:sectPr></d:pPr><d:r><d:t>样本正文不能输出</d:t></d:r></d:p>
  <d:tbl>
    <d:tr><d:trPr><d:tblHeader/></d:trPr><d:tc><d:p/></d:tc></d:tr>
    <d:tr><d:trPr><d:tblHeader d:val="true"/><d:trHeight d:hRule="atLeast" d:val="500"/></d:trPr><d:tc><d:p/></d:tc></d:tr>
    <d:tr><d:trPr><d:tblHeader d:val="0"/><d:trHeight d:hRule="exact" d:val="280"/></d:trPr><d:tc><d:p><d:r><d:br d:type="page"/></d:r></d:p></d:tc></d:tr>
    <d:tr><d:trPr><d:tblHeader/></d:trPr><d:tc><d:p/></d:tc></d:tr>
  </d:tbl>
  <d:tbl><d:tr><d:trPr><d:tblHeader d:val="off"/></d:trPr><d:tc><d:p><d:r><d:br/><d:lastRenderedPageBreak/></d:r></d:p></d:tc></d:tr></d:tbl>
  <d:sectPr><d:pgSz d:w="16838" d:h="11906"/><d:pgMar d:left="1440" d:right="1440" d:top="720" d:bottom="720" d:gutter="180"/></d:sectPr>
</d:body></d:document>
'@
    } finally { $archive.Dispose() }
    $before = (Get-FileHash -LiteralPath $docxPath).Hash
    $word = & $tool -ProjectRoot $work -Path '排版样本.docx'
    if ($null -ne $word.PageCount -or !$word.NeedsVisualReview -or $word.Sections.Count -ne 2 -or
        $word.Sections[0].WidthMm -ne 210 -or $null -ne $word.Sections[0].LeftMm -or
        $word.Sections[1].WidthMm -ne 297 -or $word.Sections[1].HeightMm -ne 210 -or
        $word.Sections[1].LeftMm -ne 25.4 -or $word.Sections[1].BottomMm -ne 12.7 -or
        $word.Sections[1].GutterMm -ne 3.2) { throw 'Word 纸张、页边或未知页数判断有误。' }
    if ($word.Tables.Count -ne 2 -or $word.Tables[0].RowCount -ne 4 -or
        $word.Tables[0].HeaderRows -ne 2 -or ($word.Tables[0].FixedHeightRows -join ',') -ne '3' -or
        $word.Tables[0].PageBreaks -ne 1 -or $word.Tables[1].HeaderRows -ne 0 -or
        $word.Tables[1].FixedHeightRows.Count -ne 0 -or $word.Tables[1].PageBreaks -ne 0 -or
        ($word | ConvertTo-Json -Depth 6).Contains('样本正文') -or (Get-FileHash -LiteralPath $docxPath).Hash -ne $before) {
        throw 'Word 连续表头、固定行高、手动分页或只读边界有误。'
    }
    try { $null = & $tool -ProjectRoot $work -Path '排版样本.docx' -TextSample 'abc'; throw 'Word 未拒绝文字抽查。' }
    catch { if ($_.Exception.Message -notmatch '只适用于 PDF') { throw } }
    $path = Join-Path $work '示例 文件.pptx'
    $archive = [IO.Compression.ZipFile]::Open($path,'Create')
    try {
        Add-CheckPart 'ppt/presentation.xml' '<presentation xmlns:r="urn:rel"><sldIdLst><sldId id="5" r:id="second"/><sldId id="7" r:id="first"/></sldIdLst><sldSz cx="8000" cy="4500"/></presentation>'
        Add-CheckPart 'ppt/_rels/presentation.xml.rels' '<Relationships><Relationship Id="first" Type="urn:test/slide" Target="slides/slide1.xml"/><Relationship Id="second" Type="urn:test/slide" Target="/ppt/slides/slide2.xml"/></Relationships>'
        Add-CheckPart 'ppt/slides/slide1.xml' '<sld><spTree><sp><spPr><xfrm><off x="0" y="0"/><ext cx="8000" cy="4500"/></xfrm></spPr><r><rPr sz="2400"><latin typeface="Body Sans"/><ea typeface="Book CJK"/></rPr><t>样本 A</t></r><r><rPr sz="2000"><latin typeface="Body Sans"/></rPr><t>12.8</t></r></sp></spTree></sld>'
        Add-CheckPart 'ppt/slides/slide2.xml' '<sld><spTree><sp><spPr><xfrm><off x="100" y="0"/><ext cx="8000" cy="4500"/></xfrm></spPr><r><rPr sz="1400"><latin typeface="Body Sans"/><ea typeface="+mn-ea"/></rPr><t>不输出正文</t></r><r><t>继承</t></r></sp></spTree></sld>'
    } finally { $archive.Dispose() }
    $before = (Get-FileHash -LiteralPath $path).Hash
    $result = & $tool -ProjectRoot $work -Path '示例 文件.pptx'
    if ($result.PageCount -ne 2 -or !$result.NeedsVisualReview -or $result.Pages[1].Flags.Count -or
        $result.Pages[0].SmallRuns -ne 1 -or $result.Pages[0].OutsideBoxes -ne 1 -or
        $result.Pages[0].Flags -notcontains 'inherited-size' -or
        ($result | ConvertTo-Json -Depth 6) -match '不输出正文' -or (Get-FileHash -LiteralPath $path).Hash -ne $before) {
        throw '放映顺序、提示位置、继承字号或只读边界不符。'
    }
    if ($result.Pages[0].UnresolvedEastAsianRuns -ne 2 -or 'check-east-asian-font' -notin $result.Pages[0].Flags -or
        $result.Pages[0].EastAsianFonts.Count -ne 0 -or $result.Pages[1].UnresolvedEastAsianRuns -ne 0 -or
        ($result.Pages[1].EastAsianFonts -join ',') -cne 'Book CJK' -or ($result.Pages[1].LatinFonts -join ',') -cne 'Body Sans') {
        throw '显式中西文字体、主题引用与继承没有区分开。'
    }
    $adjusted = & $tool -ProjectRoot $work -Path '示例 文件.pptx' -MinSlidePt 12
    if ($adjusted.Pages[0].SmallRuns) { throw '自定义字号门槛没有生效。' }
    # 不附带二进制样本。使用最小 PDF 同时验证有文字页和空页。
    if (Get-Command pdftotext -CommandType Application -ErrorAction SilentlyContinue) {
        $pdfPath = Join-Path $work 'proof.pdf'
        $stream = 'BT /F1 14 Tf 20 60 Td (PrintProof) Tj ET'
        $objects = @(
            '<< /Type /Catalog /Pages 2 0 R >>'
            '<< /Type /Pages /Count 2 /Kids [3 0 R 4 0 R] /MediaBox [0 0 180 120] >>'
            '<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>'
            '<< /Type /Page /Parent 2 0 R /Resources << >> >>'
            '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
            "<< /Length $($stream.Length) >>`nstream`n$stream`nendstream"
        )
        $pdf = "%PDF-1.4`n"
        $xref = "xref`n0 7`n0000000000 65535 f `n"
        for ($i = 0; $i -lt $objects.Count; $i++) {
            $xref += $pdf.Length.ToString('D10') + " 00000 n `n"
            $pdf += "$($i + 1) 0 obj`n$($objects[$i])`nendobj`n"
        }
        $pdf += $xref + "trailer`n<< /Root 1 0 R /Size 7 >>`nstartxref`n$($pdf.Length)`n%%EOF`n"
        [IO.File]::WriteAllText($pdfPath,$pdf,[Text.Encoding]::ASCII)
        $proof = & $tool -ProjectRoot $work -Path 'proof.pdf'
        if ($proof.PageCount -ne 2 -or !$proof.NeedsVisualReview -or $proof.Pages[0].TextFragments -lt 1 -or
            $proof.Pages[0].WidthMm -ne 63.5 -or $proof.Pages[0].HeightMm -ne 42.3 -or
            $proof.Pages[0].Flags.Count -or 'check-text-layer' -notin $proof.Pages[1].Flags -or
            ($proof | ConvertTo-Json -Depth 6).Contains('PrintProof') -or [IO.File]::ReadAllText($pdfPath) -cne $pdf) {
            throw 'PDF 文本层、空页或只读边界判断有误。'
        }
        $sample = & $tool -ProjectRoot $work -Path 'proof.pdf' -TextSample 'Print Proof','MissingCode','printproof'
        if ($sample.TextChecks.Count -ne 3 -or $sample.TextChecks[2].Pages.Count -ne 0 -or ($sample.TextChecks[0].Pages -join ',') -ne '1' -or
            $sample.TextChecks[1].Pages.Count -ne 0 -or $sample.TextChecks[1].Number -ne 2 -or
            ($sample | ConvertTo-Json -Depth 8) -match 'PrintProof|MissingCode') {
            throw 'PDF 摘录定位或隐私边界错误。'
        }
        foreach ($invalid in '   ',('a' * 257)) {
            try { $null = & $tool -ProjectRoot $work -Path 'proof.pdf' -TextSample $invalid; throw '未拒绝无效的抽样。' }
            catch { if ($_.Exception.Message -notmatch '非空短句') { throw } }
        }
        if (Get-Command pdffonts -CommandType Application -ErrorAction SilentlyContinue) {
            $report = $proof.FontReport
            if ($report.Status -ne 'checked' -or $report.Entries.Count -ne 1 -or
                $report.Entries[0].Name -cne 'Helvetica' -or $report.Entries[0].Embedded -ne $false -or
                $report.Entries[0].Subset -ne $false -or $report.Entries[0].UnicodeMap -ne $false -or
                $report.UnembeddedCount -ne 1 -or $report.NoMapCount -ne 1) {
                throw '未嵌入和无显式映射应能独立检出。'
            }
        } elseif ($proof.FontReport.Status -ne 'unavailable') { throw '缺少字体工具时必须明确标出。' }
        if ([IO.File]::ReadAllText($pdfPath) -cne $pdf) { throw '抽查改变了 PDF。' }
        'PDF 双页样本检查通过。'
    } else {
        '无 pdftotext，未执行 PDF 实样检查。'
    }
    try { $null = & $tool -ProjectRoot $work -Path '示例 文件.pptx' -TextSample 'word'; throw '演示未拒绝文字抽查。' }
    catch { if ($_.Exception.Message -notmatch '只适用于 PDF') { throw } }
    try { $null = & $tool -ProjectRoot $work -Path '../file.pdf'; throw '接受了项目外文件。' }
    catch { if ($_.Exception.Message -notmatch '上级路径') { throw } }
} finally {
    if ((Resolve-Path -LiteralPath $work).ProviderPath -cne $work -or
        (Split-Path -Leaf $work) -cnotmatch '^harness-design-[a-f0-9]{32}$') { throw '样本目录范围不明。' }
    if ($path -and (Test-Path -LiteralPath $path)) { Remove-Item -LiteralPath $path }
    if ($docxPath -and (Test-Path -LiteralPath $docxPath)) { Remove-Item -LiteralPath $docxPath }
    if ($pdfPath -and (Test-Path -LiteralPath $pdfPath)) { Remove-Item -LiteralPath $pdfPath }
    [IO.Directory]::Delete($work)
}
'设计检查通过，已核对颜色、Word 版面和表格、放映顺序、字体声明、文本框及只读边界。'
