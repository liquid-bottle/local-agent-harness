#Requires -Version 7.0
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$tool = Join-Path $root 'scripts/Measure-HarnessSkills.ps1'
$cases = Get-Content -LiteralPath (Join-Path $root 'evals/cases.json') -Raw -Encoding utf8 |
    ConvertFrom-Json -AsHashtable -NoEnumerate

function Assert-ScoreRejected([scriptblock] $Action, [string] $Reason) {
    try { $null = & $Action }
    catch {
        if ($_.Exception.Message -notmatch $Reason) { throw }
        return
    }
    throw "没有拦住异常输入，预期 $Reason"
}

$list = @(& $tool -List)
$template = & $tool -Template | ConvertFrom-Json -AsHashtable
if (!$cases.Count -or $list.Count -ne $cases.Count -or $template.results.Count -ne $cases.Count) {
    throw '题库、列表和记录模板数量不一致。'
}
for ($i = 0; $i -lt $cases.Count; $i++) {
    $item = $cases[$i]
    $output = @(& $tool -Case $item.id)
    if ($output.Count -ne 1 -or $output[0] -cne $item.prompt -or
        $list[$i] -cne "$($item.id)  $($item.prompt)") { throw "$($item.id) 未原样输出请求。" }
    $row = $template.results[$i]
    if ($row.id -cne $item.id -or $row.evidence -or $row.checks.Count -ne $item.checks.Count) {
        throw "$($item.id) 模板与题库不一致。"
    }
    foreach ($key in $item.checks.Keys) {
        if (!$item.checks[$key].Trim() -or !$row.checks.Contains($key) -or $null -ne $row.checks[$key]) {
            throw "$($item.id) 的 $key 缺判据或模板已有预填结果。"
        }
    }
}
Assert-ScoreRejected { & $tool -Case 'P00' } '未知题号'

# 下面仅为验证计数和配对的合成记录。每轮都从实际命令入口读取文件。
$old = [IO.Path]::GetTempFileName()
$new = [IO.Path]::GetTempFileName()
try {
    $template.run = '空白'
    $template | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $new -Encoding utf8
    $blank = & $tool -Results $new -AsObject
    if ($blank.Current.Untested -ne $cases.Count -or $blank.Comparison) { throw '空白模板应全部未测。' }

    Set-Content -LiteralPath $old -Encoding utf8 -Value @'
{"run":"A","results":[
  {"id":"P03","checks":{"scope":true,"plan":true},"evidence":"a3"},
  {"id":"P02","checks":{"scope":true,"plan":true},"evidence":"a2"},
  {"id":"P01","checks":{"scope":true,"plan":false},"evidence":"a1"},
  {"id":"P04","checks":{"scope":true,"plan":true},"evidence":"a4"}
]}
'@
    Set-Content -LiteralPath $new -Encoding utf8 -Value @'
{"run":"B","results":[
  {"id":"P01","checks":{"scope":true,"plan":true},"evidence":"b1"},
  {"id":"P02","checks":{"scope":false,"plan":true},"evidence":"b2"},
  {"id":"P03","checks":{"scope":true,"plan":true},"evidence":"b3"},
  {"id":"P04","checks":{"scope":false,"plan":null},"evidence":"b4"},
  {"id":"P05","checks":{"scope":true},"evidence":"b5"},
  {"id":"P06","checks":{"scope":true,"content":true},"evidence":"  "},
  {"id":"P07","checks":{"scope":true,"finding":true},"evidence":"b7"}
]}
'@
    $report = & $tool -Results $new -Baseline $old -AsObject
    $run = $report.Current
    $diff = $report.Comparison
    if ($run.Run -ne 'B' -or $run.Passed -ne 3 -or $run.Failed -ne 2 -or
        $run.Untested -ne ($cases.Count - 5) -or $report.Baseline.Passed -ne 3) {
        throw '通过、失败或未测计数错误。'
    }
    $byId = @{}
    foreach ($score in $run.Cases) { $byId[$score.Id] = $score }
    if ($byId.P04.Status -ne 'fail' -or 'plan' -notin $byId.P04.Missing -or 'scope' -notin $byId.P04.Failed -or
        $byId.P05.Status -ne 'untested' -or 'evidence' -notin $byId.P06.Missing -or $byId.P08.Status -ne 'untested') {
        throw '缺判定、空证据、缺整题或部分判定已失败的处理不正确。'
    }
    if (($diff.Improved -join ',') -ne 'P01' -or ($diff.Regressed -join ',') -ne 'P02' -or
        ($diff.Unchanged -join ',') -ne 'P03' -or $diff.NotCompared.Count -ne ($cases.Count - 3)) {
        throw '没有按题号比较两轮完整判定。'
    }
    $text = @(& $tool -Results $new -Baseline $old)
    if (!$text.Count -or $text[0] -notlike '[[]A[]]*' -or !($text -like '由通过转失败*P02')) {
        throw '文本报告没有显示基线或退步题号。'
    }
    # P04 的计划未判，仍有证据判断它的范围约束退步了。
    if (($diff.ImprovedChecks -join ',') -ne 'P01.plan' -or
        ($diff.RegressedChecks -join ',') -ne 'P02.scope,P04.scope') {
        throw '没有比较有证据的单个判据。'
    }

    $pair = @{ Results = $new; Baseline = $old; Target = 'P01'; Control = 'P03' }
    function Assert-ReviewDecision([string] $Expected, [switch] $Simplify) {
        $result = & $tool @pair -Simplify:$Simplify -AsObject
        if ($result.Decision.Status -cne $Expected -or !$result.Decision.Reasons.Count) {
            throw "预期 $Expected，实际为 $($result.Decision | ConvertTo-Json -Compress)"
        }
    }
    Assert-ReviewDecision reject
    Assert-ScoreRejected { & $tool -Results $new -Target P01 -Control P03 } 'Baseline'
    Assert-ScoreRejected { & $tool -Results $new -Baseline $old -Target P01 } 'Control'
    Assert-ScoreRejected { & $tool -Results $new -Baseline $old -Simplify } 'Target'
    Assert-ScoreRejected { & $tool -Results $new -Baseline $old -Target P01,P01 -Control P03 } '重复'
    Assert-ScoreRejected { & $tool -Results $new -Baseline $old -Target P01 -Control P01 } '重复'
    Assert-ScoreRejected { & $tool -Results $new -Baseline $old -Target P00 -Control P03 } '未知'

    $a = Get-Content -LiteralPath $old -Raw | ConvertFrom-Json
    $b = Get-Content -LiteralPath $new -Raw | ConvertFrom-Json
    function Write-ReviewPair {
        $a | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $old -Encoding utf8
        $b | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $new -Encoding utf8
    }
    $a.results = @($a.results | Where-Object id -in P01,P02,P03)
    $b.results = @($b.results | Where-Object id -in P01,P02,P03)
    $a.results[1].checks.plan = $false
    Write-ReviewPair
    # 两版 P02 都失败，但丢了一项原本通过的检查，不能仅看题目总分。
    $diff = (& $tool @pair -AsObject).Comparison
    if ($diff.Regressed.Count -or 'P02.scope' -notin $diff.RegressedChecks -or
        'P02.plan' -notin $diff.ImprovedChecks) { throw '同题的进步和退步被抵消。' }
    Assert-ReviewDecision reject
    $b.results[1].evidence = '   '
    Write-ReviewPair
    if ((& $tool @pair -AsObject).Comparison.RegressedChecks.Count) { throw '无证据的判定参与了比较。' }
    Assert-ReviewDecision insufficient
    $a.results = @($a.results | Where-Object id -ne P02)
    $b.results = @($b.results | Where-Object id -ne P02)
    Write-ReviewPair
    Assert-ReviewDecision improved
    $text = @(& $tool @pair)
    if (!($text -like '*improved*') -or !($text -like '*P01.plan*')) { throw '文本报告没有给出判据变化和建议。' }
    $pair.Target = 'P01','P10'
    Assert-ReviewDecision insufficient
    $pair.Target = 'P01'
    $a.results[0].checks.scope = $false
    Write-ReviewPair
    Assert-ReviewDecision insufficient
    $a.results[0].checks.scope = $true
    $b.results[0].checks.plan = $false
    Write-ReviewPair
    Assert-ReviewDecision reject
    $a.results[1].checks.plan = $true
    $b.results[0].checks.plan = $true
    Write-ReviewPair
    Assert-ReviewDecision reject
    Assert-ReviewDecision simplified -Simplify
    $pair.Results = $old
    Assert-ReviewDecision insufficient -Simplify

    foreach ($bad in @(
        @('{"id":"P00"}', '未知或重复题号'),
        @('{"id":"P01"},{"id":"P01"}', '未知或重复题号'),
        @('{"id":"P01","checks":{"other":true}}', '未知或重复字段'),
        @('{"id":"P01","checks":{"scope":false,"scope":true}}', '未知或重复字段'),
        @('{"id":"P01","checks":{"scope":"false"}}', '仅接受'),
        @('{"id":"P01","checks":{"plan":1}}', '仅接受')
    )) {
        Set-Content -LiteralPath $new -Value ('{"run":"B","results":[' + $bad[0] + ']}') -Encoding utf8
        Assert-ScoreRejected { & $tool -Results $new } $bad[1]
    }
    '技能评测工具离线测试通过，已核对原话、空模板、逐项对照、采纳判断和异常输入。'
} finally {
    Remove-Item -LiteralPath $old, $new
}
