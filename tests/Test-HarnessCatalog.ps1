#Requires -Version 7.0
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$source = Join-Path (Split-Path -Parent $PSScriptRoot) 'scripts/Test-Harness.ps1'
$sample = Join-Path $PSScriptRoot "sample $([guid]::NewGuid().ToString('N'))"
$runner = Join-Path $sample 'scripts/Test-Harness.ps1'
$skillRoot = Join-Path $sample '.agents/skills'
$skill = Join-Path $skillRoot 'demo/SKILL.md'
$body = '[示例](.agents/skills/demo/SKILL.md)'
$passed = 0

function Test-CatalogCase {
    param(
        [string] $Case, [string] $Path, [string] $ErrorPattern,
        [string] $Description = '示例技能', [string] $SkillName = 'demo', [string] $OtherEntries
    )

    Set-Content -LiteralPath $skill -Value "---`nname: demo`ndescription: $Description`n---`n示例"
    # 只替代外部命令，配置检查和 JSON 解析都走实际入口。
    $LASTEXITCODE = 0
    function codex {
        if (($args -join ' ') -cne 'debug prompt-input') { throw '意外的 Codex 命令。' }
        $instructions = @"
<skills_instructions>
### Skill roots
- ``r1`` = ``$sample``
- ``r27`` = ``$skillRoot``
### Available skills
$OtherEntries
- ${SkillName}: (file: $Path)
</skills_instructions>
"@
        @(
            @{ role = 'developer'; content = @(@{ text = $instructions }) }
            @{ role = 'user'; content = @(@{ text = $body }) }
        ) | ConvertTo-Json -Depth 5
    }

    try { $result = & $runner }
    catch {
        if (!$ErrorPattern -or $_.Exception.Message -notmatch $ErrorPattern) { throw }
        $script:passed++
        return
    }
    if ($ErrorPattern) { throw "用例「$Case」应当失败，实际通过。" }
    if ($result[-1] -notmatch 'Codex 已加载') { throw "用例「$Case」未完成清单检查。" }
    $script:passed++
}

$null = New-Item -ItemType Directory -Path $sample
try {
    $null = New-Item -ItemType Directory -Path (Split-Path -Parent $runner), (Split-Path -Parent $skill) -Force
    Copy-Item -LiteralPath $source -Destination $runner
    Set-Content -LiteralPath (Join-Path $sample 'AGENTS.md') -Value $body
    $guides = 'HARNESS.md', 'COLLABORATION.md', 'DISPATCH.md', 'LEARNING.md', 'evals/README.md'
    $null = New-Item -ItemType Directory -Path (Join-Path $sample 'evals')
    foreach ($guide in $guides) {
        $target = if ($guide -like 'evals/*') { '../AGENTS.md' } else { 'AGENTS.md' }
        Set-Content -LiteralPath (Join-Path $sample $guide) -Value "[说明]($target)"
    }
    Set-Content -LiteralPath (Join-Path $sample 'CLAUDE.md') -Value '@AGENTS.md'
    Set-Content -LiteralPath (Join-Path $sample 'GEMINI.md') -Value '@./AGENTS.md'

    $missing = 'Codex 技能清单中缺少.*demo'
    Test-CatalogCase '别名指向其他目录' 'r1/demo/SKILL.md' $missing
    Test-CatalogCase '未知别名' 'r99/demo/SKILL.md' $missing
    Test-CatalogCase '路径正确但名称错误' $skill $missing -SkillName 'demo-other'
    Test-CatalogCase '另有同名条目' $skill -OtherEntries '- demo: (file: r1/demo/SKILL.md)'
    Test-CatalogCase '同一目录的另一别名' 'r27/demo/SKILL.md'
    Test-CatalogCase '上级目录别名' 'r1/.agents/skills/demo/SKILL.md'
    Test-CatalogCase '绝对路径' $skill
    Test-CatalogCase '正斜杠与相对分段' "$($skillRoot.Replace('\','/'))/./demo/SKILL.md"
    Test-CatalogCase '同名技能绝对路径错误' (Join-Path $sample 'demo/SKILL.md') $missing
    foreach ($value in @('', '  ', '""', "' ' # 空值", '# 注释', 'null', 'NULL # 注释', '~', '[TODO: 补充]', '|', '>- # 空块')) {
        Test-CatalogCase "无效描述 $value" $skill 'description' $value
    }
    Test-CatalogCase '引号内的井号' $skill -Description '" #123 查询"'
    Test-CatalogCase '多行描述' $skill -Description ">-`n  示例第一行`n  示例第二行"

    foreach ($file in @('CLAUDE.md', 'GEMINI.md') + $guides) {
        $path = Join-Path $sample $file
        $original = Get-Content -LiteralPath $path -Raw
        Add-Content -LiteralPath $path -Value '[失效链接](missing.md)'
        $expected = if ($file -in $guides) { $path } else { $file }
        Test-CatalogCase "错误的 $file" $skill ([regex]::Escape($expected))
        if ($file -notin $guides) {
            Set-Content -LiteralPath $path -Value '@OTHER.md'
            Test-CatalogCase "错误导入 $file" $skill ([regex]::Escape($file))
        }
        Set-Content -LiteralPath $path -Value $original -NoNewline
    }
    "配置检查回归通过，共 $passed 个用例。"
} finally {
    $target = (Resolve-Path -LiteralPath $sample).Path
    if ($target -cne $sample -or (Split-Path -Parent $target) -cne $PSScriptRoot) {
        throw "样本目录超出测试范围，停止清理。"
    }
    Remove-Item -LiteralPath $target -Recurse -Force
}
