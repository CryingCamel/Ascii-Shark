param([ValidateSet('Install','Start','Stop','Remove','Status')][string]$Action='Start')
$ErrorActionPreference = 'Stop'
$oceanRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$oceanTask = 'CodexAsciiOcean'
$oceanMarker = 'Codex ASCII Ocean independent guardian'
$oceanExisting = Get-ScheduledTask -TaskName $oceanTask -ErrorAction SilentlyContinue
if ($oceanExisting -and $oceanExisting.Description -ne $oceanMarker) { throw '同名任务不属于本工具，保留原任务。' }
if ($Action -eq 'Install' -or ($Action -eq 'Start' -and -not $oceanExisting)) {
    $oceanShell = Join-Path $oceanRoot 'node_modules\electron\dist\electron.exe'
    $oceanUser = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    $oceanArgs = '"' + (Join-Path $oceanRoot 'app\guardian.cjs') + '"'
    $oceanTaskAction = New-ScheduledTaskAction -Execute $oceanShell -Argument $oceanArgs -WorkingDirectory $oceanRoot
    $oceanTrigger = New-ScheduledTaskTrigger -AtLogOn -User $oceanUser
    $oceanPrincipal = New-ScheduledTaskPrincipal -UserId $oceanUser -LogonType Interactive -RunLevel Limited
    $oceanSettings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)
    Register-ScheduledTask -TaskName $oceanTask -Action $oceanTaskAction -Trigger $oceanTrigger -Principal $oceanPrincipal -Settings $oceanSettings -Description $oceanMarker -Force | Out-Null
    $oceanRun = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
    $oceanRunProperties = Get-ItemProperty -LiteralPath $oceanRun -ErrorAction SilentlyContinue
    $oceanOldRun = if($oceanRunProperties -and $oceanRunProperties.PSObject.Properties[$oceanTask]) { [string]$oceanRunProperties.PSObject.Properties[$oceanTask].Value } else { $null }
    if ($oceanOldRun -and $oceanOldRun.Contains($oceanRoot)) { Remove-ItemProperty -LiteralPath $oceanRun -Name $oceanTask }
}
if ($Action -in @('Start','Install')) { Start-ScheduledTask -TaskName $oceanTask }
if ($Action -in @('Stop','Remove')) {
    if ($oceanExisting) { Stop-ScheduledTask -TaskName $oceanTask -ErrorAction SilentlyContinue }
    $oceanWorker = Join-Path $oceanRoot 'node_modules\electron\dist\electron.exe'
    Get-CimInstance Win32_Process -Filter "Name='electron.exe'" | Where-Object { $_.ExecutablePath -eq $oceanWorker } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    if ($Action -eq 'Remove' -and $oceanExisting) { Unregister-ScheduledTask -TaskName $oceanTask -Confirm:$false }
}
if ($Action -eq 'Status') {
    Get-ScheduledTask -TaskName $oceanTask | Select-Object TaskName,State,Description
    Get-ScheduledTaskInfo -TaskName $oceanTask | Select-Object LastRunTime,LastTaskResult
    Get-Content -LiteralPath (Join-Path $oceanRoot 'data\guardian-status.json') -ErrorAction SilentlyContinue
}
