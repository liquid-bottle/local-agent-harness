#Requires -Version 7.0
# 具备创建硬链接、目录联接权限时，用 -WithLinks 追加真实链接用例。
[CmdletBinding()]
param([switch] $WithLinks)
$ErrorActionPreference = 'Stop'

function Assert-NoteRejected([scriptblock] $Action, [string] $Expected) {
    try { $null = & $Action }
    catch {
        if ("$($_.FullyQualifiedErrorId) $($_.Exception.Message)" -notmatch $Expected) { throw }
        return
    }
    throw "未拦截异常输入，预期 $Expected"
}

$source = Join-Path (Split-Path -Parent $PSScriptRoot) 'scripts'
$temp = [IO.Path]::GetTempPath().TrimEnd([IO.Path]::DirectorySeparatorChar)
$work = Join-Path $temp ('harness-notes-' + [guid]::NewGuid().ToString('N'))
$first = Join-Path $work '甲 项目'
$second = Join-Path $work '乙 项目'
$null = [IO.Directory]::CreateDirectory($work)
try {
    $tools = Join-Path $work 'scripts'
    $null = [IO.Directory]::CreateDirectory($tools)
    foreach ($file in 'Set-HarnessNote.ps1','Get-HarnessContext.ps1','Resolve-HarnessRoot.ps1') {
        Copy-Item -LiteralPath (Join-Path $source $file) -Destination $tools
    }
    $null = [IO.Directory]::CreateDirectory((Join-Path $tools 'lib'))
    foreach ($file in 'lib/evidence.ps1','lib/project-files.ps1') {
        Copy-Item -LiteralPath (Join-Path $source $file) -Destination (Join-Path $tools 'lib')
    }
    $save = Join-Path $tools 'Set-HarnessNote.ps1'
    $get = Join-Path $tools 'Get-HarnessContext.ps1'
    $null = [IO.Directory]::CreateDirectory($first)
    $null = [IO.Directory]::CreateDirectory((Join-Path $second '.harness'))
    $first = (Get-Item -LiteralPath $first).FullName
    $second = (Get-Item -LiteralPath $second).FullName
    $ignore = Join-Path $second '.harness/.gitignore'
    $custom = "# 原有规则`r`nprivate/`r`n!memory/"
    [IO.File]::WriteAllText($ignore, $custom)
    $one = @{ Kind = 'memory'; Id = 'task-defaults'; Title = '文档'; Body = '甲默认中文' }
    $two = @{ Kind = 'memory'; Id = 'task-defaults'; Title = '文档'; Body = '乙默认英文' }

    Push-Location -LiteralPath $first
    try {
        Assert-NoteRejected { & $save @one -ProjectRoot '..' } '绝对路径'
        Assert-NoteRejected { & $save @one -ProjectRoot '' } 'ParameterArgumentValidationError'
        Assert-NoteRejected { & $save @one -Update } '找不到记录'
        Assert-NoteRejected { & $save @one -IfHash ('a' * 64) } 'IfHash|Update|新建|创建'
        Assert-NoteRejected { & $get -Kind memory -ForEdit } '指定'
        Assert-NoteRejected { & $save -Archive -Id unknown } '找不到记录'
        Assert-NoteRejected { & $save -Kind tasks -Id '../bad' -Title '标题' -Body '示例' } 'ParameterArgumentValidationError'
        Assert-NoteRejected { & $save -Kind tasks -Id nul -Title '标题' -Body '示例' } '不可用'
        foreach ($badTitle in @(' ', "多`n行", ('字' * 117 + '🙂'))) {
            Assert-NoteRejected { & $save -Kind tasks -Id bad -Title $badTitle -Body '示例' } '标题'
        }
        Assert-NoteRejected { & $save -Kind tasks -Id bad -Title '标题' -Body '   ' } '正文'
        Assert-NoteRejected { & $save -Kind tasks -Id bad -Title '标题' -Body 'api_key=example' } '脱敏'
        # 运行时生成虚构标题，不把类似凭据的长串留在测试源码中。
        $sampleTitle = 'sk-' + ('x' * 12)
        Assert-NoteRejected { & $save -Kind tasks -Id bad -Title $sampleTitle -Body '示例' } '脱敏'
        if (Test-Path -LiteralPath '.harness') { throw '无效请求创建了记录目录。' }

        $a = & $save @one
        $b = & $save @two -ProjectRoot $second
        $prior = [IO.File]::ReadAllText($ignore)
        if (!$prior.StartsWith($custom)) { throw '没有保留原有忽略配置。' }
        foreach ($pattern in 'memory/', 'tasks/', 'closed/', 'learning/', 'versions/', 'models.local.json', 'outbound.local.json', 'jobs/') {
            if ($pattern -cnotin ($prior -split '\r?\n')) { throw "缺少忽略规则 $pattern" }
        }

        # 同一份文字的 UTF-8 字节可能不同，校验应保留 BOM 和原换行。
        [IO.File]::WriteAllText($a, "# 文档`r`n`r`n甲默认中文`r`n", [Text.UTF8Encoding]::new($true))
        $old = & $get -Kind memory -Id task-defaults -ForEdit
        if ($old.Text -cne [IO.File]::ReadAllText($a) -or $old.Hash -ne (Get-FileHash -LiteralPath $a -Algorithm SHA256).Hash) {
            throw '编辑前取得的正文或摘要与原文不符。'
        }
        Assert-NoteRejected { & $save -Retire -Id task-defaults } 'IfHash'
        Assert-NoteRejected { & $save -Retire -Id task-defaults -IfHash 'bad' } 'ParameterArgumentValidationError'
        $one.Body = '甲改为日文'
        Assert-NoteRejected { & $save @one } '已存在'
        if ([IO.File]::ReadAllText($a) -notmatch '甲默认中文') { throw '缺少 -Update 时覆盖了原文。' }
        $null = & $save @one -Update -IfHash $old.Hash
        $one.Body = '来自旧版本的修改'
        Assert-NoteRejected { & $save @one -Update -IfHash $old.Hash } '变化'
        Assert-NoteRejected { & $save -Retire -Id task-defaults -IfHash $old.Hash } '变化'
        if ($a -cne (Join-Path $first '.harness/memory/task-defaults.md') -or
            $b -cne (Join-Path $second '.harness/memory/task-defaults.md') -or
            [IO.File]::ReadAllText($a) -cne "# 文档`n`n甲改为日文`n" -or
            [IO.File]::ReadAllText($b) -cne "# 文档`n`n乙默认英文`n") { throw '同名项目笔记相互影响。' }

        # 读取上限按 UTF-16 计。正好填满时允许编辑，多出一个单元时不能交付截断的正文。
        $long = & $save -Kind memory -Id long -Title '长' -Body ('字' * 7994)
        if ((& $get -Kind memory -Id long -ForEdit).Text.Length -ne 8000) { throw '编辑上限内的正文不完整。' }
        [IO.File]::AppendAllText($long, '尾')
        Assert-NoteRejected { & $get -Kind memory -Id long -ForEdit } '截断'
        if ([IO.File]::ReadAllText($long).Length -ne 8001) { throw '读取时改写了超长记录。' }

        $oversize = Join-Path $first '.harness/tasks/large.md'
        $null = [IO.Directory]::CreateDirectory((Split-Path -Parent $oversize))
        [IO.File]::WriteAllText($oversize,('x' * (1MB + 1)))
        Assert-NoteRejected { & $save -Kind tasks -Id large -Title '例' -Body '未授权的覆盖' -Update } '过大'
        if ((Get-Item -LiteralPath $oversize).Length -ne (1MB + 1)) { throw '大文件被覆盖。' }
        [IO.File]::Delete($oversize)

        $limit = '字' * 116 + '🙂'
        $active = & $save -Kind tasks -Id demo -Title $limit -Body '甲进度'
        $other = & $save -ProjectRoot $second -Kind tasks -Id demo -Title '任务' -Body '乙进度'
        $task = & $get -Kind tasks -Id demo -ForEdit
        $closed = & $save -Archive -Id demo -IfHash $task.Hash
        if ((Test-Path -LiteralPath $active) -or $closed -cne (Join-Path $first '.harness/closed/demo.md') -or
            [IO.File]::ReadAllText($closed) -cne "# $limit`n`n甲进度`n" -or
            [IO.File]::ReadAllText($other) -notmatch '乙进度') { throw '归档范围或内容不符。' }
        $null = & $save -Kind tasks -Id demo -Title '任务' -Body '甲新进度'
        Assert-NoteRejected { & $save -Archive -Id demo } '归档已存在'
        Assert-NoteRejected { & $save -ProjectRoot $second -Archive -Id demo -IfHash $task.Hash } '变化'
        if ([IO.File]::ReadAllText($other) -notmatch '乙进度') { throw '版本不符时移走了任务。' }
        if ([IO.File]::ReadAllText($active) -notmatch '甲新进度' -or
            [IO.File]::ReadAllText($closed) -notmatch '甲进度') { throw '归档冲突时丢失原文。' }
        if ([IO.File]::ReadAllText($ignore) -cne $prior) { throw '重复追加了忽略规则。' }
        if (Test-Path -LiteralPath (Join-Path $work '.harness')) { throw '误用脚本所在项目。' }

        # 两项检查共用一个脚本。只改数据时，格式不需要重验。
        $case = @{Kind='tasks';Id='reports'}
        $doc = @{Title='报表复核';Body='完成一轮复核'}
        $inputs = [ordered]@{'统计'=@('数据.csv','生成.ps1','./数据.csv');'格式'='生成.ps1'}
        [IO.File]::WriteAllText((Join-Path $first '数据.csv'),'样本正文不入笔记')
        [IO.File]::WriteAllText((Join-Path $first '生成.ps1'),'第一版')
        [IO.File]::WriteAllText((Join-Path $second '数据.csv'),'另一个项目')
        Assert-NoteRejected { & $save @case @doc -Evidence @{$sampleTitle='数据.csv'} } '脱敏'
        $file = & $save @case @doc -Evidence $inputs
        $initial = & $get @case -ForEdit
        $checks = @(& $get @case -CheckEvidence)
        if ($checks.Count -ne 3 -or @($checks | Where-Object Status -ne unchanged).Count -or
            $initial.Text.Contains($first) -or $initial.Text.Contains('样本正文') -or
            (& $get @case) -match 'sha256' -or @(& $get -Query 'sha256').Count) { throw '初始证据、去重或检索隔离不符。' }
        [IO.File]::WriteAllText((Join-Path $first '无关.txt'),'更新')
        if (@(& $get @case -CheckEvidence | Where-Object Status -ne unchanged).Count) { throw '无关文件影响了证据。' }
        [IO.File]::WriteAllText((Join-Path $first '数据.csv'),'新输入')
        $changed = @(& $get @case -CheckEvidence | Where-Object Status -ne unchanged)
        if ($changed.Count -ne 1 -or $changed[0].Check -cne '统计' -or $changed[0].Status -ne 'changed' -or
            (& $get @case) -notmatch '需重验 统计' -or (& $get @case -ForEdit).Hash -ne $initial.Hash) {
            throw '未准确识别影响范围，或只读核对改写了笔记。'
        }
        Assert-NoteRejected { & $save @case @doc -Update -ClearEvidence } 'IfHash'
        Assert-NoteRejected { & $save @case @doc -Update } 'IfHash'
        $doc.Body = '只写进度'
        $null = & $save @case @doc -Update -IfHash $initial.Hash
        if ((& $get @case) -notmatch '需重验 统计') { throw '进度更新意外认可了已变化的输入。' }
        Assert-NoteRejected { & $save @case @doc -Update -Evidence $inputs -IfHash $initial.Hash } '变化'
        $null = & $save @case @doc -Update -Evidence $inputs -IfHash (& $get @case -ForEdit).Hash
        if ((& $get @case) -notmatch '输入未变') { throw '重验后未更新快照。' }
        [IO.File]::Delete((Join-Path $first '生成.ps1'))
        if (@(& $get @case -CheckEvidence | Where-Object Status -eq missing).Count -ne 2) { throw '没有定位依赖缺失文件的两项检查。' }
        foreach ($bad in @('.env','../other','.harness/tasks/demo.md','private.pem',$file)) {
            Assert-NoteRejected { & $save -Kind tasks -Id invalid @doc -Evidence @{测试=$bad} } '不接受|相对路径'
        }
        Assert-NoteRejected { & $save -Kind memory -Id invalid @doc -Evidence $inputs } '仅用于任务'
        Assert-NoteRejected { & $get @case -CheckEvidence -ForEdit } '仅可'
        if ($WithLinks) {
            $null = New-Item -ItemType HardLink -Path (Join-Path $first '生成.ps1') -Target (Join-Path $second '数据.csv')
            if (@(& $get @case -CheckEvidence | Where-Object Status -eq unavailable).Count -ne 2) { throw '重新检查时跟随了链接。' }
            Assert-NoteRejected { & $save -Kind tasks -Id invalid @doc -Evidence $inputs } '链接'
        }
        [IO.File]::WriteAllText($file,[IO.File]::ReadAllText($file).Replace('harness-evidence:1','harness-evidence:9'))
        Assert-NoteRejected { & $get @case } '证据格式'
        $null = & $save @case @doc -Update -ClearEvidence -IfHash (& $get @case -ForEdit).Hash
        if ((& $get @case -CheckEvidence).Status -ne 'untracked') { throw '未跟踪的输入不应报告已通过。' }
        if ($WithLinks) {
            $type = if ($IsWindows) { 'Junction' } else { 'SymbolicLink' }
            $before = & $get -Kind memory -Id task-defaults -ForEdit -ProjectRoot $second
            foreach ($subdir in 'closed','closed/memory') {
                $link = Join-Path $second ".harness/$subdir"
                $null = [IO.Directory]::CreateDirectory((Split-Path -Parent $link))
                $null = New-Item -ItemType $type -Path $link -Target (Join-Path $first '.harness/closed')
                try {
                    Assert-NoteRejected { & $save -ProjectRoot $second -Retire -Id task-defaults -IfHash $before.Hash } '链接'
                    if ([IO.File]::ReadAllText($b) -cne $before.Text) { throw '归档路径经过链接时移走了记忆。' }
                } finally { [IO.Directory]::Delete($link) }
            }
            $current = & $get -Kind memory -Id task-defaults -ForEdit
            $null = New-Item -ItemType HardLink -Path (Join-Path $work 'alias.md') -Target $a
            Assert-NoteRejected { & $save @one -Update } '链接'
            Assert-NoteRejected { & $get -Kind memory -Id task-defaults -ForEdit } '链接'
            Assert-NoteRejected { & $get -Kind memory -Query '文档' } '链接'
            Assert-NoteRejected { & $save -Retire -Id task-defaults -IfHash $current.Hash } '链接'
            $null = New-Item -ItemType HardLink -Path (Join-Path $work 'alias-ignore') -Target $ignore
            Assert-NoteRejected { & $save @two -ProjectRoot $second -Update } '链接'
            $child = Join-Path $first '子项目'
            $null = [IO.Directory]::CreateDirectory($child)
            $link = Join-Path $child '.harness'
            $null = New-Item -ItemType $type -Path $link -Target (Join-Path $second '.harness')
            Assert-NoteRejected { & $save @one -ProjectRoot $child -Update } '链接'
            [IO.Directory]::Delete($link)
            if ([IO.File]::ReadAllText($b) -notmatch '乙默认英文') { throw '越界改写了链接目标。' }
        }
    } finally { Pop-Location }
} finally {
    $resolved = (Resolve-Path -LiteralPath $work).ProviderPath
    if ($resolved -cne $work -or (Split-Path -Parent $resolved) -cne $temp) { throw '临时目录越界，停止清理。' }
    Remove-Item -LiteralPath $resolved -Recurse -Force
}
"笔记写入测试通过，已核对跨项目隔离、更新、归档、忽略规则和敏感格式。真实链接测试 $($WithLinks.IsPresent)"
