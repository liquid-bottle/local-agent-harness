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
    $path = Join-Path $work '示例 文件.pptx'
    $archive = [IO.Compression.ZipFile]::Open($path,'Create')
    try {
        Add-CheckPart 'ppt/presentation.xml' '<presentation xmlns:r="urn:rel"><sldIdLst><sldId id="5" r:id="second"/><sldId id="7" r:id="first"/></sldIdLst><sldSz cx="8000" cy="4500"/></presentation>'
        Add-CheckPart 'ppt/_rels/presentation.xml.rels' '<Relationships><Relationship Id="first" Type="urn:test/slide" Target="slides/slide1.xml"/><Relationship Id="second" Type="urn:test/slide" Target="/ppt/slides/slide2.xml"/></Relationships>'
        Add-CheckPart 'ppt/slides/slide1.xml' '<sld><spTree><sp><spPr><xfrm><off x="0" y="0"/><ext cx="8000" cy="4500"/></xfrm></spPr><r><rPr sz="2400"/><t>sample</t></r></sp></spTree></sld>'
        Add-CheckPart 'ppt/slides/slide2.xml' '<sld><spTree><sp><spPr><xfrm><off x="100" y="0"/><ext cx="8000" cy="4500"/></xfrm></spPr><r><rPr sz="1400"/><t>不输出正文</t></r><r><t>继承</t></r></sp></spTree></sld>'
    } finally { $archive.Dispose() }
    $before = (Get-FileHash -LiteralPath $path).Hash
    $result = & $tool -ProjectRoot $work -Path '示例 文件.pptx'
    if ($result.PageCount -ne 2 -or !$result.NeedsVisualReview -or $result.Pages[1].Flags.Count -or
        $result.Pages[0].SmallRuns -ne 1 -or $result.Pages[0].OutsideBoxes -ne 1 -or
        $result.Pages[0].Flags -notcontains 'inherited-size' -or
        ($result | ConvertTo-Json -Depth 6) -match '不输出正文' -or (Get-FileHash -LiteralPath $path).Hash -ne $before) {
        throw '放映顺序、提示位置、继承字号或只读边界不符。'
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
            $proof.Pages[0].Flags.Count -or 'check-text-layer' -notin $proof.Pages[1].Flags -or
            ($proof | ConvertTo-Json -Depth 6).Contains('PrintProof') -or [IO.File]::ReadAllText($pdfPath) -cne $pdf) {
            throw 'PDF 文本层、空页或只读边界判断有误。'
        }
        'PDF 双页样本检查通过。'
    } else {
        '无 pdftotext，未执行 PDF 实样检查。'
    }
    try { $null = & $tool -ProjectRoot $work -Path '../file.pdf'; throw '接受了项目外文件。' }
    catch { if ($_.Exception.Message -notmatch '上级路径') { throw } }
} finally {
    if ((Resolve-Path -LiteralPath $work).ProviderPath -cne $work -or
        (Split-Path -Leaf $work) -cnotmatch '^harness-design-[a-f0-9]{32}$') { throw '样本目录范围不明。' }
    if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path }
    if ($pdfPath -and (Test-Path -LiteralPath $pdfPath)) { Remove-Item -LiteralPath $pdfPath }
    [IO.Directory]::Delete($work)
}
'设计检查通过，已核对颜色门槛、放映顺序、文本框、继承字号及只读边界。'
