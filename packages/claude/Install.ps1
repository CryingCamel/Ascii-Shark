#Requires -Version 5.1
<#
.SYNOPSIS
    安装并启动 Claude Desktop ASCII Shark（完整自定义版，默认套用方案 A：暖琥珀水墨）。
.PARAMETER SkipStart
    仅安装依赖、构建与测试，不注册也不启动后台守护任务。
.PARAMETER NoAutoStart
    直接启动后台守护，但不注册 Windows 登录自启任务。
.PARAMETER ChinaMirror
    使用国内镜像源（npmmirror）安装 npm 依赖与 Electron 二进制。
#>
param(
    [switch]$SkipStart,
    [switch]$NoAutoStart,
    [switch]$ChinaMirror
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Write-Host '=== Claude Desktop ASCII Shark 安装程序 ===' -ForegroundColor Cyan

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Error '未检测到 Node.js，请先安装 Node.js 22.12 或更新版本。'
    exit 1
}
Write-Host ("[✓] Node.js: {0}" -f (& node -v).Trim()) -ForegroundColor Green

Push-Location -LiteralPath $root
try {
    $npmArgs = @('install', '--no-audit', '--no-fund')
    if ($ChinaMirror) {
        if (-not $env:ELECTRON_MIRROR) { $env:ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/' }
        $npmArgs += '--registry=https://registry.npmmirror.com'
        Write-Host '[1/3] 使用国内镜像（npmmirror）安装依赖...' -ForegroundColor Cyan
    } else {
        Write-Host '[1/3] 安装依赖（npm install）...' -ForegroundColor Cyan
    }
    & npm @npmArgs
    if ($LASTEXITCODE -ne 0) { throw 'npm install 失败' }

    $electronExe = Join-Path $root 'node_modules\electron\dist\electron.exe'
    if (-not (Test-Path $electronExe)) {
        Write-Host '      检测到 Electron 尚未下载二进制，正在执行 postinstall 拉取...' -ForegroundColor Cyan
        & node (Join-Path $root 'node_modules\electron\install.js')
        if ($LASTEXITCODE -ne 0 -or -not (Test-Path $electronExe)) { throw 'Electron 二进制下载失败' }
    }

    Write-Host '[2/3] 构建渲染器与设置面板并执行校验...' -ForegroundColor Cyan
    & npm run build
    if ($LASTEXITCODE -ne 0) { throw '构建失败' }
    & npm run check
    if ($LASTEXITCODE -ne 0) { throw '语法检查失败' }
    & npm test
    if ($LASTEXITCODE -ne 0) { throw '单元测试失败' }

    if (-not $SkipStart) {
        if ($NoAutoStart) {
            Write-Host '[3/3] 启动后台守护（不注册开机自启）...' -ForegroundColor Cyan
            & (Join-Path $root 'scripts\control.ps1') -Action Start
        } else {
            Write-Host '[3/3] 注册并启动后台守护任务（ClaudeAsciiOcean）...' -ForegroundColor Cyan
            & (Join-Path $root 'scripts\control.ps1') -Action Install
        }
    }
} finally {
    Pop-Location
}

Write-Host ''
Write-Host '安装完成！默认已套用「方案 A · 暖琥珀水墨」配置。' -ForegroundColor Green
Write-Host '快捷键：Ctrl+Alt+Shift+S 打开图形设置面板 · Ctrl+Alt+Shift+O 暂停/继续 · 也可右键托盘鲨鱼图标操作。' -ForegroundColor Yellow