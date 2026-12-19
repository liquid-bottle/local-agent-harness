#Requires -Version 7.0
$ErrorActionPreference = 'Stop'

function Assert-ContextError([hashtable] $Options, [string] $ErrorPrefix) {
    try { $null = & $lookup @Options }
    catch {
        if ($_.FullyQualifiedErrorId.StartsWith($ErrorPrefix)) { return }
        throw
    }
    throw "检索应当失败，预期错误为 $ErrorPrefix"
}

$source = Join-Path (Split-Path -Parent $PSScriptRoot) 'scripts/Get-HarnessContext.ps1'
$temp = (Get-Item -LiteralPath ([IO.Path]::GetTempPath())).FullName
$work = Join-Path $temp ('harness-context-' + [guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path $work
Push-Location -LiteralPath $work
try {
    foreach ($dir in 'scripts', '.harness/tasks', '.harness/memory', '.harness/closed') {
        $null = New-Item -ItemType Directory -Path (Join-Path $work $dir)
    }
    $lookup = Join-Path $work 'scripts/Get-HarnessContext.ps1'
    Copy-Item -LiteralPath $source -Destination $lookup
    Copy-Item -LiteralPath (Join-Path (Split-Path -Parent $source) 'Resolve-HarnessRoot.ps1') -Destination (Split-Path -Parent $lookup)
    $memory = Join-Path $work '.harness/memory'
    $task = Join-Path $work '.harness/tasks/report.md'
    $body = "# 报表`r`n只在指定 ID 时出现"
    [IO.File]::WriteAllText($task, $body)
    [IO.File]::WriteAllText((Join-Path $work '.harness/closed/old.md'), '# 归档')
    [IO.File]::WriteAllText((Join-Path $memory 'a.md'), '未写标题的正文')
    [IO.File]::WriteAllText((Join-Path $memory 'b.md'), '# ' + ('长' * 9000))
    $title = '# ' + ('字' * 118)
    [IO.File]::WriteAllText((Join-Path $memory 'c.md'), "$title`n正文")
    [IO.File]::WriteAllText((Join-Path $memory 'd.md'), $title + '字')

    if ((& $lookup -Kind tasks -Id report) -cne $body) { throw '按 ID 读取时正文改变。' }
    if ((@(& $lookup -Kind tasks) -join "`n") -cne "tasks`treport`t# 报表") { throw '任务列表越界。' }
    $expected = @(
        "tasks`treport`t# 报表"
        "memory`ta`t（缺少一级标题）"
        "memory`tb`t（标题过长）"
        "memory`tc`t$title"
        "memory`td`t（标题过长）"
    )
    if ((@(& $lookup) -join "`n") -cne ($expected -join "`n")) { throw '列表泄露正文、遗漏标题或混入归档记录。' }

    $other = Join-Path $work '另一个 项目'
    $null = New-Item -ItemType Directory -Path $other
    Push-Location -LiteralPath $other
    try {
        if (@(& $lookup).Count) { throw '空项目读到了脚本目录或父项目的记录。' }
        Assert-ContextError @{Kind = 'tasks'; Id = 'report'} '找不到记录'
        $otherTitle = '# 另一个项目'
        foreach ($name in 'tasks/report.md', 'memory/c.md') {
            $otherPath = Join-Path $other ".harness/$name"
            $null = [IO.Directory]::CreateDirectory((Split-Path -Parent $otherPath))
            [IO.File]::WriteAllText($otherPath, $otherTitle)
        }
        if ((& $lookup -Kind tasks -Id report) -cne $otherTitle -or
            (& $lookup -Kind memory -Id c) -cne $otherTitle -or
            (& $lookup -Kind tasks -Id report -ProjectRoot $work) -cne $body -or
            (& $lookup -Kind memory -Id c -ProjectRoot $work) -cne "$title`n正文") {
            throw '同名任务或记忆未按项目分开。'
        }
    } finally {
        Pop-Location
    }
    Assert-ContextError @{ProjectRoot = ''} 'ParameterArgumentValidationError'
    Assert-ContextError @{ProjectRoot = '..'} '项目根目录必须是绝对路径'
    Assert-ContextError @{ProjectRoot = $task} '项目根目录必须是已存在的文件系统目录'

    $exact = ('字' * 7998) + '🙂'
    [IO.File]::WriteAllText($task, $exact)
    if ((@(& $lookup -Kind tasks -Id report) -join "`n") -cne $exact) { throw '正文长度恰好达上限时被截断。' }
    $prefix = '字' * 7999
    [IO.File]::WriteAllText($task, $prefix + '🙂')
    $parts = @(& $lookup -Kind tasks -Id report)
    if ($parts.Count -ne 2 -or $parts[0] -cne $prefix -or $parts[1] -notmatch '已截断') {
        throw '正文截断时拆开了代理对或缺少提示。'
    }

    Assert-ContextError @{Kind = 'tasks'; Id = 'old'} '找不到记录'
    Assert-ContextError @{Id = 'report'} '指定 -Id'
    Assert-ContextError @{Kind = 'closed'} 'ParameterArgumentValidationError'
    Assert-ContextError @{Kind = 'tasks'; Id = '../closed/old'} 'ParameterArgumentValidationError'
    Assert-ContextError @{Kind = 'memory'; Id = '*'} 'ParameterArgumentValidationError'
} finally {
    Pop-Location
    $resolved = (Resolve-Path -LiteralPath $work).ProviderPath
    if ($resolved -ne $work -or (Split-Path -Parent $resolved) -ne $temp.TrimEnd([IO.Path]::DirectorySeparatorChar)) {
        throw '临时目录路径异常，已停止清理。'
    }
    Remove-Item -LiteralPath $resolved -Recurse -Force
}
'记录检索测试通过，已核对不同项目的同名记忆、任务和空项目。'
