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

    $first = @(& $lookup -Titles -Limit 2)
    $second = @(& $lookup -Titles -Limit 2 -Skip $first[-1].NextSkip)
    $third = @(& $lookup -Titles -Limit 2 -Skip $second[-1].NextSkip)
    if ($first.Count -ne 2 -or $null -ne $first[0].NextSkip -or $first[1].NextSkip -ne 2 -or
        $second.Count -ne 2 -or $null -ne $second[0].NextSkip -or $second[1].NextSkip -ne 4 -or
        $third.Count -ne 1 -or $null -ne $third[0].NextSkip) { throw '标题续查位置不正确。' }
    $rows = foreach ($item in ($first + $second + $third)) {
        if (($item.PSObject.Properties.Name -join ',') -cne 'Kind,Id,Title,NextSkip') { throw '标题页返回了多余或缺失的字段。' }
        "$($item.Kind)`t$($item.Id)`t$($item.Title)"
    }
    if (($rows -join "`n") -cne ($expected -join "`n")) { throw '标题翻页改变了顺序、范围或标题内容。' }
    $tail = @(& $lookup -Titles -Kind memory -Skip 2 -Limit 2)
    if (($tail.Id -join ',') -cne 'c,d' -or $null -ne $tail[-1].NextSkip -or
        @(& $lookup -Titles -Skip 2147483647).Count) { throw '分类标题末页恰好填满或跳过全部时仍提示续查。' }

    $other = Join-Path $work '另一个 项目'
    $null = New-Item -ItemType Directory -Path $other
    Push-Location -LiteralPath $other
    try {
        if (@(& $lookup).Count -or @(& $lookup -Titles).Count -or @(& $lookup -Query '报表').Count) {
            throw '空项目读到了脚本目录或父项目的记录。'
        }
        Assert-ContextError @{Kind = 'tasks'; Id = 'report'} '找不到记录'
        $otherTitle = '# 另一个项目'
        foreach ($name in 'tasks/report.md', 'memory/c.md') {
            $otherPath = Join-Path $other ".harness/$name"
            $null = [IO.Directory]::CreateDirectory((Split-Path -Parent $otherPath))
            [IO.File]::WriteAllText($otherPath, $otherTitle)
        }
        if ((& $lookup -Kind tasks -Id report) -cne $otherTitle -or
            (& $lookup -Titles -Kind tasks).Title -cne $otherTitle -or
            (& $lookup -Titles -Kind tasks -ProjectRoot $work).Title -cne '# 报表' -or
            @(& $lookup -Query '报表').Count -or
            (& $lookup -ProjectRoot $work -Query '报表').Id -cne 'report' -or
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

    # 标题没提时区，关键字在旧预览上限之后。只取命中位置，既不泄漏相邻行，也不把内容当正则。
    $otherNote = Join-Path $memory 'weekly.md'
    $long = ('😀' * 4600) + 'UTC+8' + ('🙂' * 150)
    $sample = "# 周报`r`n旁边的未命中内容`r`n$long`r`nutc+8 同行再写 UTC+8`r`nUTC+8 末行"
    [IO.File]::WriteAllText($otherNote,$sample)
    [IO.File]::WriteAllText($task,"# 任务`nUTC+8")
    $before = (Get-FileHash -LiteralPath $otherNote).Hash
    $one = @(& $lookup -Query 'UTC+8' -Kind memory -Limit 2)
    if ($one.Count -ne 2 -or $one[0].Kind -ne 'memory' -or $one[0].Id -cne 'weekly' -or
        $one[0].Line -ne 3 -or $one[0].Excerpt.Length -gt 180 -or !$one[0].Excerpt.Contains('UTC+8') -or
        $one[1].Line -ne 4 -or $one[1].NextSkip -ne 2 -or ($one.Excerpt -join '') -match '未命中') {
        throw '命中位置、长度、字面匹配或分页错误。'
    }
    $null = [Text.UTF8Encoding]::new($false,$true).GetBytes($one[0].Excerpt)
    $last = @(& $lookup -Kind memory -Id weekly -Query 'UTC+8' -Skip $one[1].NextSkip -Limit 1)
    if ($last.Count -ne 1 -or $last[0].Line -ne 5 -or $null -ne $last[0].NextSkip) { throw '最后一页缺失或重复。' }
    $hits = @(& $lookup -Query 'UTC+8')
    if ($hits.Count -ne 4 -or $hits[0].Kind -ne 'tasks' -or @(& $lookup -Query '归档').Count -or
        @(& $lookup -Kind memory -Id weekly -Query '没有的词').Count -or
        $before -ne (Get-FileHash -LiteralPath $otherNote).Hash) { throw '检索范围或只读性错误。' }
    Assert-ContextError @{Query = '   '} '查询'
    Assert-ContextError @{Query = 'a'; Id = 'a'; Kind = 'memory'; ForEdit = $true} '查询'
    Assert-ContextError @{Limit = 3} '请指定'
    Assert-ContextError @{Skip = 0} '请指定'
    Assert-ContextError @{Titles = $true; Query = '报表'} '标题分页'
    Assert-ContextError @{Titles = $true; Kind = 'tasks'; Id = 'report'} '标题分页'
    Assert-ContextError @{Titles = $true; ForEdit = $true} '标题分页'
    Assert-ContextError @{Titles = $true; CheckEvidence = $true} '标题分页'
    Assert-ContextError @{Titles = $true; Limit = 0} 'ParameterArgumentValidationError'
    Assert-ContextError @{Titles = $true; Limit = 21} 'ParameterArgumentValidationError'
    Assert-ContextError @{Titles = $true; Skip = -1} 'ParameterArgumentValidationError'
    Assert-ContextError @{Query = 'a'; Limit = 0} 'ParameterArgumentValidationError'
    Assert-ContextError @{Query = 'a'; Skip = -1} 'ParameterArgumentValidationError'
    Assert-ContextError @{Query = 'a'; Id = 'missing'; Kind = 'memory'} '找不到记录'
    Assert-ContextError @{Query = "两`n行"} '查询'
    Assert-ContextError @{Query = ('字' * 121)} '查询'
    $oversize = Join-Path $memory 'huge.md'
    [IO.File]::WriteAllText($oversize,('x' * (1MB + 1)))
    Assert-ContextError @{Query = 'x'; Kind = 'memory'} '记录过大'
    if ((& $lookup -Kind tasks -Query 'UTC+8').Id -ne 'report') { throw '指定任务范围时读取了记忆。' }
    $titles = @(& $lookup -Titles)
    $rest = @(& $lookup -Titles -Skip $titles[-1].NextSkip)
    if ($titles.Count -ne 5 -or $titles[-1].NextSkip -ne 5 -or ($rest.Id -join ',') -cne 'huge,weekly' -or
        ($rest.Title -join ',') -cne '（标题过长）,# 周报' -or
        $before -ne (Get-FileHash -LiteralPath $otherNote).Hash) { throw '标题页未限制长度、读取正文或修改了记录。' }

    # 64 行，每行含换行符 125 个字符。再加一条时应从未显示的首条续查。
    $batch = Join-Path $work '列表'
    $folder = [IO.Directory]::CreateDirectory((Join-Path $batch '.harness/memory')).FullName
    foreach ($i in 1..64) {
        [IO.File]::WriteAllText((Join-Path $folder ('m{0:00}.md' -f $i)), '# ' + ('字' * 111))
    }
    $full = @(& $lookup -ProjectRoot $batch)
    if ($full.Count -ne 64 -or ($full -join "`n").Length -ne 7999) { throw '标题列表恰好达到上限时被截断。' }
    [IO.File]::WriteAllText((Join-Path $folder 'm65.md'), "# 续查`n隐藏正文")
    $limited = @(& $lookup -Kind memory -ProjectRoot $batch)
    if ($limited.Count -ne 65 -or $limited[-1] -notmatch '-Titles -Skip 64 -Kind memory' -or
        $limited[-1].Contains($batch) -or (& $lookup -Titles -Skip 64 -Kind memory -ProjectRoot $batch).Title -cne '# 续查') {
        throw '标题列表截断提示缺少准确的分类续查参数，或暴露项目路径。'
    }
    $tasks = [IO.Directory]::CreateDirectory((Join-Path $batch '.harness/tasks')).FullName
    [IO.File]::WriteAllText((Join-Path $tasks 'one.md'), '# 任务')
    $single = @(& $lookup -Titles -Limit 1 -ProjectRoot $batch)
    $page = @(& $lookup -Titles -Skip $single[-1].NextSkip -Limit 20 -ProjectRoot $batch)
    if ($single.Count -ne 1 -or $single[0].Id -cne 'one' -or $single[0].NextSkip -ne 1 -or
        $page.Count -ne 20 -or $page[0].Id -cne 'm01' -or $page[-1].Id -cne 'm20' -or $page[-1].NextSkip -ne 21) {
        throw '标题页跨分类续查时改变页大小导致错位。'
    }
    $mixed = @(& $lookup -ProjectRoot $batch)
    if ($mixed[-1] -notmatch '-Titles -Skip 64' -or $mixed[-1] -match '-Kind' -or
        ((& $lookup -Titles -Skip 64 -ProjectRoot $batch).Id -join ',') -cne 'm64,m65') {
        throw '混合列表截断后续查漏掉了标题或改变了分类范围。'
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
'记录检索测试通过，已核对项目隔离、标题分页、截断续查、长行摘录、只读和空项目。'
