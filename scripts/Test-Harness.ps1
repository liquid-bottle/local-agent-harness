#Requires -Version 7.0
[CmdletBinding()]
param([switch] $Offline)

$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot '../harness/scripts/Test-Harness.ps1') @PSBoundParameters
