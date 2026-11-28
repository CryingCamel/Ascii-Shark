#Requires -Version 5.1
<#
.SYNOPSIS
    卸载 Antigravity ASCII Shark 插件并清理当前窗口残留。
#>
param(
    [switch]$RemoveConfig
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$PluginRoot = Join-Path $env:USERPROFILE '.gemini\config\plugins\ascii-shark'
$UserConfigFile = Join-Path $env:USERPROFILE '.gemini\config\ascii-shark.json'

Write-Host '=== Antigravity ASCII Shark 卸载程序 ===' -ForegroundColor Cyan

if (Test-Path $PluginRoot) {
    $daemonScript = Join-Path $PluginRoot 'sidecars\daemon\main.mjs'
    if ((Get-Command node -ErrorAction SilentlyContinue) -and (Test-Path $daemonScript)) {
        try { & node $daemonScript --remove | Out-Null } catch {}
    }

    $pidFile = Join-Path $PluginRoot '.daemon.pid'
    if (Test-Path $pidFile) {
        try {
            $rawPid = Get-Content $pidFile -Raw | ConvertFrom-Json
            if ($rawPid.pid -and (Get-Process -Id $rawPid.pid -ErrorAction SilentlyContinue)) {
                Stop-Process -Id $rawPid.pid -Force -ErrorAction SilentlyContinue
                Start-Sleep -Milliseconds 300
            }
        } catch {}
    }

    Remove-Item -Path $PluginRoot -Recurse -Force
    Write-Host "[✓] 已移除插件目录: $PluginRoot" -ForegroundColor Green
} else {
    Write-Host '[i] 未找到已安装的 ascii-shark 插件目录。' -ForegroundColor Yellow
}

if ($RemoveConfig -and (Test-Path $UserConfigFile)) {
    Remove-Item -Path $UserConfigFile -Force
    Write-Host "[✓] 已删除个人配置: $UserConfigFile" -ForegroundColor Green
} elseif (Test-Path $UserConfigFile) {
    Write-Host "[i] 个人配置文件已保留: $UserConfigFile（如需一并删除请加参数 -RemoveConfig）" -ForegroundColor Yellow
}

Write-Host '卸载完成。' -ForegroundColor Cyan
