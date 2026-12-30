#Requires -Version 7.0
[CmdletBinding(DefaultParameterSetName='Paths')]
param(
    [switch] $Offline, [switch] $NoRecord,
    [Parameter(ParameterSetName='Paths')][AllowEmptyCollection()][string[]] $Changed,
    [Parameter(ParameterSetName='Git')][switch] $FromGit,
    [switch] $List
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

$parts = 'Catalog','Context','Review','Knowledge','Skills','Capture','Note','Projects','Design'
$nodeSuites = 'dispatch','model-http','learning','rule-version','resolve-skill','publish'
$all = @('config') + @($parts.ToLowerInvariant()) + $nodeSuites

# 只看当前工作树的暂存、未暂存、新增和删除。把改名视为一删一增，避免漏掉旧入口。
function Get-HarnessChanges {
    $top = git -C $root rev-parse --show-toplevel 2>$null
    if ($LASTEXITCODE -ne 0 -or !$top) { return }
    $repository = (Get-Item -LiteralPath $top).FullName
    $prefix = ''
    if ($repository -cne $root) {
        if ((Join-Path $repository 'harness') -cne $root) { return }
        $prefix = 'harness/'
    }
    $status = git -C $root status --porcelain=v1 -z --untracked-files=all --no-renames -- . 2>$null
    if ($LASTEXITCODE -ne 0 -or $status -isnot [string] -or !$status.EndsWith([char]0)) { return }
    $entries = @($status.Split([char]0, [StringSplitOptions]::RemoveEmptyEntries))
    if (@($entries | Where-Object { $_ -notmatch '^.{2} .+$' }).Count) { return }
    if (@($entries | Where-Object { !$_.Substring(3).StartsWith($prefix,[StringComparison]::Ordinal) }).Count) { return }
    foreach ($entry in $entries) { $entry.Substring(3 + $prefix.Length) }
}

function Select-HarnessSuites([string[]] $Files) {
    if (!$Files.Count) { return $all }
    $map = @{
        'scripts/dispatch.mjs'='dispatch'
        'scripts/lib/dispatch.mjs'='dispatch'
        'scripts/lib/model-http.mjs'='dispatch','model-http'
        'scripts/lib/outbound.mjs'='dispatch','model-http'
        'scripts/learn.mjs'='capture','learning'
        'scripts/Test-HarnessTrial.ps1'='skills','learning'
        'scripts/rule-version.mjs'='learning','rule-version'
        'scripts/resolve-skill.mjs'='resolve-skill','publish'
        'scripts/lib/collection.mjs'='resolve-skill','publish'
        'scripts/lib/skills.mjs'='resolve-skill','publish'
        'scripts/lib/local-files.mjs'=$nodeSuites
        'tests/workspace.mjs'=$nodeSuites
        'scripts/lib/publish.mjs'='publish'
        'scripts/publish.mjs'='publish'
        'scripts/Find-HarnessKnowledge.ps1'='knowledge'
        'scripts/New-HarnessReview.ps1'='review'
        'scripts/Test-HarnessDesign.ps1'='design'
        'scripts/Set-HarnessNote.ps1'='note','projects','context'
        'scripts/Get-HarnessContext.ps1'='context','note','projects'
        'scripts/lib/evidence.ps1'='context','note','projects'
        'scripts/Measure-HarnessSkills.ps1'='skills','learning'
        'evals/cases.json'='skills','learning'
        'examples/report.task.json'='dispatch'
        'examples/models.example.json'='dispatch'
    }
    foreach ($part in $parts) { $map["tests/Test-Harness$part.ps1"] = $part.ToLowerInvariant() }
    foreach ($suite in $nodeSuites) { $map["tests/$suite.test.mjs"] = $suite }
    $needed = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
    $null = $needed.Add('config')
    foreach ($file in $Files) {
        if ([string]::IsNullOrWhiteSpace($file)) { return $all }
        $path = $file.Replace('\','/') -replace '^\./',''
        if (!$map.ContainsKey($path)) { return $all }
        foreach ($id in $map[$path]) { $null = $needed.Add($id) }
    }
    $all | Where-Object { $needed.Contains($_) }
}

$paths = $Changed
if ($FromGit) {
    try { $paths = @(Get-HarnessChanges) }
    catch { $paths = @() }
}
$selected = @(Select-HarnessSuites $paths)
$full = $selected.Count -eq $all.Count
if ($List) {
    return [pscustomobject]@{ Full=$full; Offline=$Offline.IsPresent; Suites=$selected }
}
if (!$full) { "开发期检查 $($selected -join ', ')。交付前仍须跑完整回归。" }

function Write-HarnessSignal([string] $Suite, [string] $Result) {
    if ($NoRecord) { return }
    $previous = $global:LASTEXITCODE
    try {
        if ($Result -eq 'pass' -and !(Test-Path -LiteralPath (Join-Path $root '.harness/learning'))) { return }
        & node (Join-Path $root 'scripts/learn.mjs') signal --suite $Suite --result $Result > $null 2>&1
        if ($LASTEXITCODE -ne 0) { throw '写入失败' }
    } catch {
        Write-Warning "未能记录 $Suite 的测试结果，保留原始测试状态。" -WarningAction Continue
    } finally {
        $global:LASTEXITCODE = $previous
    }
}

function Invoke-HarnessSuite([string] $Id, [string] $Path, [hashtable] $Options = @{}) {
    try {
        if ($Path.EndsWith('.mjs')) {
            & node --test --test-reporter=spec $Path
            if ($LASTEXITCODE -ne 0) { throw "$Id 测试失败，退出码 $LASTEXITCODE。" }
        } else {
            & $Path @Options
            if (!$?) { throw "$Id 测试失败，退出码 $LASTEXITCODE。" }
        }
    } catch {
        Write-HarnessSignal $Id 'fail'
        throw
    }
    Write-HarnessSignal $Id 'pass'
}

# 这是 Harness 本身的测试，不能把它的运行记录写到调用者项目。
Push-Location -LiteralPath $root
try {
    $configId = if ($Offline) { 'config-offline' } else { 'config' }
    Invoke-HarnessSuite $configId (Join-Path $root 'scripts/Test-Harness.ps1') @{ Offline = $Offline }
    foreach ($part in $parts) {
        if ($part -notin $selected) { continue }
        Invoke-HarnessSuite $part.ToLowerInvariant() (Join-Path $PSScriptRoot "Test-Harness$part.ps1")
    }
    foreach ($id in $nodeSuites) {
        if ($id -notin $selected) { continue }
        Invoke-HarnessSuite $id (Join-Path $PSScriptRoot "$id.test.mjs")
    }
} finally {
    Pop-Location
}
