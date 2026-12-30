#Requires -Version 7.0
[CmdletBinding()]
param([switch] $Offline)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$agents = Get-Item -LiteralPath (Join-Path $root 'AGENTS.md')
$skillRoot = Join-Path $root '.agents/skills'
$skills = @(Get-ChildItem -LiteralPath $skillRoot -Directory)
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

function Assert-HarnessSkillName([string] $Name, [string] $Folder) {
    # 与 Agent Skills 参考检查器一致，先做 NFKC 规范化，再按 Unicode 码点计数。
    $normalized = $Name.Normalize([Text.NormalizationForm]::FormKC)
    $chars = @($normalized.EnumerateRunes())
    if (!$chars.Count -or $chars.Count -gt 64) { throw "$Folder 的 name 应为 1 到 64 个字符。" }
    if ($normalized -cmatch '^-|-$|--') { throw "$Folder 的 name 不允许首尾或连续连字符。" }
    foreach ($char in $chars) {
        if ($char.Value -eq [char]'-' -or [Text.Rune]::IsNumber($char)) { continue }
        if (![Text.Rune]::IsLetter($char) -or [Text.Rune]::IsUpper($char) -or
            $char -cne [Text.Rune]::ToLowerInvariant($char)) {
            throw "$Folder 的 name 只允许小写字母、无大小写之分的文字、数字和连字符。"
        }
    }
    if (!$normalized.Equals($Folder.Normalize([Text.NormalizationForm]::FormKC))) {
        throw "$Folder 的 name 与目录名不符。"
    }
}

function Assert-HarnessSkillBody([string] $Path, [string] $Content, [int] $LineNumber) {
    if ([string]::IsNullOrWhiteSpace($Content)) { throw "${Path}:$LineNumber 正文为空。" }
    $fence = ''
    foreach ($line in $Content.Split("`n")) {
        if ($fence) {
            # 结束围栏须同字符、至少等长，后面只能跟空白。
            if ($line -match '^ {0,3}(`{3,}|~{3,})[ \t]*$' -and $Matches[1].StartsWith($fence)) {
                $fence = ''
            }
        } elseif ($line -match '^ {0,3}(`{3,}(?=[^`]*$)|~{3,})') {
            $fence = $Matches[1]
        } elseif ($line -match '^\s*\[TODO:[^\]]*\]\s*$') {
            throw "${Path}:$LineNumber 正文含未填写的 TODO 占位符。"
        }
        $LineNumber++
    }
}

$body = [IO.File]::ReadAllText($agents.FullName).Replace("`r`n", "`n").Trim()
if (!$body) { throw 'AGENTS.md 为空。' }
$links = @(Get-HarnessLinks $agents $body)
foreach ($document in 'README.md', 'FEATURES.md', 'HARNESS.md', 'COLLABORATION.md', 'DISPATCH.md', 'LEARNING.md', 'PUBLISH.md', 'evals/README.md') {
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
    $frontMatter = [regex]::Match($text, '(?s)\A---\n(.*?)\n---(?:\n|$)')
    $header = $frontMatter.Groups[1].Value
    # 仅识别顶层的简单键。缩进行可能是 metadata 的子键或描述正文。
    $fields = [Collections.Generic.Dictionary[string,object]]::new([StringComparer]::Ordinal)
    $pattern = '(?m)^(?<q>[''"]?)(?<key>[\w-]+)\k<q>[ \t]*:[ \t]*(?<value>.*)(?<more>(?:\n(?:[ \t].*)?)*)'
    foreach ($match in [regex]::Matches($header, $pattern)) {
        $key = $match.Groups['key'].Value
        if (!$fields.TryAdd($key, $match.Groups)) { throw "$($skill.Name) 的顶层字段 $key 重复。" }
    }
    foreach ($key in 'name', 'description') {
        if (!$fields.ContainsKey($key)) { throw "$($skill.Name) 缺少 $key。" }
    }
    $name = ($fields['name']['value'].Value -replace '(?:^|[ \t]+)#.*$', '').Trim().Trim('"', "'").Trim()
    Assert-HarnessSkillName $name $skill.Name
    # 区分引号内的井号与行尾注释。多行描述取缩进内容，单独的 | 或 > 仍算空值。
    $field = $fields['description']
    $description = $field['value'].Value.Trim()
    if ($description -match '^([''"])(.*)\1(?:[ \t]+#.*)?$') {
        $description = $Matches[2].Trim()
    } else {
        $description = ($description -replace '(?:^|[ \t]+)#.*$', '').Trim()
        $continuation = ($field['more'].Value -replace '(?m)^[ \t]+', '').Trim()
        if ($description -match '^[>|][+-]?$') {
            $description = $continuation
        } elseif ($continuation) {
            $continuation = $continuation -replace '(?m)(?:^|[ \t]+)#.*$', ''
            $description = "$description $continuation".Trim()
        }
    }
    if (!$description -or $description -match '^(?:null|~)$|^\[TODO:') { throw "$name 缺少有效的 description。" }
    if (@($description.EnumerateRunes()).Count -gt 1024) { throw "$name 的 description 超过 1024 个字符。" }
    $firstLine = $header.Split("`n").Length + 3  # 跳过两行 --- 和中间的字段。
    Assert-HarnessSkillBody ".agents/skills/$($skill.Name)/SKILL.md" $text.Substring($frontMatter.Length) $firstLine
    if ($file.FullName -notin $links) { throw "AGENTS.md 没有链接到 $name 的 SKILL.md。" }
    # 全局安装只链接技能目录。跨出该目录的相对链接在源目录有效，换项目后却可能指向别处。
    foreach ($target in Get-HarnessLinks $file $text) {
        $relative = [IO.Path]::GetRelativePath($skillRoot, $target)
        if ([IO.Path]::IsPathRooted($relative) -or $relative -match '^\.\.(?:[/\\]|$)') {
            throw "$name 的链接超出共享技能目录，请用 `$H/ 引用共用资料。"
        }
    }
    foreach ($reference in [regex]::Matches($text, '\$H/([\w./-]+\.(?:md|ps1|mjs|json|yaml))\b')) {
        $resource = $reference.Groups[1].Value
        if ($resource -match '(?:^|/)\.\.?(?:/|$)|^/') { throw "$name 的共享资料路径无效。" }
        if (!(Test-Path -LiteralPath (Join-Path $root $resource) -PathType Leaf)) {
            throw "$name 引用的共享资料不存在 $resource"
        }
    }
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
