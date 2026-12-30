#Requires -Version 7.0
[CmdletBinding(PositionalBinding = $false)]
param(
    [ValidateSet('tasks', 'memory', IgnoreCase = $false)]
    [string] $Kind,
    [ValidatePattern('\A[a-z0-9-]+\z', Options = 'None')]
    [string] $Id,
    [switch] $ForEdit,
    [switch] $CheckEvidence,
    [switch] $Titles,
    [string] $Query,
    [ValidateRange(1,20)][int] $Limit = 5,
    [ValidateRange(0,2147483647)][int] $Skip = 0,
    [ValidateNotNullOrEmpty()][string] $ProjectRoot = $PWD.ProviderPath
)

$ErrorActionPreference = 'Stop'
$search = $PSBoundParameters.ContainsKey('Query')
if ($Titles -and ($search -or $Id -or $ForEdit -or $CheckEvidence)) {
    throw '标题分页不能与 -Query、-Id、-ForEdit 或 -CheckEvidence 同用。'
}
if ($CheckEvidence -and ($Kind -ne 'tasks' -or !$Id -or $ForEdit -or $search)) {
    throw '证据检查仅可与 -Kind tasks -Id 任务号同用。'
}
if ($search -and ($ForEdit -or !$Query.Trim() -or $Query.Length -gt 120 -or $Query -match '[\r\n\x00]')) {
    throw '查询词须为 1 到 120 个单行字符，检索摘录不能与 -ForEdit 同用。'
}
$seen = 0L
if ($search -or $Titles) {
    $hits = [Collections.Generic.List[object]]::new()
} elseif ($PSBoundParameters.ContainsKey('Limit') -or $PSBoundParameters.ContainsKey('Skip')) {
    throw '请指定 -Query 或 -Titles 再使用分页。'
}
if ($Id -and !$Kind) { throw '指定 -Id 时也要指定 -Kind tasks 或 -Kind memory。' }
if ($ForEdit -and !$Id) { throw '编辑前请指定 -Kind 和 -Id，逐条核对原文。' }

function Assert-HarnessPath([System.IO.FileSystemInfo] $Item) {
    if ($Item.LinkType -or ($Item.Attributes -band [System.IO.FileAttributes]::ReparsePoint)) {
        throw "不能读取符号链接、硬链接或目录联接 $($Item.FullName)"
    }
}

function Get-HarnessTitle([IO.StreamReader] $Reader) {
    # 不用 ReadLine，避免一条没有换行的记录占满列表或耗尽内存。
    $title = [Text.StringBuilder]::new()
    while ($true) {
        $next = $Reader.Read()
        if ($next -in -1, 10, 13) { break }
        if ($title.Length -ge 120) { return '（标题过长）' }
        $null = $title.Append([char] $next)
    }
    $line = $title.ToString()
    if ($line -notmatch '^#[ \t]+\S') { return '（缺少一级标题）' }
    $line
}

function Get-HarnessExcerpt([string] $Text, [int] $Position, [int] $Length) {
    if ($Text.Length -le 160) { return $Text }
    $left = [Math]::Min($Text.Length - 160, [Math]::Max(0, $Position - ((160 - $Length) -shr 1)))
    $right = $left + 160
    if ($left -gt 0 -and [char]::IsLowSurrogate($Text[$left])) { $left-- }
    if ($right -lt $Text.Length -and [char]::IsHighSurrogate($Text[$right - 1])) { $right++ }
    $fragment = $Text.Substring($left, $right - $left)
    if ($left -gt 0) { $fragment = '…' + $fragment }
    if ($right -lt $Text.Length) { $fragment += '…' }
    $fragment
}

$project = & (Join-Path $PSScriptRoot 'Resolve-HarnessRoot.ps1') -ProjectRoot $ProjectRoot
$root = Join-Path $project '.harness'
$kinds = if ($Kind) { $Kind } else { 'tasks', 'memory' }
$remaining = 8000
if (Test-Path -LiteralPath $root) { Assert-HarnessPath (Get-Item -Force -LiteralPath $root) }

foreach ($scope in $kinds) {
    $dir = Join-Path $root $scope
    if (!(Test-Path -LiteralPath $dir -PathType Container)) { continue }
    Assert-HarnessPath (Get-Item -Force -LiteralPath $dir)
    $filter = if ($Id) { "$Id.md" } else { '*.md' }
    $notes = Get-ChildItem -LiteralPath $dir -File -Filter $filter |
        Where-Object { $_.Name -cmatch '\A[a-z0-9-]+\.md\z' -and (!$Id -or $_.BaseName -ceq $Id) } |
        Sort-Object Name

    foreach ($note in $notes) {
        Assert-HarnessPath $note
        # 标题按文件计数。跳过的记录和下一页的首条都不必打开。
        if ($Titles) {
            $seen++
            if ($seen -le $Skip) { continue }
            if ($hits.Count -eq $Limit) {
                $hits[-1].NextSkip = $seen - 1
                return $hits
            }
        }
        if ($search -and $note.Length -gt 1MB) { throw "记录过大，请单独核对 $scope/$($note.Name)。" }
        $reader = if ($ForEdit -or $search -or $CheckEvidence) {
            [IO.StreamReader]::new($note.FullName, [Text.UTF8Encoding]::new($false, $true))
        } else { $note.OpenText() }
        try {
            if ($search) {
                $number = 0
                while ($null -ne ($line = $reader.ReadLine())) {
                    $number++
                    if ($scope -eq 'tasks' -and $line.StartsWith('<!-- harness-evidence:')) { continue }
                    $at = $line.IndexOf($Query, [StringComparison]::OrdinalIgnoreCase)
                    if ($at -lt 0) { continue }
                    $seen++
                    if ($seen -le $Skip) { continue }
                    # 多看到一行才给出续查位置。最后一页恰好填满也无需空跑一次。
                    if ($hits.Count -eq $Limit) {
                        $hits[-1].NextSkip = $seen - 1
                        return $hits
                    }
                    $hits.Add([pscustomobject]@{
                        Kind = $scope
                        Id = $note.BaseName
                        Line = $number
                        Excerpt = Get-HarnessExcerpt $line $at $Query.Length
                        NextSkip = $null
                    })
                }
                if ($Id) { return $hits }
                continue
            }
            if ($Id) {
                $buffer = [char[]]::new($remaining)
                $count = $reader.ReadBlock($buffer, 0, $remaining)
                if ($ForEdit) {
                    if ($reader.Peek() -ge 0) { throw '预览已截断，保留原件，先分段核对完整记录。' }
                    # 从同一打开的文件取原始字节，避免换行或 BOM 改变校验值。
                    $reader.BaseStream.Position = 0
                    return [pscustomobject]@{
                        Text = [string]::new($buffer, 0, $count)
                        Hash = (Get-FileHash -InputStream $reader.BaseStream -Algorithm SHA256).Hash
                    }
                }
                if ($count -gt 0 -and [char]::IsHighSurrogate($buffer[$count - 1])) { $count-- }
                $preview = [string]::new($buffer, 0, $count)
                if ($scope -eq 'tasks' -and ($CheckEvidence -or $preview.Contains('<!-- harness-evidence:'))) {
                    if ($reader.Peek() -ge 0) { throw '证据记录已截断，请先核对完整原文。' }
                    . (Join-Path $PSScriptRoot 'lib/evidence.ps1')
                    $snapshot = Read-HarnessEvidence $preview
                    $report = @(Compare-HarnessEvidence $project $snapshot)
                    if ($CheckEvidence) { return $report }
                    if ($snapshot) {
                        $preview = $preview.Replace($snapshot.Line,'')
                        $affected = @($report | Where-Object { $_.Status -ne 'unchanged' })
                        if (!$affected.Count) { $preview += "已记录的输入未变。`n" }
                        foreach ($row in $affected) {
                            $preview += "需重验 $($row.Check) [$($row.Status)] $($row.Path)`n"
                        }
                    }
                }
                $preview
                if ($reader.Peek() -ge 0) { "… 已截断，完整记录见 $($note.FullName)" }
                return
            }
            $title = Get-HarnessTitle $reader
            if ($Titles) {
                $hits.Add([pscustomobject]@{
                    Kind = $scope
                    Id = $note.BaseName
                    Title = $title
                    NextSkip = $null
                })
                continue
            }
            $line = "$scope`t$($note.BaseName)`t$title"
            $remaining -= $line.Length + 1
            if ($remaining -lt 0) {
                $kindOption = if ($Kind) { " -Kind $Kind" } else { '' }
                "… 列表已截断，请在同一项目用 -Titles -Skip $seen$kindOption 继续查看。"
                return
            }
            $line
            $seen++
        } finally {
            $reader.Dispose()
        }
    }
}

if ($Id) { throw "找不到记录 .harness/$Kind/$Id.md" }
if ($search -or $Titles) { $hits }
