#Requires -Version 7.0
# 由 learn.mjs 调用。只使用本次试改目录内的对照文件。
$ErrorActionPreference = 'Stop'
if ($PWD.ProviderPath -ne (Split-Path -Parent $PSScriptRoot)) { throw '仅在 Harness 根目录核对规则试验。' }
$test = [Console]::In.ReadToEnd() | ConvertFrom-Json
if ($test.version -cnotmatch '^[a-z0-9]+(-[a-z0-9]+)*$' -or $test.version.Length -gt 64) {
    throw '版本编号无效。'
}
$trial = Join-Path (Split-Path -Parent $PSScriptRoot) ".harness/learning/trials/$($test.version)"
$options = @{
    Baseline = Join-Path $trial 'before.json'
    Results = Join-Path $trial 'after.json'
    Target = $test.target
    Control = $test.control
    Simplify = ($test.simplify -eq $true)
    AsObject = $true
}
$report = & (Join-Path $PSScriptRoot 'Measure-HarnessSkills.ps1') @options
if (!$test.holdout.Count) { throw '缺少留出题。' }
foreach ($id in $test.holdout) {
    if ($id -cnotin $report.Current.Cases.Id -or $id -in $report.Comparison.NotCompared -or
        $id -in $test.target -or $id -in $test.control -or
        ($report.Current.Cases | Where-Object Id -eq $id).Status -ne 'pass') {
        $report.Decision.Status = 'reject'
        $report.Decision.Reasons += '留出题缺测、重复或未通过。'
    }
}
$report.Decision | ConvertTo-Json -Depth 5 -Compress
