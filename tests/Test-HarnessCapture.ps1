#Requires -Version 7.0
$ErrorActionPreference = 'Stop'
$sample = Join-Path ([IO.Path]::GetTempPath()) "harness capture $([guid]::NewGuid().ToString('N'))"
$tests = Join-Path $sample 'tests'
$config = Join-Path $sample 'scripts/Test-Harness.ps1'
$entry = Join-Path $tests 'Run.ps1'
$signals = [Collections.Generic.List[string]]::new()
$savedExitCode = $global:LASTEXITCODE
$recordExit = 0
$failNode = ''

# 仅在当前测试及其子脚本里替代 Node。验证完整参数，避免错误详情或路径传入记录。
function node {
    if ($args[0] -ceq '--test') {
        $global:LASTEXITCODE = if ($args[-1] -ceq (Join-Path $tests $failNode)) { 17 } else { 0 }
        return
    }
    if ($args[0] -cne (Join-Path $sample 'scripts/learn.mjs')) { throw '调用了样本目录之外的入口。' }
    if ($PWD.ProviderPath -ne $sample) { throw '测试信号会被记入错误的项目。' }
    $signals.Add($args[1..($args.Count - 1)] -join ' ')
    $global:LASTEXITCODE = $recordExit
}

function Test-CaptureFailure([string] $Message, [hashtable] $Options) {
    $signals.Clear()
    try { $null = & $entry @Options 3>$null }
    catch {
        if (!$_.Exception.Message.Contains($Message)) { throw }
        return
    }
    throw '测试失败被隐藏。'
}

$null = New-Item -ItemType Directory -Path $sample
try {
    $null = New-Item -ItemType Directory -Path $tests, (Split-Path -Parent $config)
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'Run.ps1') -Destination $entry
    foreach ($part in 'Catalog','Context','Review','Knowledge','Skills','Capture','Note','Projects') {
        Set-Content -LiteralPath (Join-Path $tests "Test-Harness$part.ps1") -Value ''
    }
    Set-Content -LiteralPath $config -Value 'param([switch]$Offline) throw "配置错误原文"'
    Test-CaptureFailure '配置错误原文' @{ Offline = $true }
    if (($signals -join ',') -cne 'signal --suite config-offline --result fail') { throw '未记录首个离线失败。' }
    Test-CaptureFailure '配置错误原文' @{}
    if (($signals -join ',') -cne 'signal --suite config --result fail') { throw '在线和离线配置检查混在了一起。' }
    Test-CaptureFailure '配置错误原文' @{ NoRecord = $true }
    if ($signals.Count) { throw '要求不记录时仍记录了失败。' }

    Set-Content -LiteralPath $config -Value 'param([switch]$Offline)'
    $null = New-Item -ItemType Directory -Path (Join-Path $sample '.harness/learning') -Force
    $null = & $entry -Offline -NoRecord
    if ($signals.Count) { throw '要求不记录时仍写入了恢复状态。' }
    $null = & $entry -Offline
    $expected = foreach ($suiteName in 'config-offline','catalog','context','review','knowledge','skills','capture','note','projects','dispatch','model-http','learning','rule-version','publish') {
        "signal --suite $suiteName --result pass"
    }
    if (($signals -join ',') -cne ($expected -join ',')) { throw '未按实际运行的套件逐一记录恢复。' }

    $recordExit = 31
    $failNode = 'model-http.test.mjs'
    Test-CaptureFailure 'model-http 测试失败，退出码 17' @{ Offline = $true }
    if ($signals[-1] -cne 'signal --suite model-http --result fail' -or $global:LASTEXITCODE -ne 17) {
        throw '记录工具覆盖了原始测试退出码或错误地标记了后续套件。'
    }
    Set-Content -LiteralPath (Join-Path $tests 'Test-HarnessContext.ps1') -Value 'throw "上下文测试原始错误"'
    Test-CaptureFailure '上下文测试原始错误' @{}
    if ($signals[-1] -cne 'signal --suite context --result fail') { throw '未识别出错的 PowerShell 套件。' }
    Set-Content -LiteralPath (Join-Path $tests 'Test-HarnessContext.ps1') -Value 'exit 19'
    Test-CaptureFailure 'context 测试失败，退出码 19' @{}
    if ($global:LASTEXITCODE -ne 19) { throw '未保留 PowerShell 脚本退出码。' }
    '测试记录检查通过，已核对失败、恢复、禁用记录、原始错误及退出码。'
} finally {
    $global:LASTEXITCODE = $savedExitCode
    $target = (Resolve-Path -LiteralPath $sample).Path
    if ($target -cne $sample -or (Split-Path -Leaf $target) -cnotmatch '^harness capture [0-9a-f]{32}$') {
        throw '样本目录超出本次测试范围，停止清理。'
    }
    Remove-Item -LiteralPath $target -Recurse
}
