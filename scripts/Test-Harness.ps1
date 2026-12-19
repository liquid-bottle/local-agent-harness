#Requires -Version 7.0
[CmdletBinding()]
param([switch] $Offline)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$agents = Get-Item -LiteralPath (Join-Path $root 'AGENTS.md')
$skills = @(Get-ChildItem -LiteralPath (Join-Path $root '.agents/skills') -Directory)
if (!$skills.Count) { throw '没有找到本地技能。' }

function Get-HarnessLinks([System.IO.FileInfo] $File, [string] $Text) {
    $pattern = '\[[^\]\r\n]*\]\((?:<(?<path>[^>\r\n]+)>|(?<path>[^\s)]+))(?:[ \t]+["''][^\r\n]*?["''])?\)'
    foreach ($link in [regex]::Matches($Text, $pattern)) {
        $target = ($link.Groups['path'].Value -split '[#?]', 2)[0]
        if (!$target -or $target -match '^(?:[a-z][a-z0-9+.-]+:|//)') { continue }
        $path = [IO.Path]::GetFullPath([uri]::UnescapeDataString($target), $File.DirectoryName)
        if (!(Test-Path -LiteralPath $path)) { throw "$($File.FullName) 的链接失效 $target" }
        $path
    }
}

$body = [IO.File]::ReadAllText($agents.FullName).Replace("`r`n", "`n").Trim()
if (!$body) { throw 'AGENTS.md 为空。' }
$links = @(Get-HarnessLinks $agents $body)
foreach ($document in 'HARNESS.md', 'COLLABORATION.md', 'DISPATCH.md', 'LEARNING.md', 'evals/README.md') {
    $guide = Get-Item -LiteralPath (Join-Path $root $document)
    $null = Get-HarnessLinks $guide ([IO.File]::ReadAllText($guide.FullName))
}
$imports = @{ 'CLAUDE.md' = '@AGENTS.md'; 'GEMINI.md' = '@./AGENTS.md' }
foreach ($entry in $imports.GetEnumerator()) {
    $lines = @(Get-Content -LiteralPath (Join-Path $root $entry.Key))
    if ($lines.Count -ne 1 -or $lines[0] -cne $entry.Value) {
        throw "$($entry.Key) 应仅含一行 $($entry.Value)。"
    }
}
foreach ($skill in $skills) {
    $file = Get-Item -LiteralPath (Join-Path $skill.FullName 'SKILL.md')
    $text = [IO.File]::ReadAllText($file.FullName).Replace("`r`n", "`n")
    $header = [regex]::Match($text, '(?s)\A---\n(.*?)\n---(?:\n|$)').Groups[1].Value
    $name = [regex]::Match($header, '(?m)^name:[ \t]*(.*)$').Groups[1].Value.Trim().Trim('"', "'")
    # 区分引号内的井号与行尾注释。多行描述取缩进内容，单独的 | 或 > 仍算空值。
    $field = [regex]::Match($header, '(?m)^description:[ \t]*(.*)((?:\n(?:[ \t].*)?)*)')
    $description = $field.Groups[1].Value.Trim()
    if ($description -match '^([''"])(.*)\1(?:[ \t]+#.*)?$') {
        $description = $Matches[2].Trim()
    } else {
        $description = ($description -replace '(?:^|[ \t]+)#.*$', '').Trim()
        if ($description -match '^[>|][+-]?$') { $description = $field.Groups[2].Value.Trim() }
    }
    if ($name -cne $skill.Name) { throw "$($file.FullName) 的 name 与目录名不符。" }
    if (!$description -or $description -match '^(?:null|~)$|^\[TODO:') { throw "$name 缺少有效的 description。" }
    if ($file.FullName -notin $links) { throw "AGENTS.md 没有链接到 $name 的 SKILL.md。" }
    $null = Get-HarnessLinks $file $text
}

"本地检查通过，已检查 $($skills.Count) 个技能及文档链接。"
if ($Offline) { return }

Push-Location -LiteralPath $root
try {
    $json = codex debug prompt-input 2>$null | Out-String
    if ($LASTEXITCODE -ne 0) { throw "codex debug prompt-input 失败，退出码 $LASTEXITCODE。" }
    try { $items = $json | ConvertFrom-Json }
    catch { throw '无法解析 codex debug prompt-input 的 JSON。' }
} finally {
    Pop-Location
}

$prompt = ($items.content.text -join "`n").Replace("`r`n", "`n")
$count = [regex]::Matches($prompt, [regex]::Escape($body)).Count
if ($count -ne 1) { throw "AGENTS.md 全文在提示中出现 $count 次，应为 1 次。" }

# 每次按清单中声明的根目录展开别名，其他目录的同名技能不能代替本地技能。
$developer = ($items | Where-Object role -eq 'developer').content.text -join "`n"
$section = [regex]::Match($developer, '(?s)<skills_instructions>(.*?)### Available skills\r?\n(.*?)</skills_instructions>')
$catalog = $section.Groups[2].Value
if (!$catalog) { throw '未找到 Codex 技能清单。' }
$roots = @{}
foreach ($line in [regex]::Matches($section.Groups[1].Value, '(?m)^- `([^`\r\n]+)` = `([^`\r\n]+)`\r?$')) {
    $roots[$line.Groups[1].Value] = $line.Groups[2].Value
}
$comparison = if ($IsWindows) { [StringComparison]::OrdinalIgnoreCase } else { [StringComparison]::Ordinal }
# Codex 可能按同一物理目录去重，只保留用户级的入口。必须核实联接目标。
$shared = Get-Item -LiteralPath (Join-Path $HOME '.agents/skills/harness') -Force -ErrorAction SilentlyContinue
$viaShared = $shared -and $shared.LinkType -in 'Junction','SymbolicLink' -and
    $shared.ResolveLinkTarget($true).FullName.Equals((Join-Path $root '.agents/skills'), $comparison)
foreach ($skill in $skills) {
    $expected = Join-Path $skill.FullName 'SKILL.md'
    $pattern = "(?m)^- $([regex]::Escape($skill.Name)):[ \t]+[^\r\n]*?\(file:[ \t]+([^\r\n]+)\)[ \t]*\r?$"
    $found = $false
    foreach ($entry in [regex]::Matches($catalog, $pattern)) {
        $path = $entry.Groups[1].Value
        if (![IO.Path]::IsPathFullyQualified($path)) {
            $parts = $path -split '[/\\]', 2
            if ($parts.Count -ne 2 -or !$roots.ContainsKey($parts[0])) { continue }
            $path = [IO.Path]::Combine($roots[$parts[0]], $parts[1])
        }
        if (![IO.Path]::IsPathFullyQualified($path)) { continue }
        $absolute = [IO.Path]::GetFullPath($path)
        if ($absolute.Equals($expected, $comparison) -or
            ($viaShared -and $absolute.Equals((Join-Path $shared.FullName "$($skill.Name)/SKILL.md"), $comparison))) {
            $found = $true
            break
        }
    }
    if (!$found) { throw "Codex 技能清单中缺少指向 $expected 的 $($skill.Name)。" }
}
"Codex 已加载 1 份 AGENTS.md 全文，技能清单包含 $($skills.Count) 个本地技能。"
