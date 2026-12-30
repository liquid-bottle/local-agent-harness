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
    foreach ($part in 'Catalog','Context','Review','Knowledge','Skills','Capture','Note','Projects','Design') {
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
    $expected = foreach ($suiteName in 'config-offline','catalog','context','review','knowledge','skills','capture','note','projects','design','dispatch','model-http','learning','rule-version','resolve-skill','publish') {
        "signal --suite $suiteName --result pass"
    }
    if (($signals -join ',') -cne ($expected -join ',')) { throw '未按实际运行的套件逐一记录恢复。' }

    $signals.Clear()
    foreach ($file in 'scripts/lib/local-files.mjs','tests/workspace.mjs') {
        $suites = (& $entry -List -Changed $file).Suites
        if (($suites -join ',') -cne 'config,dispatch,model-http,learning,rule-version,resolve-skill,publish') {
            throw "未覆盖 $file 的全部 Node 测试。"
        }
    }
    foreach ($lib in 'collection','skills') {
        $suites = (& $entry -List -Changed "scripts/lib/$lib.mjs").Suites
        if (($suites -join ',') -cne 'config,resolve-skill,publish') { throw "未覆盖 $lib 的路由和发布检查。" }
    }
    $plan = & $entry -List -Changed 'scripts\lib\outbound.mjs','scripts/lib/evidence.ps1','./tests/dispatch.test.mjs'
    if ($plan.Full -or ($plan.Suites -join ',') -cne 'config,context,note,projects,dispatch,model-http' -or $signals.Count) {
        throw '选择检查时有遗漏、重复或意外写入。'
    }
    foreach ($paths in @(@('other.txt'),@('scripts/Resolve-HarnessRoot.ps1'),@('scripts/Get-HarnessContext.ps1','AGENTS.md'),@())) {
        $fallback = & $entry -List -Changed $paths
        if (!$fallback.Full -or $fallback.Suites.Count -ne $expected.Count) { throw '未识别的改动未回退全量。' }
    }
    $null = & $entry -Offline -Changed 'scripts/Test-HarnessDesign.ps1'
    if (($signals -join ',') -cne 'signal --suite config-offline --result pass,signal --suite design --result pass') {
        throw '没有按实际执行的子集记录信号。'
    }
    # 在临时仓库里走一次真实的 Git 入口，包含暂存、未跟踪和改名。
    if (Get-Command git -ErrorAction SilentlyContinue) {
        $sandbox = Join-Path $sample 'git-test'
        $gitTests = Join-Path $sandbox 'tests'
        $null = [IO.Directory]::CreateDirectory($gitTests)
        $gitEntry = Join-Path $gitTests 'Run.ps1'
        Copy-Item -LiteralPath $entry -Destination $gitEntry
        git -C $sandbox init -q
        if ($LASTEXITCODE -ne 0) { throw '不能创建 Git 样本。' }
        git -C $sandbox config core.hooksPath disabled-hooks
        git -C $sandbox config core.autocrlf false
        Set-Content -LiteralPath (Join-Path $gitTests 'dispatch.test.mjs') -Value 'sample'
        git -C $sandbox add -- tests
        git -C $sandbox -c user.name=Tests -c user.email=tests -c commit.gpgSign=false commit --quiet -m baseline
        if ($LASTEXITCODE -ne 0 -or !(& $gitEntry -List -FromGit).Full) { throw '空差异应回退全量。' }
        git -C $sandbox mv tests/dispatch.test.mjs tests/model-http.test.mjs
        Set-Content -LiteralPath (Join-Path $gitTests 'Test-HarnessDesign.ps1') -Value ''
        $selected = & $gitEntry -List -FromGit
        if (($selected.Suites -join ',') -ne 'config,design,dispatch,model-http') { throw 'Git 选择漏掉旧路径、新路径或未跟踪文件。' }
        Set-Content -LiteralPath (Join-Path $gitTests '额外 文件.txt') -Value ''
        if (!(& $gitEntry -List -FromGit).Full) { throw '未映射的新文件未触发全量。' }
        # 在并列目录里仅选择通用子目录中的改动，不把其他模块带入。
        $nested = Join-Path $sandbox 'harness/tests/Run.ps1'
        $null = [IO.Directory]::CreateDirectory((Split-Path -Parent $nested))
        Copy-Item -LiteralPath $entry -Destination $nested
        git -C $sandbox add -- harness
        git -C $sandbox -c user.name=Tests -c user.email=tests -c commit.gpgSign=false commit --quiet -m nested
        if ($LASTEXITCODE -ne 0) { throw '无法建立并列目录基线。' }
        $null = [IO.Directory]::CreateDirectory((Join-Path $sandbox 'harness/scripts'))
        Set-Content -LiteralPath (Join-Path $sandbox 'harness/scripts/resolve-skill.mjs') -Value 'sample'
        if (((& $nested -List -FromGit).Suites -join ',') -cne 'config,resolve-skill,publish') {
            throw '未能按通用目录的相对路径选择回归。'
        }
        $checked = (Resolve-Path -LiteralPath $sandbox).ProviderPath
        if ($checked -cne $sandbox -or (Split-Path -Parent $checked) -cne $sample) { throw '样本目录越界。' }
        Remove-Item -LiteralPath $checked -Recurse -Force
    }

    $recordExit = 31
    $failNode = 'model-http.test.mjs'
    Test-CaptureFailure 'model-http 测试失败，退出码 17' @{ Offline = $true }
    Test-CaptureFailure 'model-http 测试失败，退出码 17' @{ Offline = $true; Changed = @('scripts/lib/outbound.mjs') }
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
