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
        [string] $Description = '示例技能', [string] $SkillName = 'demo', [string] $OtherEntries,
        [string] $HeaderName = 'demo', [string] $Content = '示例'
    )

    Set-Content -LiteralPath $skill -Value "---`nname: $HeaderName`ndescription: $Description`n---`n$Content"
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
    $guides = 'README.md', 'FEATURES.md', 'HARNESS.md', 'COLLABORATION.md', 'DISPATCH.md', 'LEARNING.md', 'PUBLISH.md', 'evals/README.md'
    $null = New-Item -ItemType Directory -Path (Join-Path $sample 'evals')
    foreach ($guide in $guides) {
        $target = if ($guide -like 'evals/*') { '../AGENTS.md' } else { 'AGENTS.md' }
        Set-Content -LiteralPath (Join-Path $sample $guide) -Value "[说明]($target)"
    }
    Set-Content -LiteralPath (Join-Path $sample 'CLAUDE.md') -Value '@AGENTS.md'
    Set-Content -LiteralPath (Join-Path $sample 'GEMINI.md') -Value '@./AGENTS.md'

    $missing = 'Codex 技能清单中缺少.*demo'
    Test-CatalogCase '共享根目录下的资料' $skill -Content '查 `$H/FEATURES.md`'
    Test-CatalogCase '共享资料缺失' $skill '共享资料不存在' -Content '查 `$H/prompts/missing.md`'
    Test-CatalogCase '源目录存在但安装后失效' $skill '共享技能目录' -Content '[文档](../../../README.md)'
    Test-CatalogCase '同一技能根下的相对链接' $skill -Content '[示例](../demo/SKILL.md)'
    Test-CatalogCase '共享资料越界' $skill '共享资料路径' -Content '查 `$H/../outside.md`'
    $location = '^\.agents/skills/demo/SKILL\.md:'
    Test-CatalogCase '正文为空' $skill ($location + '5 正文为空。$') -Content ''
    Test-CatalogCase '正文仅含空白' $skill ($location + '5 正文为空。$') -Content " `t`n `n"
    Test-CatalogCase '正文只有占位符' $skill ($location + '5 正文含未填写的 TODO 占位符。$') -Content '[TODO: 不应回显]'
    Test-CatalogCase '多行描述后遗留占位符' $skill ($location + '9 正文含未填写的 TODO 占位符。$') `
        -Description "|`n  第一行`n  第二行" -Content "# 标题`r`n`r`n  [TODO: 不应回显]  "
    Test-CatalogCase '正文提到 TODO' $skill -Content '说明 [TODO: 示例]，见 `[TODO: 示例]`。'
    Test-CatalogCase '占位符后有正文' $skill -Content '[TODO: 示例] 是模板写法。'
    Test-CatalogCase '同一行提到两个占位符' $skill -Content '[TODO: 示例一] 和 [TODO: 示例二]'
    $example = @'
  ````markdown
```
[TODO: 示例]
~~~
[TODO: 示例]
`````
~~~text
~~~ 仍在示例内
[TODO: 示例]
   ~~~
'@
    Test-CatalogCase '代码围栏内的示例' $skill -Content $example
    Test-CatalogCase '代码围栏后的占位符' $skill ($location + '15 正文含未填写的 TODO 占位符。$') `
        -Content "$example`n[TODO: 不应回显]"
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
    Test-CatalogCase '描述正文中的同名字段' $skill -Description "|`n  name: 说明`n  description: 示例"
    Test-CatalogCase '名称规范化后相同' $skill -HeaderName '"ｄｅｍｏ" # 全角'
    Test-CatalogCase '两个名称字段' $skill 'name 重复' -HeaderName "demo`nname : demo"
    Test-CatalogCase '引用键重复' $skill 'description 重复' -Description "示例`n'description': 第二份"
    Test-CatalogCase '顶层字段与子键独立' $skill -Description "示例`nmetadata:`n  name: demo"
    Test-CatalogCase '名称缺失' $skill '1 到 64' -HeaderName ''
    Test-CatalogCase '名称超长' $skill '1 到 64' -HeaderName ('字' * 65)
    foreach ($bad in '-demo', 'demo-', 'de--mo') {
        Test-CatalogCase "连字符位置 $bad" $skill '首尾或连续' -HeaderName $bad
    }
    foreach ($bad in 'Demo', 'de_mo', 'de mo', 'demo🙂') {
        Test-CatalogCase "非法名称 $bad" $skill '只允许' -HeaderName $bad
    }
    $limit = ('字' * 1023) + '🙂'
    Test-CatalogCase '描述按码点计算' $skill -Description $limit
    Test-CatalogCase '描述超长' $skill '1024' -Description ($limit + '字')
    Test-CatalogCase '普通描述换行后超长' $skill '1024' -Description "$limit`n  续行"
    Test-CatalogCase '多行描述超长' $skill '1024' -Description ">-`n  $limit`n  续行"
    Test-CatalogCase '缩进不算入多行描述长度' $skill -Description (">-`n  " + ('甲' * 510) + "`n  " + ('乙' * 513))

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
    # 换用真实的长目录名，核对目录匹配与字符数同时生效。
    $long = ('字' * 61) + '-9𠀀'
    $folder = Join-Path $skillRoot $long
    $null = New-Item -ItemType Directory -Path $folder
    Set-Content -LiteralPath (Join-Path $folder 'SKILL.md') -Value "---`nname: $long`ndescription: 说明`n---`n示例"
    Add-Content -LiteralPath (Join-Path $sample 'AGENTS.md') -Value "[长名称](.agents/skills/$long/SKILL.md)"
    $null = & $runner -Offline
    $passed++
    "配置检查回归通过，共 $passed 个用例。"
} finally {
    $target = (Resolve-Path -LiteralPath $sample).Path
    if ($target -cne $sample -or (Split-Path -Parent $target) -cne $PSScriptRoot) {
        throw "样本目录超出测试范围，停止清理。"
    }
    Remove-Item -LiteralPath $target -Recurse -Force
}
