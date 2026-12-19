#Requires -Version 7.0
[CmdletBinding(PositionalBinding = $false)]
param(
    [Parameter(Mandatory)][ValidateNotNullOrEmpty()][string[]] $Path,
    [Parameter(Mandatory)][ValidateNotNullOrEmpty()][string] $Question,
    [Parameter(Mandatory)][ValidateNotNullOrEmpty()][string] $Criteria,
    [ValidatePattern('\A[0-9a-fA-F]{64}\z')][string] $ExpectedId,
    [switch] $AsObject,
    [ValidateNotNullOrEmpty()][string] $ProjectRoot = $PWD.ProviderPath
)

# 只计算指定文件的摘要。输出不含文件正文，不调用其他客户端。
$ErrorActionPreference = 'Stop'
if (!$Question.Trim() -or !$Criteria.Trim()) { throw '复核问题和验收条件都要填写。' }
$root = & (Join-Path $PSScriptRoot 'Resolve-HarnessRoot.ps1') -ProjectRoot $ProjectRoot
$files = [Collections.Generic.SortedDictionary[string,string]]::new([StringComparer]::Ordinal)
foreach ($file in $Path) {
    $relative = $file.Replace('\', '/') -replace '^\./', ''
    if ($relative -match '[:`\x00-\x1f]' -or [IO.Path]::IsPathRooted($relative)) {
        throw '请使用项目内的相对路径。'
    }
    $full = $root
    foreach ($part in $relative.Split('/')) {
        if (!$part -or $part.EndsWith('.') -or $part.EndsWith(' ') -or
            $part -match '^(\.harness|\.git|\.env(\..*)?)$') {
            throw '不接受空段、上级路径、项目私有记录或环境文件。'
        }
        $full = Join-Path $full $part
        $item = Get-Item -LiteralPath $full -Force
        if ($item.LinkType -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw '复核材料不能经过符号链接或目录联接。'
        }
    }
    if ($item.PSIsContainer) { throw "请逐个指定文件，不能传目录 $relative" }
    if (!$files.ContainsKey($relative)) {
        $files[$relative] = (Get-FileHash -Algorithm SHA256 -LiteralPath $full).Hash.ToLowerInvariant()
    }
}

$lines = foreach ($entry in $files.GetEnumerator()) {
    '- `{0}`  SHA256 `{1}`' -f $entry.Key, $entry.Value
}
$body = @"
## 独立复核

$Question

验收条件

$Criteria

只读下面列出的材料，不修改文件、不外发、不转派。先核对各文件的 SHA256。拿不到材料、版本不同或无法核对时说清缺口，别猜结论。

$($lines -join "`n")

请回传本次复核编号、实际检查范围、结论和证据位置。发现问题请给最小反例、预期和实际结果。区分亲自复现、静态判断和未验证项。没有发现问题也请说明检查范围。
"@
$body = $body.Replace("`r`n", "`n")
$sha = [Security.Cryptography.SHA256]::Create()
try {
    $digest = $sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($body))
} finally {
    $sha.Dispose()
}
$id = [BitConverter]::ToString($digest).Replace('-', '').ToLowerInvariant()
if ($ExpectedId -and $ExpectedId -ne $id) {
    throw '复核编号不符。材料、问题、验收条件或模板已变化，请重新核对。'
}
$prompt = "复核编号 $id`n`n$body"
if ($AsObject) {
    [pscustomobject]@{ Id = $id; Prompt = $prompt }
} else {
    $prompt
}
