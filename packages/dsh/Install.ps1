<#
.SYNOPSIS
    ASCII Shark（dsh-ascii-shark）DeepSeek Harness 插件安装自检脚本。
#>
[CmdletBinding()]
param(
    [string]$Profile = 'desktop',
    [switch]$Verify,
    [switch]$OpenFolder
)

Set-StrictMode -Version 2
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false) } catch {}

$root = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
Write-Host 'ASCII Shark — DeepSeek Harness 安装自检' -ForegroundColor White

$required = @(
    'package.json', 'index.js', 'client.js', 'cordis.patch.yml', 'icon.svg',
    'LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES.md', 'ATTRIBUTION.md', 'MODIFICATIONS.md',
    'locale\zh.json', 'locale\en.json', 'src\client.tsx', 'tools\build.mjs'
)
$missing = @($required | Where-Object { -not (Test-Path -LiteralPath (Join-Path $root $_)) })
if ($missing.Count -gt 0) {
    Write-Error ('插件目录缺少必需文件：' + ($missing -join '、'))
    exit 1
}
Write-Host ("  [OK] 必需文件齐全（{0} 项）" -f $required.Count) -ForegroundColor Green

$manifest = Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if (-not $manifest.name -or -not $manifest.dsh -or -not $manifest.dsh.client) {
    Write-Error 'package.json 缺少有效的 name 或 dsh.client 声明。'
    exit 1
}
Write-Host ("  [OK] 清单：{0}@{1}" -f $manifest.name, $manifest.version) -ForegroundColor Green

if (Get-Command node -ErrorAction SilentlyContinue) {
    & node --check (Join-Path $root 'client.js')
    if ($LASTEXITCODE -ne 0) { Write-Error 'client.js 语法校验失败'; exit 1 }
    Write-Host '  [OK] client.js 语法校验通过' -ForegroundColor Green
}

$dshHome = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $HOME '.dsh' }
$profileDir = Join-Path (Join-Path $dshHome 'profiles') $Profile
$moduleDir = Join-Path $profileDir 'node_modules'
foreach ($seg in $manifest.name.Split('/')) {
    if ($seg) { $moduleDir = Join-Path $moduleDir $seg }
}
$linkOk = Test-Path -LiteralPath $moduleDir

$depOk = $false
$bundleOk = $false
$profileManifest = Join-Path $profileDir 'package.json'
if (Test-Path -LiteralPath $profileManifest) {
    $pj = Get-Content -LiteralPath $profileManifest -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($pj.PSObject.Properties.Name -contains 'dependencies' -and $pj.dependencies) {
        $depOk = $pj.dependencies.PSObject.Properties.Name -contains $manifest.name
    }
    if ($pj.PSObject.Properties.Name -contains 'dsh' -and $pj.dsh -and $pj.dsh.PSObject.Properties.Name -contains 'profile' -and $pj.dsh.profile) {
        $bundleOk = @($pj.dsh.profile.bundles) -contains $manifest.name
    }
}
$installed = $linkOk -and $depOk -and $bundleOk

if ($Verify) {
    if ($installed) { Write-Host '结果：已安装并启用。' -ForegroundColor Green; exit 0 }
    Write-Host '结果：未安装或未启用。' -ForegroundColor Yellow; exit 1
}

Write-Host ''
if ($installed) {
    Write-Host '  [OK] 当前 profile 已安装并启用 dsh-ascii-shark。刷新窗口（Ctrl+R）即可生效。' -ForegroundColor Green
} else {
    Write-Host '  安装方式：' -ForegroundColor Cyan
    Write-Host '    - 桌面端（插件市场）：打开 DeepSeek Harness → 设置 → 插件 / 插件市场，搜索 dsh-ascii-shark 安装并启用'
    Write-Host '    - 桌面端（本地目录）：设置 → 插件 → 从本地目录安装，选择：'
    Write-Host ("      {0}" -f $root)
    Write-Host '    - Web 版命令行：dsh plugin --profile web add dsh-ascii-shark'
}

if ($OpenFolder) { Start-Process -FilePath 'explorer.exe' -ArgumentList ('"' + $root + '"') | Out-Null }
exit 0
