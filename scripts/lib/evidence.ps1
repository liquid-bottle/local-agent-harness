. (Join-Path $PSScriptRoot 'project-files.ps1')

# 同一份任务记录内保存快照，正文更新、版本校验与归档始终作用于同一文件。
function Assert-HarnessEvidenceItem($Check, $Path) {
    if ($Check -isnot [string] -or !$Check.Trim() -or $Check.Length -gt 80 -or
        $Check -match '[\p{Cc}\p{Zl}\p{Zp}]|[\\/]' -or $Path -isnot [string] -or
        !$Path.Trim() -or $Path.Length -gt 320 -or $Path -match '\.(?:key|pem|pfx|p12|local\.json)$') {
        throw '请填写简短的检查名称和非敏感的项目文件相对路径。'
    }
}

function New-HarnessEvidenceLine([string] $Root, [Collections.IDictionary] $Evidence) {
    if (!$Evidence.Count) { throw '证据清单不能为空。需要清空时显式使用 -ClearEvidence。' }
    $items = [Collections.Generic.List[object]]::new()
    foreach ($check in $Evidence.Keys) {
        $paths = @($Evidence[$check])
        if (!$paths.Count) { throw '每项检查至少要有一个输入文件。' }
        $seen = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
        foreach ($path in $paths) {
            Assert-HarnessEvidenceItem $check $path
            $file = Get-HarnessLocalFile -Root $Root -Path $path
            $name = [IO.Path]::GetRelativePath($Root,$file.FullName).Replace('\','/')
            if (!$seen.Add($name)) { continue }
            if ($items.Count -ge 24) { throw '单条任务最多记录 24 个文件引用，请只选关键输入。' }
            $hash = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256 -ErrorAction Stop).Hash
            $items.Add([ordered]@{check=$check; path=$name; sha256=$hash})
        }
    }
    $json = ConvertTo-Json -InputObject $items.ToArray() -Compress -EscapeHandling EscapeHtml
    "<!-- harness-evidence:1 $json -->"
}

function Read-HarnessEvidence([string] $Text) {
    $lines = @($Text -split '\r?\n' | Where-Object { $_ -match '^<!-- harness-evidence:' })
    if (!$lines.Count) { return }
    try {
        if ($lines.Count -ne 1 -or $lines[0] -cnotmatch '^<!-- harness-evidence:1 (\[.+\]) -->$') { throw }
        $items = ConvertFrom-Json -InputObject $Matches[1] -AsHashtable -NoEnumerate -ErrorAction Stop
        if ($items -isnot [array] -or !$items.Count -or $items.Count -gt 24) { throw }
        foreach ($item in $items) {
            if ($item -isnot [Collections.IDictionary] -or $item.Count -ne 3 -or
                $item.sha256 -isnot [string] -or $item.sha256 -notmatch '\A[0-9a-f]{64}\z') { throw }
            Assert-HarnessEvidenceItem $item.check $item.path
        }
    } catch { throw '交接证据格式异常，不能沿用原结论。请核对记录原文。' }
    [pscustomobject]@{Line=$lines[0]; Items=$items}
}

function Compare-HarnessEvidence([string] $Root, $Snapshot) {
    if (!$Snapshot) {
        return [pscustomobject]@{Check=$null;Path=$null;Status='untracked'}
    }
    foreach ($item in $Snapshot.Items) {
        $status = 'unavailable'
        $path = $null
        try {
            $file = Get-HarnessLocalFile -Root $Root -Path $item.path -AllowMissing
            $path = $item.path
            if (!$file) { $status = 'missing' }
            elseif ((Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256 -ErrorAction Stop).Hash -ne $item.sha256) {
                $status = 'changed'
            } else { $status = 'unchanged' }
        } catch {
            # 权限变化、路径异常或新增链接一律要求重验，避免在错误信息中带出本机路径。
            $status = 'unavailable'
        }
        [pscustomobject]@{Check=$item.check; Path=$path; Status=$status}
    }
}
