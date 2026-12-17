#Requires -Version 5.1
<#
.SYNOPSIS
    停止 Claude Desktop ASCII Shark 并移除自动启动计划任务。
#>
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Write-Host '=== Claude Desktop ASCII Shark 卸载程序 ===' -ForegroundColor Cyan
& (Join-Path $root 'scripts\control.ps1') -Action Remove
Write-Host '[✓] 已停止后台进程并清理计划任务 ClaudeAsciiOcean。如需彻底清理，可删除本目录。' -ForegroundColor Green
