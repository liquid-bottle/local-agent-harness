#Requires -Version 7.0
[CmdletBinding()]
param([switch] $Check)

$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot '../harness/scripts/Install-Harness.ps1') @PSBoundParameters
