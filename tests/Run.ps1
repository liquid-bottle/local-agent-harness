#Requires -Version 7.0
[CmdletBinding()]
param([switch] $Offline, [switch] $NoRecord)

$ErrorActionPreference = 'Stop'
$collection = Split-Path -Parent $PSScriptRoot
& (Join-Path $collection 'harness/tests/Run.ps1') @PSBoundParameters
foreach ($id in 'soft_req','soft_dev','soft_insight') {
    # 在真实并列布局中验证发布入口，独立安装和自定义路径另由通用套件覆盖。
    if (!(Test-Path -LiteralPath (Join-Path $collection 'harness/harnesses.local.json'))) {
        Push-Location -LiteralPath $PSScriptRoot
        try {
            $entry = @(& node ../harness/scripts/resolve-skill.mjs $id)
            $prefix = Join-Path $collection "$id/.agents/skills/"
            if ($LASTEXITCODE -ne 0 -or !$entry.Count -or !$entry[0].StartsWith($prefix, [StringComparison]::Ordinal)) {
                throw "没有读到 $id 的同级技能入口。"
            }
        } finally {
            Pop-Location
        }
    }
    Push-Location -LiteralPath (Join-Path $collection $id)
    try {
        & node --test
        if ($LASTEXITCODE -ne 0) { throw "$id 回归失败。" }
    } finally {
        Pop-Location
    }
}
