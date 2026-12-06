#Requires -Version 5.1
<#
.SYNOPSIS
    一键安装或更新 Antigravity ASCII Shark 插件。
.DESCRIPTION
    将插件部署到 %USERPROFILE%\.gemini\config\plugins\ascii-shark，
    校验 Node.js >= 22 与 Antigravity CDP 端口状态，并保留已有个人配置。
#>
param(
    [switch]$ResetConfig
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$SourceDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$PluginRoot = Join-Path $env:USERPROFILE '.gemini\config\plugins\ascii-shark'
$UserConfigFile = Join-Path $env:USERPROFILE '.gemini\config\ascii-shark.json'
$PrismConfigFile = Join-Path $env:USERPROFILE '.gemini\config\plugins\obsidian-prism\config.json'
$PortFile = Join-Path $env:APPDATA 'Antigravity\DevToolsActivePort'

Write-Host '=== Antigravity ASCII Shark 安装程序 ===' -ForegroundColor Cyan

# 1. 检查 Node.js >= 22
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
    Write-Error '未检测到 Node.js。请先安装 Node.js 22.12 或更新版本后重新运行本脚本。'
    exit 1
}
$nodeVerRaw = (& node -v).Trim()
if ($nodeVerRaw -match '^v(\d+)\.') {
    $major = [int]$Matches[1]
    if ($major -lt 22) {
        Write-Error "当前 Node.js 版本为 $nodeVerRaw，需要 Node.js 22 或更新版本（用于内置 WebSocket / fetch）。"
        exit 1
    }
}
Write-Host "[✓] Node.js 版本检查通过: $nodeVerRaw" -ForegroundColor Green

# 2. 若旧守护进程在运行，先平滑停止以便更新文件
$oldPidFile = Join-Path $PluginRoot '.daemon.pid'
if (Test-Path $oldPidFile) {
    try {
        $rawPid = Get-Content $oldPidFile -Raw | ConvertFrom-Json
        if ($rawPid.pid -and (Get-Process -Id $rawPid.pid -ErrorAction SilentlyContinue)) {
            Stop-Process -Id $rawPid.pid -Force -ErrorAction SilentlyContinue
            Start-Sleep -Milliseconds 350
        }
    } catch {}
}

# 3. 部署插件文件（保留完整源码以满足 GPL-3.0 要求，排除日志与安装脚本）
$CopyList = @(
    'plugin.json',
    'config.default.json',
    'package.json',
    'README.md',
    'LICENSE',
    'NOTICE',
    'THIRD_PARTY_NOTICES.md',
    'assets',
    'runtime',
    'sidecars',
    'src',
    'tools',
    'core'
)

New-Item -ItemType Directory -Force -Path $PluginRoot | Out-Null
foreach ($item in $CopyList) {
    $srcPath = Join-Path $SourceDir $item
    if (-not (Test-Path $srcPath)) { continue }
    $dstPath = Join-Path $PluginRoot $item
    if (Test-Path $srcPath -PathType Container) {
        if (Test-Path $dstPath) { Remove-Item $dstPath -Recurse -Force }
        Copy-Item -Path $srcPath -Destination $dstPath -Recurse -Force
    } else {
        Copy-Item -Path $srcPath -Destination $dstPath -Force
    }
}
$MonoCore = Resolve-Path -LiteralPath (Join-Path $SourceDir '..\core') -ErrorAction SilentlyContinue
$DstCore = Join-Path $PluginRoot 'core'
if ($MonoCore -and -not (Test-Path $DstCore)) {
    Copy-Item -Path $MonoCore.Path -Destination $DstCore -Recurse -Force
}
Write-Host "[✓] 插件已部署到: $PluginRoot" -ForegroundColor Green

# 4. 处理配置文件
$defaultCfg = Join-Path $PluginRoot 'config.default.json'
if ($ResetConfig -or -not (Test-Path $UserConfigFile)) {
    if (Test-Path $defaultCfg) {
        New-Item -ItemType Directory -Force -Path (Split-Path -Parent $UserConfigFile) | Out-Null
        Copy-Item -Path $defaultCfg -Destination $UserConfigFile -Force
        Write-Host "[✓] 已初始化默认海洋与鲨鱼配置: $UserConfigFile" -ForegroundColor Green
    }
} else {
    Write-Host "[i] 已保留你现有的个人配置: $UserConfigFile" -ForegroundColor Yellow
}

# 5. 检查 Obsidian Prism 点击水波共存提示
if (Test-Path $PrismConfigFile) {
    try {
        $prismCfg = Get-Content $PrismConfigFile -Raw | ConvertFrom-Json
        if ($prismCfg.homeRipple -eq $true) {
            Write-Host ''
            Write-Host '[!] 提示：检测到你的 Obsidian Prism 已开启点击水波。如需避免两层水波叠加，可在 ASCII 海洋设置中关闭点击水波（按 Ctrl+Alt+Shift+S 打开设置）。' -ForegroundColor Yellow
        }
    } catch {}
}

# 6. 检查 Antigravity CDP 端口状态
Write-Host ''
if (Test-Path $PortFile) {
    Write-Host '[✓] 检测到 Antigravity 调试端口已启用！' -ForegroundColor Green
    Write-Host '    如果 Antigravity 正在运行，等待几秒（或在「自定义 / 插件」中确认启用 ASCII Shark）即可看到海洋动画。'
} else {
    Write-Host '[!] 未检测到 Antigravity 调试端口文件 (DevToolsActivePort)。' -ForegroundColor Yellow
    Write-Host '    本插件通过 CDP 零侵入方式注入页面：'
    Write-Host '    - 若你已安装 Obsidian Prism，请重启一次 Antigravity 让其启用调试端口；'
    Write-Host '    - 若未安装 Obsidian Prism，请右键 Antigravity 快捷方式 -> 属性 -> 目标，在末尾追加：'
    Write-Host '      --remote-debugging-port=0' -ForegroundColor Cyan
    Write-Host '      保存后完全退出并重新打开 Antigravity 即可生效。'
}

Write-Host ''
Write-Host '安装完成！按 Ctrl+Alt+Shift+S 或在「设置 → 外观」打开 ASCII 海洋自定义面板；按 Ctrl+Alt+Shift+O 随时暂停/继续。' -ForegroundColor Cyan
