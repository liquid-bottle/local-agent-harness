#Requires -Version 7.0
[CmdletBinding()]
param([switch] $Offline, [switch] $NoRecord)

$ErrorActionPreference = 'Stop'
$collection = Split-Path -Parent $PSScriptRoot
& (Join-Path $collection 'harness/tests/Run.ps1') @PSBoundParameters
foreach ($id in 'soft_req','soft_dev') {
    Push-Location -LiteralPath (Join-Path $collection $id)
    try {
        & node --test
        if ($LASTEXITCODE -ne 0) { throw "$id 回归失败。" }
    } finally {
        Pop-Location
    }
}
