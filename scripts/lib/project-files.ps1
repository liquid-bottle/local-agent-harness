# 调用方先通过 Resolve-HarnessRoot 验证项目根。逐段检查，不能跟随链接再判断位置。
function Get-HarnessLocalFile {
    param([string] $Root, [string] $Path, [switch] $AllowMissing)
    $relative = $Path.Replace('\', '/') -replace '^\./', ''
    if (!$relative -or $relative -match '[:\x60\x00-\x1f]' -or [IO.Path]::IsPathRooted($relative)) {
        throw '请使用项目内的相对路径。'
    }
    $parts = $relative.Split('/')
    foreach ($part in $parts) {
        if (!$part -or $part.EndsWith('.') -or $part.EndsWith(' ') -or
            $part -match '^(\.harness|\.git|\.env(\..*)?)$|^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)') {
            throw '不接受空段、上级路径、设备名、项目私有记录或环境文件。'
        }
    }
    $full = $Root
    foreach ($part in $parts) {
        $full = Join-Path $full $part
        try { $item = Get-Item -LiteralPath $full -Force -ErrorAction Stop }
        catch [Management.Automation.ItemNotFoundException] {
            if ($AllowMissing) { return $null }
            throw
        }
        if ($item.LinkType -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw '材料不能经过链接或目录联接。'
        }
    }
    if ($item.PSIsContainer) { throw "请逐个指定文件，不能传目录 $relative" }
    $item
}
