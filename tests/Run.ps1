#Requires -Version 7.0
[CmdletBinding()]
param([switch] $Offline, [switch] $NoRecord)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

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
    foreach ($part in 'Catalog','Context','Review','Knowledge','Skills','Capture','Note','Projects') {
        Invoke-HarnessSuite $part.ToLowerInvariant() (Join-Path $PSScriptRoot "Test-Harness$part.ps1")
    }
    foreach ($id in 'dispatch','model-http','learning','rule-version','publish') {
        Invoke-HarnessSuite $id (Join-Path $PSScriptRoot "$id.test.mjs")
    }
} finally {
    Pop-Location
}
