#Requires -Version 7.0
[CmdletBinding()]
param([switch] $Offline, [switch] $NoRecord)

$ErrorActionPreference = 'Stop'
$collection = Split-Path -Parent $PSScriptRoot
& (Join-Path $collection 'harness/tests/Run.ps1') @PSBoundParameters

$resolver = Join-Path $collection 'harness/scripts/resolve-skill.mjs'
$ids = @(& node $resolver --list)
if ($LASTEXITCODE -ne 0 -or !$ids.Count) { throw '没有读到 Harness 清单。' }
$custom = Test-Path -LiteralPath (Join-Path $collection 'harness/harnesses.local.json')
foreach ($id in $ids) {
    $module = Join-Path $collection $id
    # 默认从测试目录验证同级查找。有本机映射时，从分册自身验证打包的入口。
    Push-Location -LiteralPath $(if ($custom) { $module } else { $PSScriptRoot })
    try {
        $entry = @(& node $resolver $id)
        $prefix = Join-Path $module '.agents/skills/'
        if ($LASTEXITCODE -ne 0 -or !$entry.Count -or !$entry[0].StartsWith($prefix, [StringComparison]::Ordinal)) {
            throw "没有读到 $id 的同级技能入口。"
        }
        Set-Location -LiteralPath $module
        & node --test
        if ($LASTEXITCODE -ne 0) { throw "$id 回归失败。" }
    } finally {
        Pop-Location
    }
}
