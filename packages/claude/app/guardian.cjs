'use strict';
const { app } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const data = path.join(root, 'data');
fs.mkdirSync(data, { recursive: true });
app.setPath('userData', path.join(data, 'guardian-runtime'));
app.setPath('crashDumps', path.join(data, 'guardian-crashes'));
app.setName('ClaudeOceanGuardian');
app.setAppUserModelId('ClaudeAsciiOcean.Guardian');
app.disableHardwareAcceleration();

let child = null, startedAt = 0, timer = null, quitting = false;

function log(event, detail) {
  const file = path.join(data, 'guardian.log');
  if (fs.existsSync(file) && fs.statSync(file).size > 1024 * 1024) fs.writeFileSync(file, '');
  fs.appendFileSync(file, JSON.stringify({ time: new Date().toISOString(), event, detail }) + '\n');
}

function alive(pid) { try { process.kill(pid, 0); return true; } catch { return false; } }

function tick() {
  if (quitting) return;
  try {
    if (!child || !alive(child.pid)) {
      child = spawn(process.execPath, [root, '--supervised'], { cwd: root, detached: true, windowsHide: true, stdio: 'ignore' });
      startedAt = Date.now();
      const current = child;
      current.once('error', (error) => { log('worker-launch-error', String(error)); if (child === current) child = null; });
      current.once('exit', (code, signal) => { log('worker-exited', { pid: current.pid, code, signal }); if (child === current) child = null; });
      log('worker-started', { pid: current.pid });
    }
    const statusFile = path.join(data, 'status.json');
    if (Date.now() - startedAt > 30000 && (!fs.existsSync(statusFile) || Date.now() - fs.statSync(statusFile).mtimeMs > 20000)) {
      log('worker-stale-restart', { pid: child.pid });
      child.kill(); child = null; return;
    }
    fs.writeFileSync(
      path.join(data, 'guardian-status.json'),
      JSON.stringify({
        pid: process.pid, parentPid: process.ppid,
        workerPid: child?.pid, workerAlive: !!child && alive(child.pid),
        console: false, updatedAt: new Date().toISOString(),
      }, null, 2),
    );
  } catch (error) { log('guardian-loop-error', String(error.stack || error)); }
}

if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(() => {
  log('guardian-started', { pid: process.pid, parent: process.ppid, console: false });
  timer = setInterval(tick, 2000);
  tick();
});
app.on('window-all-closed', () => {});
app.on('before-quit', () => { quitting = true; clearInterval(timer); log('guardian-stopped'); });
