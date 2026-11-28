#Requires -Version 5.1
<#
.SYNOPSIS
    安装并启动 Codex ASCII Shark（预览版）。
.DESCRIPTION
    安装锁定版本依赖、构建渲染脚本、运行语法校验并注册当前用户的 CodexAsciiOcean 登录任务。
#>
param(
    [switch]$SkipStart
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Write-Host '=== Codex ASCII Shark 安装程序（预览版） ===' -ForegroundColor Cyan

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Error '未检测到 Node.js，请先安装 Node.js 22.12 或更新版本。'
    exit 1
}
Write-Host ("[✓] Node.js: {0}" -f (& node -v).Trim()) -ForegroundColor Green

Push-Location -LiteralPath $root
try {
    Write-Host '[1/3] 安装依赖（npm ci）...' -ForegroundColor Cyan
    & npm ci
    if ($LASTEXITCODE -ne 0) { throw 'npm ci 失败' }

    Write-Host '[2/3] 构建海洋渲染脚本并执行校验...' -ForegroundColor Cyan
    & npm run build
    if ($LASTEXITCODE -ne 0) { throw '构建失败' }
    & npm run check
    if ($LASTEXITCODE -ne 0) { throw '语法检查失败' }

    if (-not $SkipStart) {
        Write-Host '[3/3] 注册并启动后台守护任务（CodexAsciiOcean）...' -ForegroundColor Cyan
        & (Join-Path $root 'scripts\control.ps1') -Action Install
    }
} finally {
    Pop-Location
}

Write-Host ''
Write-Host '安装完成！按 Ctrl+Alt+Shift+O 可暂停/继续。' -ForegroundColor Green
Write-Host '提示：Codex 版当前暂无图形化配置入口，如需微调透明度、速度或水波请编辑本目录下 data\settings.json 后重新启动鲨鱼。' -ForegroundColor Yellow
