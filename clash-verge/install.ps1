#Requires -Version 7.2
$ErrorActionPreference = 'Stop'

$data = Join-Path $env:APPDATA 'io.github.clash-verge-rev.clash-verge-rev'
$pairs = [ordered]@{
    'profiles/Merge.yaml'        = 'profile-merge.yaml'
    'profiles/Script.js'        = 'profile-routing.js'
}
if (Test-Path -LiteralPath (Join-Path $data 'clash-config.local.json')) {
    throw '检测到旧版专属扩展部署。请先恢复其迁移备份，避免全局和专属脚本同时生效。'
}

$pending = [ordered]@{}
foreach ($relativePath in $pairs.Keys) {
    $destination = Join-Path $data $relativePath
    $source = Join-Path $PSScriptRoot $pairs[$relativePath]
    $item = Get-Item -LiteralPath $destination -ErrorAction SilentlyContinue
    if (-not (Test-Path -LiteralPath $source -PathType Leaf)) {
        throw "缺少仓库文件：$source"
    }
    if ($item.LinkType) {
        if ($item.LinkType -ne 'SymbolicLink' -or $item.LinkTarget -ne $source) {
            throw "不覆盖已有链接：$destination"
        }
    } elseif ($item -and $item.PSIsContainer) {
        throw "不覆盖已有目录：$destination"
    } else {
        $pending[$relativePath] = $source
    }
}

$privateRules = [ordered]@{}
foreach ($name in 'PrivateFakeIP.list', 'PrivateDirect.list') {
    $repoFile = Join-Path $PSScriptRoot $name
    $localFile = Join-Path $data "ruleset/$name"
    $repoItem = Get-Item -LiteralPath $repoFile -ErrorAction SilentlyContinue
    $localItem = Get-Item -LiteralPath $localFile -ErrorAction SilentlyContinue
    if ($repoItem.LinkType -eq 'SymbolicLink' -and $repoItem.LinkTarget -eq $localFile -and
        $localItem -and -not $localItem.LinkType -and -not $localItem.PSIsContainer) {
        continue
    }
    if (-not $repoItem -or $repoItem.PSIsContainer -or $repoItem.LinkType) {
        throw "请在仓库目录放置私有规则文件：$repoFile"
    }
    if ($localItem -and ($localItem.PSIsContainer -or
        ($localItem.LinkType -and ($localItem.LinkType -ne 'SymbolicLink' -or $localItem.LinkTarget -ne $repoFile)) -or
        (-not $localItem.LinkType -and (Get-FileHash -LiteralPath $localFile).Hash -ne (Get-FileHash -LiteralPath $repoFile).Hash))) {
        throw "不覆盖不同的本机规则：$localFile"
    }
    $privateRules[$repoFile] = $localFile
}

function Test-Relay {
    try {
        $health = Invoke-WebRequest 'http://127.0.0.1:8765/healthz' -NoProxy -TimeoutSec 2
        return $health.Content -eq 'clash-config-provider-relay'
    } catch {
        return $false
    }
}

$pythonw = Get-Command pythonw.exe -CommandType Application -ErrorAction SilentlyContinue |
    Select-Object -First 1 -ExpandProperty Source
if (-not $pythonw -or -not (Test-Path -LiteralPath $pythonw -PathType Leaf)) {
    throw '找不到 pythonw.exe，请使用安装了 Python 的路径。'
}
$relay = Join-Path $PSScriptRoot 'provider-relay.py'
$arguments = '"' + $relay + '"'
$startup = [Environment]::GetFolderPath('Startup')
$shortcutPath = Join-Path $startup 'Clash Config Provider Relay.lnk'
$shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($shortcutPath)
if ((Test-Path -LiteralPath $shortcutPath) -and $shortcut.Arguments -ne $arguments) {
    throw "不覆盖已有启动项：$shortcutPath"
}

if (-not (Test-Relay)) {
    Start-Process -FilePath $pythonw -ArgumentList $arguments -WorkingDirectory $PSScriptRoot
    $deadline = [DateTime]::UtcNow.AddSeconds(5)
    while (-not (Test-Relay)) {
        if ([DateTime]::UtcNow -ge $deadline) { throw '本机节点转发未启动；请检查端口 8765。' }
        Start-Sleep -Milliseconds 150
    }
}
if ($pending.Contains('profiles/Merge.yaml')) {
    try {
        $null = Invoke-WebRequest 'http://127.0.0.1:8765/providers/ClaudeVPS.yaml' -NoProxy -TimeoutSec 20
    } catch {
        throw '本机节点转发已启动，但无法读取上游。请检查 PowerToys 的 CLAUDE_VPS_URL 及网络。'
    }
}

foreach ($repoFile in $privateRules.Keys) {
    $localFile = $privateRules[$repoFile]
    $localDir = Split-Path -Parent $localFile
    New-Item -ItemType Directory -Path $localDir -Force | Out-Null
    $suffix = '.' + [guid]::NewGuid() + '.tmp'
    $stagedLink = $repoFile + $suffix
    $stagedFile = $localFile + $suffix
    try {
        New-Item -ItemType SymbolicLink -Path $stagedLink -Target $localFile | Out-Null
        [IO.File]::Copy($repoFile, $stagedFile)
        # Replace the old link itself; the service needs a real file under its data directory.
        [IO.File]::Move($stagedFile, $localFile, $true)
        [IO.File]::Move($stagedLink, $repoFile, $true)
    } finally {
        [IO.File]::Delete($stagedLink)
        [IO.File]::Delete($stagedFile)
    }
}

if ($pending.Count) {
    $backup = Join-Path $data ('clash-config-global-backup-' + [DateTime]::Now.ToString('yyyyMMdd-HHmmss-fff'))
    New-Item -ItemType Directory -Path $backup | Out-Null
    $backedUp = @()
    $linked = @()
    try {
        # Reserve all links before replacing existing files.
        foreach ($relativePath in $pending.Keys) {
            $name = Split-Path -Leaf $relativePath
            New-Item -ItemType SymbolicLink -Path (Join-Path $backup "$name.link") -Target $pending[$relativePath] | Out-Null
        }
        foreach ($relativePath in $pending.Keys) {
            $name = Split-Path -Leaf $relativePath
            $destination = Join-Path $data $relativePath
            New-Item -ItemType Directory -Path (Split-Path -Parent $destination) -Force | Out-Null
            if (Test-Path -LiteralPath $destination) {
                Move-Item -LiteralPath $destination -Destination (Join-Path $backup $name)
                $backedUp += $relativePath
            }
            Move-Item -LiteralPath (Join-Path $backup "$name.link") -Destination $destination
            $linked += $relativePath
        }
    } catch {
        foreach ($relativePath in $linked) {
            Remove-Item -LiteralPath (Join-Path $data $relativePath) -Force
        }
        foreach ($relativePath in $backedUp) {
            $name = Split-Path -Leaf $relativePath
            Move-Item -LiteralPath (Join-Path $backup $name) -Destination (Join-Path $data $relativePath)
        }
        throw
    }
    Write-Host "已替换的本机文件备份到：$backup"
}

$shortcut.TargetPath = $pythonw
$shortcut.Arguments = $arguments
$shortcut.WorkingDirectory = $PSScriptRoot
$shortcut.Save()
Write-Host '全局扩展、私有规则及登录启动项已配置。'
