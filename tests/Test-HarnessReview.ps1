#Requires -Version 7.0
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$fixture = Join-Path ([IO.Path]::GetTempPath()) "harness-review-$([guid]::NewGuid().ToString('N'))"
$null = New-Item -Path $fixture -ItemType Directory
Push-Location -LiteralPath $fixture

function Assert-ReviewRejected([scriptblock] $Action, [string] $Reason) {
    try { $null = & $Action }
    catch {
        if ($_.Exception.Message -notmatch $Reason) { throw }
        return
    }
    throw "检查未能拒绝异常输入，预期 $Reason"
}

try {
    $scripts = New-Item -Path (Join-Path $fixture 'scripts') -ItemType Directory
    $tool = Join-Path $scripts.FullName 'New-HarnessReview.ps1'
    Copy-Item -LiteralPath (Join-Path $root 'scripts/New-HarnessReview.ps1') -Destination $tool
    $resolver = Join-Path $scripts.FullName 'Resolve-HarnessRoot.ps1'
    Copy-Item -LiteralPath (Join-Path $root 'scripts/Resolve-HarnessRoot.ps1') -Destination $resolver
    $lib = New-Item -Path (Join-Path $scripts.FullName 'lib') -ItemType Directory
    $helper = Join-Path $lib.FullName 'project-files.ps1'
    Copy-Item -LiteralPath (Join-Path $root 'scripts/lib/project-files.ps1') -Destination $helper
    $one = Join-Path $fixture '数据 1.csv'
    $two = Join-Path $fixture 'input.txt'
    [IO.File]::WriteAllText($one, '0012,0012,12')
    [IO.File]::WriteAllText($two, 'not-for-output')
    $argsForReview = @{
        Question = '有重复行吗？'
        Criteria = '比对编号和出现次数'
        Path = @('数据 1.csv','input.txt')
    }
    $first = & $tool @argsForReview -AsObject
    if ($first.Id -cnotmatch '^[0-9a-f]{64}$' -or
        !$first.Prompt.Contains((Get-FileHash -LiteralPath $one).Hash.ToLowerInvariant()) -or
        $first.Prompt.Contains('not-for-output') -or $first.Prompt.Contains($fixture)) {
        throw '复核单的文件摘要、编号或输出范围有误。'
    }
    $argsForReview.Path = @('./input.txt','数据 1.csv','input.txt')
    $again = & $tool @argsForReview -ExpectedId $first.Id
    if ($again -cne $first.Prompt) { throw '顺序和重复路径影响了复核单。' }
    $other = Join-Path $fixture '另一个 项目'
    $otherOne = Join-Path $other '数据 1.csv'
    $otherTwo = Join-Path $other 'input.txt'
    $null = New-Item -Path $other -ItemType Directory
    Push-Location -LiteralPath $other
    try {
        Assert-ReviewRejected { & $tool @argsForReview } 'input\.txt'
        [IO.File]::WriteAllText($otherOne, '0023')
        [IO.File]::WriteAllText($otherTwo, 'different')
        $current = & $tool @argsForReview -AsObject
        if ($current.Id -ceq $first.Id -or
            !$current.Prompt.Contains((Get-FileHash -LiteralPath $otherTwo).Hash.ToLowerInvariant()) -or
            (& $tool @argsForReview -ProjectRoot $fixture) -cne $first.Prompt) {
            throw '不同项目中的同名文件混入复核单。'
        }
    } finally {
        Pop-Location
    }
    Assert-ReviewRejected { & $tool @argsForReview -ProjectRoot '..' } '项目根目录必须是绝对路径'
    $argsForReview.Criteria = '换一种验收规则'
    Assert-ReviewRejected { & $tool @argsForReview -ExpectedId $first.Id } '编号不符'
    $argsForReview.Criteria = '比对编号和出现次数'
    [IO.File]::WriteAllText($one, '0012,12,12')
    Assert-ReviewRejected { & $tool @argsForReview -ExpectedId $first.Id } '编号不符'
    foreach ($bad in @('../input.txt','.harness/memory/workspace.md','.env.local','.git/config','scripts',$one)) {
        $argsForReview.Path = @($bad)
        Assert-ReviewRejected { & $tool @argsForReview } '不接受|不能传目录|相对路径'
    }
    '复核单测试通过，已核对文件摘要、版本变化、路径范围和输出内容。'
} finally {
    Pop-Location
    # 只清理这次创建的文件和空目录。
    foreach ($entry in @($otherOne,$otherTwo,$other,$one,$two,$tool,$resolver,$helper,$lib.FullName,$scripts.FullName,$fixture)) {
        if ($entry -and (Test-Path -LiteralPath $entry)) { Remove-Item -LiteralPath $entry }
    }
}
