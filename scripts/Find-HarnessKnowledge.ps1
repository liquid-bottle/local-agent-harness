#Requires -Version 7.0
[CmdletBinding(PositionalBinding = $false)]
param(
    [string] $Query,
    [ValidateSet('architecture', 'decision', 'lesson', IgnoreCase = $false)]
    [string] $Kind,
    [ValidateNotNullOrEmpty()][string] $ProjectRoot = $PWD.ProviderPath
)

$ErrorActionPreference = 'Stop'

function Assert-KnowledgePath([IO.FileSystemInfo] $Item) {
    if ($Item.LinkType -or ($Item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "知识库不能经过符号链接或目录联接 $($Item.FullName)"
    }
}

$project = & (Join-Path $PSScriptRoot 'Resolve-HarnessRoot.ps1') -ProjectRoot $ProjectRoot
$root = Join-Path $project 'knowledge'
if (!(Test-Path -LiteralPath $root)) { return }
Assert-KnowledgePath (Get-Item -LiteralPath $root -Force)
$kinds = if ($Kind) { $Kind } else { 'architecture', 'decision', 'lesson' }
$listOnly = [string]::IsNullOrWhiteSpace($Query)

# 只取约定目录的直属条目。查询词只用于比较文本，不参与构造路径。
foreach ($scope in $kinds) {
    $dir = Join-Path $root $scope
    if (!(Test-Path -LiteralPath $dir -PathType Container)) { continue }
    Assert-KnowledgePath (Get-Item -LiteralPath $dir -Force)
    $files = Get-ChildItem -LiteralPath $dir -File -Filter '*.md' |
        Where-Object { !$_.Name.StartsWith('.') } | Sort-Object Name

    foreach ($file in $files) {
        Assert-KnowledgePath $file
        $path = "knowledge/$scope/$($file.Name)"
        $reader = $file.OpenText()
        try {
            $line = $reader.ReadLine()
            if ($line -notmatch '^#[ \t]+(\S.*)$') { throw "$path 首行缺少一级标题。" }
            $title = $Matches[1].Trim()
            if ($listOnly) {
                [pscustomobject]@{ Kind = $scope; Title = $title; Path = $path }
                continue
            }
            $number = 1
            while ($null -ne $line) {
                if ($line.IndexOf($Query, [StringComparison]::OrdinalIgnoreCase) -ge 0) {
                    [pscustomobject]@{
                        Kind = $scope
                        Title = $title
                        Path = $path
                        LineNumber = $number
                        Match = $line
                    }
                }
                $line = $reader.ReadLine()
                $number++
            }
        } finally {
            $reader.Dispose()
        }
    }
}
