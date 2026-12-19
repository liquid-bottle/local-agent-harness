#Requires -Version 7.0
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$source = Join-Path (Split-Path -Parent $PSScriptRoot) 'scripts/Find-HarnessKnowledge.ps1'
$temp = (Get-Item -LiteralPath ([IO.Path]::GetTempPath())).FullName
$work = Join-Path $temp ('harness-knowledge-' + [guid]::NewGuid().ToString('N'))
$lookup = Join-Path $work 'scripts/Find-HarnessKnowledge.ps1'

function Assert-KnowledgeError([hashtable] $Options, [string] $ErrorPrefix) {
    try { $null = & $lookup @Options }
    catch {
        if ($_.FullyQualifiedErrorId.StartsWith($ErrorPrefix)) { return }
        throw
    }
    throw "应当拒绝该输入，预期错误为 $ErrorPrefix"
}

$null = New-Item -ItemType Directory -Path $work
Push-Location -LiteralPath $work
try {
    foreach ($name in 'scripts', '.harness/memory', 'knowledge/architecture', 'knowledge/decision', 'knowledge/lesson/.harness') {
        $null = New-Item -ItemType Directory -Path (Join-Path $work $name) -Force
    }
    Copy-Item -LiteralPath $source -Destination $lookup
    Copy-Item -LiteralPath (Join-Path (Split-Path -Parent $source) 'Resolve-HarnessRoot.ps1') -Destination (Split-Path -Parent $lookup)
    $sample = @{
        'knowledge/architecture/入口.md' = "# 中文入口`r`n`r`n正文 [1].*"
        'knowledge/lesson/scope.md' = "# 范围`n正文 Skill`nSKILL"
        'knowledge/README.md' = '# 排除说明'
        'knowledge/lesson/.harness/hidden.md' = '# 排除子目录'
        'knowledge/lesson/.private.md' = '# 排除点文件'
        'knowledge/lesson/extra.txt' = '# 排除文本'
        '.harness/memory/mock.md' = '# 排除私有目录'
    }
    foreach ($item in $sample.GetEnumerator()) {
        [IO.File]::WriteAllText((Join-Path $work $item.Key), $item.Value)
    }
    $list = @(& $lookup)
    if ($list.Count -ne 2 -or ($list.Title -join ',') -cne '中文入口,范围' -or
        $list[0].Path -cne 'knowledge/architecture/入口.md' -or $list[0].PSObject.Properties['Match']) {
        throw '标题列表范围、顺序、路径或字段有误。'
    }
    if (@(& $lookup -Query '排除').Count -or @(& $lookup -Kind decision).Count) { throw '超出检索范围。' }
    $hit = @(& $lookup -Query '正文' -Kind architecture)
    if ($hit.Count -ne 1 -or $hit[0].Path -cne $list[0].Path -or $hit[0].LineNumber -ne 3 -or
        $hit[0].Title -cne '中文入口' -or $hit[0].Kind -cne 'architecture' -or $hit[0].Match -cne '正文 [1].*') {
        throw '分类、中文查询或命中位置有误。'
    }
    if ((& $lookup -Query '[1].*').LineNumber -ne 3 -or (& $lookup -Query '入口').LineNumber -ne 1 -or
        (@(& $lookup -Query 'skill').LineNumber -join ',') -cne '2,3') {
        throw '字面查询、标题搜索或大小写处理有误。'
    }
    $other = Join-Path $work '另一个 项目'
    $null = New-Item -ItemType Directory -Path $other
    Push-Location -LiteralPath $other
    try {
        if (@(& $lookup).Count) { throw '空项目读到了其他知识库。' }
        $entry = Join-Path $other 'knowledge/architecture/入口.md'
        $null = [IO.Directory]::CreateDirectory((Split-Path -Parent $entry))
        [IO.File]::WriteAllText($entry, '# 另一个入口')
        if ((& $lookup -Query '入口').Title -cne '另一个入口' -or
            (& $lookup -Query '入口' -ProjectRoot $work).Title -cne '中文入口') {
            throw '同名知识条目未按项目隔离。'
        }
    } finally {
        Pop-Location
    }
    Assert-KnowledgeError @{ ProjectRoot = '' } 'ParameterArgumentValidationError'
    Assert-KnowledgeError @{ ProjectRoot = '.' } '项目根目录必须是绝对路径'
    Assert-KnowledgeError @{ Kind = '../.harness' } 'ParameterArgumentValidationError'
    $bad = Join-Path $work 'knowledge/decision/bad.md'
    [IO.File]::WriteAllText($bad, '没有一级标题')
    Assert-KnowledgeError @{} 'knowledge/decision/bad.md 首行缺少一级标题'
    Remove-Item -LiteralPath $bad

    # 在禁止创建联接的沙箱里，只给返回的目录对象加上重解析点标志。
    & {
        function Get-Item([string] $LiteralPath, [switch] $Force) {
            $item = Microsoft.PowerShell.Management\Get-Item @PSBoundParameters
            if ($LiteralPath -eq $link) {
                $flags = $item.Attributes -bor [IO.FileAttributes]::ReparsePoint
                Add-Member -InputObject $item -NotePropertyName Attributes -NotePropertyValue $flags -Force
            }
            $item
        }
        foreach ($name in 'knowledge', 'knowledge/decision') {
            $link = Join-Path $work $name
            Assert-KnowledgeError @{ Query = '排除' } '知识库不能经过符号链接或目录联接'
        }
        foreach ($link in $work, $other) {
            Assert-KnowledgeError @{ProjectRoot = $other} '项目根目录不能经过符号链接或目录联接'
        }
    }
} finally {
    Pop-Location
    $resolved = (Resolve-Path -LiteralPath $work).ProviderPath
    if ($resolved -ne $work -or (Split-Path -Parent $resolved) -ne $temp.TrimEnd([IO.Path]::DirectorySeparatorChar)) {
        throw '临时目录路径异常，已停止清理。'
    }
    Remove-Item -LiteralPath $resolved -Recurse -Force
}
'知识库检索测试通过，已核对标题、分类、中文查询、命中位置和目录边界。'
