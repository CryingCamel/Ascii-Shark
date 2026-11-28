#Requires -Version 5.1
<#
.SYNOPSIS
    停止 Codex ASCII Shark 并移除当前用户的自动启动计划任务。
#>
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Write-Host '=== Codex ASCII Shark 卸载程序 ===' -ForegroundColor Cyan
& (Join-Path $root 'scripts\control.ps1') -Action Remove
Write-Host '[✓] 已停止后台进程并移除计划任务 CodexAsciiOcean。如需彻底清理，可手动删除本目录。' -ForegroundColor Green
