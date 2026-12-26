#Requires -Version 7.0
[CmdletBinding(PositionalBinding = $false)]
param([ValidateNotNullOrEmpty()][string] $ProjectRoot = $PWD.ProviderPath)

$ErrorActionPreference = 'Stop'
if (![IO.Path]::IsPathFullyQualified($ProjectRoot)) {
    throw '项目根目录必须是绝对路径。'
}
# 根目录由调用者确定。空项目也不回退到脚本目录、上级仓库或其他项目。
$full = [IO.Path]::GetFullPath($ProjectRoot)
if (!(Test-Path -LiteralPath $full -PathType Container)) {
    throw '项目根目录必须是已存在的文件系统目录。'
}
$dir = Get-Item -LiteralPath $full -Force
if ($dir -isnot [IO.DirectoryInfo]) { throw '项目根目录必须是已存在的文件系统目录。' }
$root = $dir.FullName
while ($dir) {
    if ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint) {
        throw "项目根目录不能经过符号链接或目录联接 $($dir.FullName)"
    }
    if (!$dir.Parent) { break }
    $dir = Get-Item -LiteralPath $dir.Parent.FullName -Force
}
$root
