param([ValidateSet('Install','Start','Stop','Remove','Status')][string]$Action='Start')
$ErrorActionPreference = 'Stop'
$oceanRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$oceanTask = 'ClaudeAsciiOcean'
$oceanMarker = 'Claude ASCII Ocean independent guardian'
$oceanShell = Join-Path $oceanRoot 'node_modules\electron\dist\electron.exe'
$oceanGuardian = Join-Path $oceanRoot 'app\guardian.cjs'
$oceanExisting = Get-ScheduledTask -TaskName $oceanTask -ErrorAction SilentlyContinue
if ($oceanExisting -and $oceanExisting.Description -ne $oceanMarker) { throw '同名任务不属于本工具，保留原任务。' }

if ($Action -eq 'Install') {
    $oceanUser = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    $oceanArgs = '"' + $oceanGuardian + '"'
    $oceanTaskAction = New-ScheduledTaskAction -Execute $oceanShell -Argument $oceanArgs -WorkingDirectory $oceanRoot
    $oceanTrigger = New-ScheduledTaskTrigger -AtLogOn -User $oceanUser
    $oceanPrincipal = New-ScheduledTaskPrincipal -UserId $oceanUser -LogonType Interactive -RunLevel Limited
    $oceanSettings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)
    Register-ScheduledTask -TaskName $oceanTask -Action $oceanTaskAction -Trigger $oceanTrigger -Principal $oceanPrincipal -Settings $oceanSettings -Description $oceanMarker -Force | Out-Null
    Start-ScheduledTask -TaskName $oceanTask
}

if ($Action -eq 'Start') {
    if ($oceanExisting) {
        Start-ScheduledTask -TaskName $oceanTask
    } else {
        if (-not (Test-Path $oceanShell)) { throw "未找到 Electron 可执行文件：$oceanShell，请先运行 Install.ps1。" }
        Start-Process -FilePath $oceanShell -ArgumentList @("`"$oceanGuardian`"") -WorkingDirectory $oceanRoot -WindowStyle Hidden
    }
}

if ($Action -in @('Stop','Remove')) {
    if ($oceanExisting) { Stop-ScheduledTask -TaskName $oceanTask -ErrorAction SilentlyContinue }
    Get-CimInstance Win32_Process -Filter "Name='electron.exe'" | Where-Object { $_.ExecutablePath -eq $oceanShell } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    if ($Action -eq 'Remove' -and $oceanExisting) { Unregister-ScheduledTask -TaskName $oceanTask -Confirm:$false }
}

if ($Action -eq 'Status') {
    if ($oceanExisting) {
        Get-ScheduledTask -TaskName $oceanTask | Select-Object TaskName,State,Description
        Get-ScheduledTaskInfo -TaskName $oceanTask | Select-Object LastRunTime,LastTaskResult
    } else {
        Write-Output 'ScheduledTask: 未注册（按需手动启动模式）'
    }
    Get-Content -LiteralPath (Join-Path $oceanRoot 'data\status.json') -ErrorAction SilentlyContinue
}
