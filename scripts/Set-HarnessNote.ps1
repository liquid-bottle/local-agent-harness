#Requires -Version 7.0
[CmdletBinding(PositionalBinding = $false, DefaultParameterSetName = 'Write')]
param(
    [ValidateNotNullOrEmpty()][string] $ProjectRoot = $PWD.ProviderPath,
    [Parameter(Mandatory)][ValidatePattern('\A[a-z0-9-]+\z', Options = 'None')][string] $Id,
    [Parameter(Mandatory, ParameterSetName = 'Write')]
    [ValidateSet('tasks', 'memory', IgnoreCase = $false)][string] $Kind,
    [Parameter(Mandatory, ParameterSetName = 'Write')][string] $Title,
    [Parameter(Mandatory, ParameterSetName = 'Write')][string] $Body,
    [Parameter(ParameterSetName = 'Write')][switch] $Update,
    [Parameter(ParameterSetName = 'Write')][System.Collections.IDictionary] $Evidence,
    [Parameter(ParameterSetName = 'Write')][switch] $ClearEvidence,
    [Parameter(Mandatory, ParameterSetName = 'Archive')][switch] $Archive,
    [Parameter(Mandatory, ParameterSetName = 'Retire')][switch] $Retire,
    [ValidatePattern('\A[0-9a-fA-F]{64}\z')][string] $IfHash
)

$ErrorActionPreference = 'Stop'
$root = & (Join-Path $PSScriptRoot 'Resolve-HarnessRoot.ps1') -ProjectRoot $ProjectRoot
$homeDir = Join-Path $root '.harness'
$utf8 = [Text.UTF8Encoding]::new($false, $true)

$credentialPattern = '(?i)(?:api[_-]?key|token|password|secret|口令|密码|密钥)["'']?\s*[:=：]\s*\S|bearer\s+\S+|(?<![a-z0-9_-])(?:sk-|gh[pousr]_|github_pat_|AKIA)[\w-]{8,}|-----BEGIN [^\n]*PRIVATE KEY-----'

function Test-HarnessNotePath([string] $Path, [switch] $Directory) {
    try { $item = Get-Item -LiteralPath $Path -Force -ErrorAction Stop }
    catch [Management.Automation.ItemNotFoundException] { return $false }
    if ($item.LinkType -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw '记录路径不能经过链接。'
    }
    if ($item.PSIsContainer -ne $Directory.IsPresent) { throw '记录路径的文件类型不符。' }
    return $true
}

function Assert-HarnessRevision {
    if ($IfHash -and (Get-FileHash -LiteralPath $note -Algorithm SHA256).Hash -ne $IfHash) {
        throw '记录已有变化，先重新读取，再合并需要的修改。'
    }
}

function Add-HarnessIgnoreRules {
    $path = Join-Path $homeDir '.gitignore'
    $previous = ''
    if (Test-HarnessNotePath $path) {
        $previous = $utf8.GetString([IO.File]::ReadAllBytes($path)).TrimStart([char]0xfeff)
        if ($previous.Contains([char]0)) { throw '请先将本地忽略文件保存为 UTF-8。' }
    }
    # 保留原始字节。在最后一个反向匹配之后补齐仍缺的条目。
    $tail = [regex]::Split($previous, '(?m)^![^\n]*\n?')[-1] -split '\r?\n'
    $required = 'memory/', 'tasks/', 'closed/', 'learning/', 'versions/', 'models.local.json', 'outbound.local.json', 'jobs/'
    $missing = @($required | Where-Object { $_ -cnotin $tail })
    if (!$missing.Count) { return }
    $newline = [Environment]::NewLine
    $prefix = if ($previous -and !$previous.EndsWith("`n")) { $newline } else { '' }
    [IO.File]::AppendAllText($path, $prefix + ($missing -join $newline) + $newline, $utf8)
}

if ($Id -match '^(con|prn|aux|nul|com[0-9]|lpt[0-9])$') { throw '不可用的记录编号。' }
if ($PSCmdlet.ParameterSetName -eq 'Archive') {
    if (!$Archive) { throw '请指定要写入的内容或明确使用 -Archive。' }
    $Kind = 'tasks'
} elseif ($PSCmdlet.ParameterSetName -eq 'Retire') {
    if (!$Retire -or !$IfHash) { throw '停用记忆前请用 -ForEdit 核对全文，并提供 -IfHash。' }
    $Kind = 'memory'
} else {
    if ($IfHash -and !$Update) { throw '新建记录无需 -IfHash，请核对是否需要 -Update。' }
    $Title = $Title.Trim()
    if (!$Title -or $Title.Length -gt 118 -or $Title -match '[\p{Cc}\p{Zl}\p{Zp}]') {
        throw '标题应为单行文字，含标题标记最多 120 个 UTF-16 单元。'
    }
    if (!$Body.Trim() -or $Body.Contains([char]0)) { throw '正文必须是非空文本。' }
    if ($Body -match '(?im)^<!-- harness-evidence:') { throw '请用 -Evidence 管理证据，不要把快照粘入正文。' }
    $withEvidence = $PSBoundParameters.ContainsKey('Evidence')
    if (($withEvidence -or $ClearEvidence) -and ($Kind -ne 'tasks' -or ($Update -and !$IfHash))) {
        throw '证据仅用于任务，更新前须用 -ForEdit 核对版本并提供 -IfHash。'
    }
    if ($ClearEvidence -and ($withEvidence -or !$Update)) { throw '清除证据只用于更新，不能同时提供 -Evidence。' }
    $content = "# $Title`n`n" + $Body.TrimEnd([char[]]"`r`n") + "`n"
    if ("$Id`n$content" -match $credentialPattern) {
        throw '记录可能包含凭据，请先脱敏。'
    }
}

$null = Test-HarnessNotePath $homeDir -Directory
$folder = Join-Path $homeDir $Kind
$null = Test-HarnessNotePath $folder -Directory
$note = Join-Path $folder "$Id.md"
$exists = Test-HarnessNotePath $note
if ($Archive -or $Retire -or $Update) {
    if (!$exists) { throw "找不到记录 .harness/$Kind/$Id.md" }
    Assert-HarnessRevision
} elseif ($exists) { throw '记录已存在，修改前请先核对内容，再使用 -Update。' }

if ($Archive -or $Retire) {
    $folder = Join-Path $homeDir 'closed'
    $null = Test-HarnessNotePath $folder -Directory
    if ($Retire) {
        $folder = Join-Path $folder 'memory'
        $null = Test-HarnessNotePath $folder -Directory
    }
    $destination = Join-Path $folder "$Id.md"
    if (Test-HarnessNotePath $destination) {
        if (!$Retire) { throw '归档已存在，保留原任务和归档。' }
        $destination = Join-Path $folder "$Id-$([guid]::NewGuid().ToString('N')).md"
    }
}

if ($Kind -eq 'tasks' -and !$Archive -and ($Update -or $withEvidence)) {
    . (Join-Path $PSScriptRoot 'lib/evidence.ps1')
    $line = $null
    if ($withEvidence) {
        $line = New-HarnessEvidenceLine $root $Evidence
    } elseif (!$ClearEvidence) {
        # 已有记录可能由外部编辑，不能无界读入再自动覆盖。
        if ((Get-Item -LiteralPath $note -Force).Length -gt 1MB) { throw '记录过大，请先核对原件。' }
        $line = (Read-HarnessEvidence ([IO.File]::ReadAllText($note,$utf8))).Line
    }
    if ($line) {
        if ($Update -and !$IfHash) { throw '更新带证据的交接须提供 -IfHash。' }
        if ($line -match $credentialPattern) {
            throw '证据名称或路径可能包含凭据，请先脱敏。'
        }
        $content = $content.Insert($Title.Length + 3,"$line`n")
        if ($content.Length -gt 8000) { throw '加入证据后记录超过 8000 字符，请精简正文或输入清单。' }
    }
}

$null = [IO.Directory]::CreateDirectory($homeDir)
Add-HarnessIgnoreRules
$null = [IO.Directory]::CreateDirectory($folder)
if ($Archive -or $Retire) {
    Assert-HarnessRevision
    [IO.File]::Move($note, $destination)
    return $destination
}

# 同目录完整写入后再替换，写入或编码失败时保留原文。
$temp = Join-Path $folder ([guid]::NewGuid().ToString('N') + '.tmp')
$stream = [IO.File]::Open($temp, 'CreateNew', 'Write', 'None')
try {
    try {
        $bytes = $utf8.GetBytes($content)
        $stream.Write($bytes, 0, $bytes.Length)
    } finally { $stream.Dispose() }
    Assert-HarnessRevision
    [IO.File]::Move($temp, $note, $Update.IsPresent)
} finally { [IO.File]::Delete($temp) }
$note
