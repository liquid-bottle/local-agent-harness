#Requires -Version 7.0
[CmdletBinding()]
param([switch] $WithCodex)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$get = Join-Path $root 'scripts/Get-HarnessContext.ps1'
$set = Join-Path $root 'scripts/Set-HarnessNote.ps1'
$base = (Get-Item -LiteralPath ([IO.Path]::GetTempPath())).FullName
$work = Join-Path $base ('harness-projects-' + [guid]::NewGuid().ToString('N'))
$left = Join-Path $work '一/同名项目'
$right = Join-Path $work '二/同名项目'
$token = [guid]::NewGuid().ToString('N')
if ($WithCodex) {
    $installed = & (Join-Path $root 'scripts/Install-Harness.ps1') -Check
    $globalText = [IO.File]::ReadAllText($installed.Instructions).Replace([string][char]13,'').Trim()
    $skills = @(Get-ChildItem -LiteralPath $installed.Source -Directory)
    if (!$skills.Count) { throw '未找到共享技能。' }
}

function Test-ProjectPrompt([string] $LocalRule) {
    $messages = codex debug prompt-input 2>$null | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0) { throw '无法取得本机 Codex 的启动指令。' }
    $prompt = ($messages.content.text -join [char]10).Replace([string][char]13,'')
    if ([regex]::Matches($prompt, [regex]::Escape($globalText)).Count -ne 1) {
        throw '全局指令缺失或重复。'
    }
    if ($LocalRule -and $prompt.IndexOf($LocalRule) -lt $prompt.IndexOf($globalText)) {
        throw '已有项目指令缺失或顺序不对。'
    }
    if ($prompt.Contains("private-$token") -or (!$LocalRule -and $prompt.Contains("rule-$token"))) {
        throw '启动时带入了其他项目的指令或主动注入了笔记。'
    }
    # 从客户端列出的安装入口读技能，从共用指令指定的源目录取模板。当前项目不需要有 prompts 目录。
    $brief = Get-Content -LiteralPath (Join-Path $installed.Skills 'task-brief/SKILL.md') -Raw
    foreach ($template in 'compare-evidence','scoped-change','rewrite','visual-brief') {
        $path = "prompts/$template.md"
        if (!$brief.Contains("`$H/$path") -or !(Get-Content -LiteralPath (Join-Path $root $path) -Raw).StartsWith('# ')) {
            throw "跨项目取用提示失败 $path"
        }
    }
    $developer = ($messages | Where-Object role -eq 'developer').content.text -join [char]10
    foreach ($skill in $skills) {
        $name = [regex]::Escape($skill.Name)
        if ($developer -notmatch "(?m)^- $name\: \(file: [^)\r\n]*[/\\]harness[/\\]$name[/\\]SKILL\.md\)") {
            throw "未加载共享技能 $name"
        }
    }
}

$null = [IO.Directory]::CreateDirectory($work)
try {
    foreach ($project in $left,$right) {
        $null = [IO.Directory]::CreateDirectory($project)
        Push-Location -LiteralPath $project
        try {
            $side = if ($project -eq $left) { 'left' } else { 'right' }
            $localRule = ''
            if ($project -eq $left) {
                $localRule = "rule-$token"
                Set-Content -LiteralPath 'AGENTS.md' -Value $localRule
            }
            if (@(& $get).Count -or (Test-Path -LiteralPath '.harness')) { throw '空项目查询泄漏或写入了记录。' }
            foreach ($kind in 'tasks','memory') {
                $null = & $set -Kind $kind -Id sample -Title "$side $kind" -Body "private-$token-$side-$kind"
            }
            if ($WithCodex) { Test-ProjectPrompt $localRule }
            if ($localRule -and (Get-Content -LiteralPath 'AGENTS.md' -Raw).Trim() -cne $localRule) { throw '覆盖了原有指令。' }
            if (!$localRule -and (Test-Path -LiteralPath 'AGENTS.md')) { throw '在其他项目创建了入口。' }
        } finally { Pop-Location }
    }
    $null = & $set -ProjectRoot $left -Kind memory -Id sample -Update -Title '已更新' -Body '只有左边更新'
    $null = & $set -ProjectRoot $left -Archive -Id sample
    if (@(& $get -ProjectRoot $left -Kind tasks).Count -or
        ![IO.File]::ReadAllText((Join-Path $left '.harness/closed/sample.md')).Contains("$token-left-tasks") -or
        !(& $get -ProjectRoot $left -Kind memory -Id sample).Contains('只有左边更新')) {
        throw '更新或归档结果错误。'
    }
    # 同一主题两次失效。保留两个版本，检索只剩仍在进行的同名任务。
    $active = & $set -ProjectRoot $left -Kind tasks -Id sample -Title '未完成' -Body '新的进度'
    $folder = Join-Path $left '.harness/closed/memory'
    $memory = & $get -ProjectRoot $left -Kind memory -Id sample -ForEdit
    $first = & $set -ProjectRoot $left -Retire -Id sample -IfHash $memory.Hash
    $null = & $set -ProjectRoot $left -Kind memory -Id sample -Title '第二版' -Body '新约定'
    $latest = & $get -ProjectRoot $left -Kind memory -Id sample -ForEdit
    $second = & $set -ProjectRoot $left -Retire -Id sample -IfHash $latest.Hash
    if ($first -eq $second -or (Split-Path -Parent $first) -cne $folder -or
        (Split-Path -Parent $second) -cne $folder -or
        [IO.File]::ReadAllText($first) -cne $memory.Text -or [IO.File]::ReadAllText($second) -cne $latest.Text) {
        throw '重复归档同名记忆时丢失原文或位置错误。'
    }
    if ((@(& $get -ProjectRoot $left) -join "`n") -cne "tasks`tsample`t# 未完成" -or
        (Test-Path -LiteralPath (Join-Path $left '.harness/memory/sample.md')) -or
        ![IO.File]::ReadAllText($active).Contains('新的进度') -or
        ![IO.File]::ReadAllText((Join-Path $left '.harness/closed/sample.md')).Contains("$token-left-tasks")) {
        throw '失效记忆仍在检索范围内或同名任务被改写。'
    }
    foreach ($kind in 'tasks','memory') {
        if (!(& $get -ProjectRoot $right -Kind $kind -Id sample).Contains("$token-right-$kind")) {
            throw '操作左边项目时改变了右边的同名记录。'
        }
    }
    '同名项目隔离测试通过，已验证新建、读取、更新、任务归档与失效记忆的清理。'
    if ($WithCodex) { "两个项目的 Codex 启动检查通过，分别加载一份全局约定和 $($skills.Count) 个共享技能，原有项目指令保留。" }
} finally {
    $resolved = (Resolve-Path -LiteralPath $work).ProviderPath
    if ($resolved -ne $work -or (Split-Path -Parent $resolved) -ne $base.TrimEnd([IO.Path]::DirectorySeparatorChar) -or
        (Split-Path -Leaf $resolved) -cnotmatch '^harness-projects-[a-f0-9]{32}$') { throw '隔离样本路径异常。' }
    Remove-Item -LiteralPath $resolved -Recurse -Force
}
