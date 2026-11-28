<#
.SYNOPSIS
    ASCII Shark（dsh-ascii-shark）DeepSeek Harness 插件卸载检查脚本。
#>
[CmdletBinding()]
param(
    [string]$Profile = 'desktop',
    [switch]$Verify
)

Set-StrictMode -Version 2
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false) } catch {}

$root = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
$name = 'dsh-ascii-shark'
$manifestPath = Join-Path $root 'package.json'
if (Test-Path -LiteralPath $manifestPath) {
    $m = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($m.name) { $name = $m.name }
}

$dshHome = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $HOME '.dsh' }
$profileDir = Join-Path (Join-Path $dshHome 'profiles') $Profile
$moduleDir = Join-Path $profileDir 'node_modules'
foreach ($seg in $name.Split('/')) {
    if ($seg) { $moduleDir = Join-Path $moduleDir $seg }
}
$linkOk = Test-Path -LiteralPath $moduleDir
$depOk = $false
$bundleOk = $false
$profileManifest = Join-Path $profileDir 'package.json'
if (Test-Path -LiteralPath $profileManifest) {
    $pj = Get-Content -LiteralPath $profileManifest -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($pj.PSObject.Properties.Name -contains 'dependencies' -and $pj.dependencies) {
        $depOk = $pj.dependencies.PSObject.Properties.Name -contains $name
    }
    if ($pj.PSObject.Properties.Name -contains 'dsh' -and $pj.dsh -and $pj.dsh.PSObject.Properties.Name -contains 'profile' -and $pj.dsh.profile) {
        $bundleOk = @($pj.dsh.profile.bundles) -contains $name
    }
}
$installed = $linkOk -or $depOk -or $bundleOk

if ($Verify) {
    if ($installed) { Write-Host '结果：仍在安装。' -ForegroundColor Yellow; exit 1 }
    Write-Host '结果：已卸载。' -ForegroundColor Green; exit 0
}

Write-Host 'ASCII Shark — DeepSeek Harness 卸载步骤：' -ForegroundColor Cyan
Write-Host '  1. 打开 DeepSeek Harness → 设置 → 插件'
Write-Host '  2. 找到「ASCII海洋」(dsh-ascii-shark)，先停用再移除'
Write-Host '  3. 刷新窗口（Ctrl+R）'
Write-Host '  4. 如需清除已保存参数，可在开发者工具执行：localStorage.removeItem("dsh-ascii-shark.settings.v1")'
exit 0
