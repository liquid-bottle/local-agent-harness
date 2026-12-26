#Requires -Version 7.0
[CmdletBinding()]
param([switch] $Check)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$codexHome = if ($env:CODEX_HOME) { $env:CODEX_HOME } else { Join-Path $HOME '.codex' }
$skillHome = Join-Path $HOME '.agents/skills'
$globalFile = Join-Path $codexHome 'AGENTS.md'
$target = Join-Path $root '.agents/skills'
$link = Join-Path $skillHome 'harness'
$template = Join-Path $root 'templates/CodexGlobal.md'
$text = [IO.File]::ReadAllText($template).Replace('{{HARNESS}}', $root.Replace('\','/'))
if ($root.Contains("'") -or ![IO.Path]::IsPathFullyQualified($codexHome)) {
    throw '请使用绝对路径，Harness 所在路径不能含英文单引号。'
}
foreach ($path in $root, $target, $codexHome, $skillHome) {
    $item = Get-Item -LiteralPath $path -Force
    if (!$item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "要求使用普通目录 $path"
    }
}
if (Test-Path -LiteralPath (Join-Path $codexHome 'AGENTS.override.md')) {
    throw '已有用户级 AGENTS.override.md，保留现状。'
}
$existing = Get-Item -LiteralPath $globalFile -Force -ErrorAction SilentlyContinue
if ($existing -and ($existing.PSIsContainer -or ($existing.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
    [IO.File]::ReadAllText($globalFile) -cne $text)) {
    throw "用户级指令已有其他内容，未覆盖 $globalFile"
}
$current = Get-Item -LiteralPath $link -Force -ErrorAction SilentlyContinue
if ($current -and ($current.LinkType -notin 'Junction','SymbolicLink' -or
    $current.ResolveLinkTarget($true).FullName -ne $target)) {
    throw "技能入口已指向别处，未覆盖 $link"
}
if ($Check -and (!$existing -or !$current)) { throw '用户级指令或技能入口尚未安装。' }

if (!$current) {
    $type = if ($IsWindows) { 'Junction' } else { 'SymbolicLink' }
    $null = New-Item -ItemType $type -Path $link -Target $target
}
if (!$existing) {
    $stream = [IO.File]::Open($globalFile, 'CreateNew', 'Write', 'None')
    try {
        $bytes = [Text.Encoding]::UTF8.GetBytes($text)
        $stream.Write($bytes, 0, $bytes.Length)
    } finally { $stream.Dispose() }
}
if ([IO.File]::ReadAllText($globalFile) -cne $text -or
    (Get-Item -LiteralPath $link -Force).ResolveLinkTarget($true).FullName -ne $target) {
    throw '指令或技能目录核验失败。'
}
[pscustomobject]@{ Instructions = $globalFile; Skills = $link; Source = $target }
