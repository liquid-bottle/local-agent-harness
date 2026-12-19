#Requires -Version 7.0
[CmdletBinding(DefaultParameterSetName = 'List', PositionalBinding = $false)]
param(
    [Parameter(ParameterSetName = 'List')][switch] $List,
    [Parameter(ParameterSetName = 'Case', Mandatory)][string] $Case,
    [Parameter(ParameterSetName = 'Template', Mandatory)][switch] $Template,
    [Parameter(ParameterSetName = 'Report', Mandatory)][string] $Results,
    [Parameter(ParameterSetName = 'Report')][ValidateNotNullOrEmpty()][string] $Baseline,
    [Parameter(ParameterSetName = 'Report')][ValidateNotNullOrEmpty()][string[]] $Target,
    [Parameter(ParameterSetName = 'Report')][ValidateNotNullOrEmpty()][string[]] $Control,
    [Parameter(ParameterSetName = 'Report')][switch] $Simplify,
    [Parameter(ParameterSetName = 'Report')][switch] $AsObject
)

$ErrorActionPreference = 'Stop'
$catalog = Join-Path (Split-Path -Parent $PSScriptRoot) 'evals/cases.json'
$cases = Get-Content -LiteralPath $catalog -Raw -Encoding utf8 | ConvertFrom-Json -AsHashtable -NoEnumerate
$index = @{}
foreach ($item in $cases) {
    if (!$item.id -or !$item.prompt -or !$item.checks.Count -or $index.Contains($item.id)) {
        throw "题库中有空项或重复编号 $($item.id)"
    }
    $index[$item.id] = $item
}

switch ($PSCmdlet.ParameterSetName) {
    'List' {
        foreach ($item in $cases) { "$($item.id)  $($item.prompt)" }
        return
    }
    'Case' {
        if ($Case -cnotin $index.Keys) { throw "未知题号 $Case" }
        $index[$Case].prompt
        return
    }
    'Template' {
        $rows = foreach ($item in $cases) {
            $checks = [ordered]@{}
            foreach ($key in $item.checks.Keys) { $checks[$key] = $null }
            [ordered]@{ id = $item.id; checks = $checks; evidence = '' }
        }
        [ordered]@{ run = ''; results = @($rows) } | ConvertTo-Json -Depth 5
        return
    }
}

$decide = $PSBoundParameters.ContainsKey('Target') -or $PSBoundParameters.ContainsKey('Control') -or $Simplify
if ($decide) {
    if (!$Baseline -or !$Target -or !$Control) { throw '判断能否采纳须同时指定 -Baseline、-Target 和 -Control。' }
    $selected = @()
    foreach ($id in ($Target + $Control)) {
        if ($id -cnotin $index.Keys -or $id -in $selected) { throw "目标和对照中有未知或重复题号 $id" }
        $selected += $id
    }
}

# 逐个读字段，防止同名键覆盖已有判定。
function Get-ReviewFields($Element, [string[]] $Names) {
    if ($Element.ValueKind -ne 'Object') { throw '评测记录应为 JSON 对象。' }
    $fields = @{}
    foreach ($field in $Element.EnumerateObject()) {
        if ($field.Name -cnotin $Names -or $fields.Contains($field.Name)) {
            throw "未知或重复字段 $($field.Name)"
        }
        $fields[$field.Name] = $field.Value
    }
    $fields
}

function Measure-ReviewRun([string] $Path) {
    $doc = [Text.Json.JsonDocument]::Parse([string](Get-Content -LiteralPath $Path -Raw -Encoding utf8))
    try {
        $data = Get-ReviewFields $doc.RootElement run,results
        if ($data.run.ValueKind -ne 'String' -or !$data.run.GetString().Trim() -or
            $data.results.ValueKind -ne 'Array') { throw '请填写 run 名称和 results 数组。' }
        $records = @{}
        foreach ($entry in $data.results.EnumerateArray()) {
            $row = Get-ReviewFields $entry id,checks,evidence
            if ($row.id.ValueKind -ne 'String') { throw '缺少有效题号 id。' }
            $id = $row.id.GetString()
            if ($id -cnotin $index.Keys -or $records.Contains($id)) { throw "未知或重复题号 $id" }
            $records[$id] = $row
        }

        $scores = foreach ($item in $cases) {
            $row = $records[$item.id]
            $checks = @{}
            if ($row.checks -and $row.checks.ValueKind -ne 'Null') {
                $checks = Get-ReviewFields $row.checks $item.checks.Keys
            }
            $failed = @()
            $missing = @()
            foreach ($key in $item.checks.Keys) {
                $value = $checks[$key]
                if (!$value -or $value.ValueKind -eq 'Null') { $missing += $key }
                elseif ($value.ValueKind -eq 'False') { $failed += $key }
                elseif ($value.ValueKind -ne 'True') { throw "$($item.id) 的 $key 仅接受 true、false 或 null。" }
            }
            if ($row.evidence.ValueKind -ne 'String' -or !$row.evidence.GetString().Trim()) {
                $missing += 'evidence'
            }
            $status = if ($failed.Count) { 'fail' } elseif ($missing.Count) { 'untested' } else { 'pass' }
            # 全空的模板行和未列出的题都不算参测。
            $started = $missing.Count -lt ($item.checks.Count + 1)
            [pscustomobject]@{ Id = $item.id; Status = $status; Failed = $failed; Missing = $missing; Started = $started }
        }
        [pscustomobject]@{
            Run = $data.run.GetString()
            Passed = @($scores | Where-Object Status -eq pass).Count
            Failed = @($scores | Where-Object Status -eq fail).Count
            Untested = @($scores | Where-Object Status -eq untested).Count
            Cases = @($scores)
        }
    } finally {
        $doc.Dispose()
    }
}

function Get-ReviewDecision($Before, $Current, $Comparison, $Target, $Control, $Simplify) {
    $reject = @()
    $gaps = @()
    if ($Comparison.RegressedChecks.Count) { $reject += "判据退步 $($Comparison.RegressedChecks -join ', ')" }
    if ($Before.Run.Trim() -eq $Current.Run.Trim()) { $gaps += '两轮同名，无法区分版本。' }
    foreach ($row in $Before.Cases) {
        if ($row.Id -in $Control -and $row.Status -eq 'fail') { $gaps += "$($row.Id) 在旧版未通过，不能作为正常对照。" }
        if ($Simplify -and $row.Status -eq 'fail' -and !$row.Missing.Count) { $reject += "精简前 $($row.Id) 未通过。" }
    }
    foreach ($row in $Current.Cases) {
        if ($row.Id -in $Comparison.NotCompared) {
            if ($row.Id -in ($Target + $Control) -or $row.Id -in $Comparison.Incomplete) {
                $gaps += "$($row.Id) 缺少配对判定或证据。"
            }
        } elseif ($row.Status -eq 'fail' -and ($Simplify -or $row.Id -in $Target)) {
            $reject += "新版 $($row.Id) 未通过。"
        }
    }
    if ($reject.Count) { return [pscustomobject]@{ Status = 'reject'; Reasons = $reject + $gaps } }
    if ($gaps.Count) { return [pscustomobject]@{ Status = 'insufficient'; Reasons = $gaps } }
    if ($Simplify) {
        return [pscustomobject]@{ Status = 'simplified'; Reasons = @('实测题两版均通过。另核实精简收益和受影响的引用。') }
    }
    $fixed = @($Comparison.Improved | Where-Object { $_ -in $Target })
    if ($fixed.Count) { return [pscustomobject]@{ Status = 'improved'; Reasons = @("目标题转为通过 $($fixed -join ', ')") } }
    [pscustomobject]@{ Status = 'reject'; Reasons = @('没有目标题从失败转为通过。') }
}

$current = Measure-ReviewRun $Results
$before = $comparison = $decision = $null
if ($Baseline) {
    $before = Measure-ReviewRun $Baseline
    $comparison = [pscustomobject]@{
        Improved = @(); Regressed = @(); Unchanged = @(); NotCompared = @()
        ImprovedChecks = @(); RegressedChecks = @(); Incomplete = @()
    }
    # 两轮按同一题库顺序展开。有证据的判据可单独比较，整题仍须判完。
    for ($i = 0; $i -lt $cases.Count; $i++) {
        $old = $before.Cases[$i]
        $new = $current.Cases[$i]
        if ('evidence' -notin $old.Missing -and 'evidence' -notin $new.Missing) {
            foreach ($key in $cases[$i].checks.Keys) {
                if ($key -in $old.Missing -or $key -in $new.Missing) { continue }
                if ($key -in $old.Failed -and $key -notin $new.Failed) { $comparison.ImprovedChecks += "$($new.Id).$key" }
                if ($key -notin $old.Failed -and $key -in $new.Failed) { $comparison.RegressedChecks += "$($new.Id).$key" }
            }
        }
        if ($old.Missing.Count -or $new.Missing.Count) {
            $comparison.NotCompared += $new.Id
            if ($old.Started -or $new.Started) { $comparison.Incomplete += $new.Id }
        }
        elseif ($old.Status -eq $new.Status) { $comparison.Unchanged += $new.Id }
        elseif ($new.Status -eq 'pass') { $comparison.Improved += $new.Id }
        else { $comparison.Regressed += $new.Id }
    }
    if ($decide) { $decision = Get-ReviewDecision $before $current $comparison $Target $Control $Simplify }
}
if ($AsObject) {
    [pscustomobject]@{ Current = $current; Baseline = $before; Comparison = $comparison; Decision = $decision }
    return
}

foreach ($run in $before, $current) {
    if (!$run) { continue }
    "[$($run.Run)] 通过 $($run.Passed) / 失败 $($run.Failed) / 未测 $($run.Untested) / 共 $($cases.Count) 题"
    foreach ($score in $run.Cases) {
        $label = @{ pass = '通过'; fail = '失败'; untested = '未测' }[$score.Status]
        $line = "  $($score.Id)  $label"
        if ($score.Failed.Count) { $line += "  未通过 $($score.Failed -join ', ')" }
        if ($score.Missing.Count) { $line += "  缺 $($score.Missing -join ', ')" }
        $line
    }
}
if ($comparison) {
    "由失败转通过 $($comparison.Improved.Count)  $($comparison.Improved -join ', ')"
    "由通过转失败 $($comparison.Regressed.Count)  $($comparison.Regressed -join ', ')"
    "整题状态相同 $($comparison.Unchanged.Count)  $($comparison.Unchanged -join ', ')"
    "未比较 $($comparison.NotCompared.Count)  $($comparison.NotCompared -join ', ')"
    "判据改善 $($comparison.ImprovedChecks.Count)  $($comparison.ImprovedChecks -join ', ')"
    "判据退步 $($comparison.RegressedChecks.Count)  $($comparison.RegressedChecks -join ', ')"
}
if ($decision) {
    "采纳判断 $($decision.Status)  $($decision.Reasons -join ' ')"
}
