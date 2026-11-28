'use strict';
// Explicit live acceptance: quits Codex, then reopens ONLY its real pinned taskbar button.
const { app } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const koffi = require(path.join(root, 'node_modules', 'koffi'));
const data = path.join(root, 'data');
app.setPath('userData', path.join(data, 'acceptance-runtime'));
app.setName('CodexOceanAcceptance');
app.setAppUserModelId('CodexAsciiOcean.Acceptance');
app.disableHardwareAcceleration();
const resultFile = path.join(data, 'taskbar-acceptance.json');
const result = { startedAt: new Date().toISOString(), phase: 'scheduled', passed: false, activation: 'pinned-taskbar-button', error: null };
const user = koffi.load('user32.dll');
const sendInput = user.func('uint32_t __stdcall SendInput(uint32_t count, void *inputs, int32_t size)');
const setCursor = user.func('bool __stdcall SetPhysicalCursorPos(int32_t x, int32_t y)');
const foreground = user.func('void * __stdcall GetForegroundWindow()');
const foregroundPid = user.func('uint32_t __stdcall GetWindowThreadProcessId(void *hwnd, _Out_ uint32_t *pid)');
const activate = user.func('bool __stdcall SetForegroundWindow(void *hwnd)');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
function save(phase) { result.phase = phase; fs.writeFileSync(resultFile, JSON.stringify(result, null, 2)); }
function read(name) { try { return JSON.parse(fs.readFileSync(path.join(data, name), 'utf8')); } catch { return null; } }
function processAlive(pid) { try { process.kill(pid, 0); return true; } catch { return false; } }
function powershell(code) {
  const p = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', code], { windowsHide: true, encoding: 'utf8', timeout: 15000 });
  if (p.status !== 0) throw new Error('验收读取失败：' + (p.stderr || p.error || p.status));
  return p.stdout.trim() ? JSON.parse(p.stdout.trim()) : null;
}
function taskbarPin() {
  return powershell(`
    Add-Type -AssemblyName UIAutomationClient; Add-Type -AssemblyName UIAutomationTypes;
    $desktop=[System.Windows.Automation.AutomationElement]::RootElement;
    $bar=$desktop.FindFirst([System.Windows.Automation.TreeScope]::Children,[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ClassNameProperty,'Shell_TrayWnd'));
    $pin=$bar.FindFirst([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::AutomationIdProperty,'Appid: OpenAI.Codex_2p2nqsd0c76g0!App'));
    if(-not $pin){throw '找不到用户固定的任务栏入口'};
    $rect=$pin.Current.BoundingRectangle;
    @{name=$pin.Current.Name;id=$pin.Current.AutomationId;x=[int]($rect.Left+$rect.Width/2);y=[int]($rect.Top+$rect.Height/2)}|ConvertTo-Json -Compress
  `);
}
function clickPin(pin) {
  if (!setCursor(pin.x, pin.y)) throw new Error('无法定位任务栏按钮');
  const b = Buffer.alloc(80); b.writeUInt32LE(2, 20); b.writeUInt32LE(4, 60);
  if (sendInput(2, b, 40) !== 2) throw new Error('任务栏点击没有发出');
}
function quitKeys() {
  const b = Buffer.alloc(160);
  for (const [i, key, up] of [[0,0x11,0],[1,0x51,0],[2,0x51,2],[3,0x11,2]]) { b.writeUInt32LE(1,i*40); b.writeUInt16LE(key,i*40+8); b.writeUInt32LE(up,i*40+12); }
  if (sendInput(4, b, 40) !== 4) throw new Error('退出快捷键没有发出');
}
function confirmQuit(pid) {
  return powershell(`
    Add-Type -AssemblyName UIAutomationClient; Add-Type -AssemblyName UIAutomationTypes;
    $desktop=[System.Windows.Automation.AutomationElement]::RootElement;
    $windows=$desktop.FindAll([System.Windows.Automation.TreeScope]::Children,[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ProcessIdProperty,${pid}));
    $invoked=$false;
    foreach($window in $windows){
      if($window.Current.BoundingRectangle.Width -gt 1100 -or $window.Current.BoundingRectangle.Height -gt 1000){continue};
      $buttons=$window.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty,[System.Windows.Automation.ControlType]::Button));
      foreach($button in $buttons){if($button.Current.Name -match '^(退出|退出 ChatGPT|退出 Codex|确认退出|仍然退出|Quit|Exit)$'){
        try{([System.Windows.Automation.InvokePattern]$button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)).Invoke();$invoked=$true}catch{};break
      }}
    }; @{invoked=$invoked}|ConvertTo-Json -Compress
  `);
}
async function waitFor(check, seconds) { const end = Date.now() + seconds*1000; do { const value=check(); if(value) return value; await pause(500); } while(Date.now()<end); throw new Error('等待验收条件超时：'+result.phase); }
app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  save('scheduled'); await pause(8000);
  let oldPid = null;
  try {
    const before=read('status.json'), guard=read('guardian-status.json');
    if(!before?.attached || !before.binding?.aboveOwner || !guard?.workerAlive || guard.console !== false) throw new Error('修复后的动画或无控制台守护尚未就绪');
    result.pinBefore=taskbarPin(); result.oldCodexPid=oldPid=before.target.pid; result.guardianBefore=guard.pid;
    activate(BigInt(before.target.hwnd)); await pause(400);
    const pid=[0];foregroundPid(foreground(),pid);if(pid[0]!==oldPid)throw new Error('Codex 不在前台，停止退出操作');
    save('quitting-through-Ctrl-Q'); quitKeys();
    for(let i=0;i<15&&processAlive(oldPid);i++){await pause(700);try{confirmQuit(oldPid)}catch{} }
    await waitFor(()=>!processAlive(oldPid),10); result.codexFullyExited=true;
    save('checking-independent-guardian'); await pause(2500);
    const afterExit=read('guardian-status.json');
    if(afterExit?.pid!==guard.pid || !processAlive(guard.pid))throw new Error('从真实入口退出后守护进程未存活');
    result.guardianSurvived=true;
    await waitFor(()=>{const s=read('status.json');return s&&!s.attached&&Date.now()-Date.parse(s.updatedAt)<5000},15);
    result.hiddenWhileExited=true;
    save('clicking-original-pinned-taskbar-button'); result.pinAfter=taskbarPin(); clickPin(result.pinAfter);
    const after=await waitFor(()=>{const s=read('status.json');return s?.attached&&s.target.pid!==oldPid&&s.binding?.aboveOwner&&s.binding?.visible&&Date.now()-Date.parse(s.updatedAt)<5000?s:null},90);
    save('checking-visible-animation-after-taskbar-open'); await pause(6500);
    const final=read('status.json'), finalGuard=read('guardian-status.json');
    Object.assign(result,{newCodexPid:final.target.pid,guardianAfter:finalGuard.pid,workerPid:final.pid,aboveOwner:final.binding.aboveOwner,visible:final.binding.visible,sharks:final.metrics.sharks.length,fps:final.metrics.fps,tray:final.tray,taskbarWindow:final.binding.appWindow});
    result.passed=final.attached&&result.aboveOwner&&result.visible&&result.sharks===5&&result.fps>=30&&!result.tray&&!result.taskbarWindow&&result.guardianAfter===result.guardianBefore;
    if(!result.passed)throw new Error('任务栏重开后的显示验收失败');
    result.finishedAt=new Date().toISOString();save('complete');
  } catch(error) {
    result.error=String(error.stack||error);result.finishedAt=new Date().toISOString();save('failed');
    if(oldPid&&!processAlive(oldPid)){try{clickPin(taskbarPin())}catch(recovery){result.recoveryError=String(recovery);save('failed')}}
  } finally { app.exit(result.passed?0:1); }
});
