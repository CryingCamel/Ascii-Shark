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

const MANUAL_QUIT_CODE = 42;
const STALE_GRACE_MS = 35000;
const STALE_TIMEOUT_MS = 30000;
const STATUS_WRITE_INTERVAL_MS = 30000;

let native = null;
let child = null, startedAt = 0, timer = null, quitting = false;
let lastGuardianKey = '', lastGuardianWrite = 0;

function log(event, detail) {
  try {
    const file = path.join(data, 'guardian.log');
    if (fs.existsSync(file) && fs.statSync(file).size > 1024 * 1024) fs.writeFileSync(file, '');
    fs.appendFileSync(file, JSON.stringify({ time: new Date().toISOString(), event, detail }) + '\n');
  } catch {}
}

function alive(pid) { try { process.kill(pid, 0); return true; } catch { return false; } }

function writeGuardianStatus(claudePresent, force = false) {
  const payload = {
    pid: process.pid,
    parentPid: process.ppid,
    claudePresent,
    workerPid: child?.pid || null,
    workerAlive: !!child && alive(child.pid),
    console: false,
    updatedAt: new Date().toISOString(),
  };
  const key = JSON.stringify({ ...payload, updatedAt: '' });
  const now = Date.now();
  if (!force && key === lastGuardianKey && now - lastGuardianWrite < STATUS_WRITE_INTERVAL_MS) return;
  lastGuardianKey = key;
  lastGuardianWrite = now;
  try {
    fs.writeFileSync(path.join(data, 'guardian-status.json'), JSON.stringify(payload, null, 2));
  } catch {}
}

function tick() {
  if (quitting || !native) return;
  try {
    const claudePresent = native.hasClaudeWindow();
    const workerRunning = !!child && alive(child.pid);

    if (!workerRunning) {
      child = null;
      if (claudePresent) {
        child = spawn(process.execPath, [root, '--supervised'], {
          cwd: root, detached: true, windowsHide: true, stdio: 'ignore',
        });
        startedAt = Date.now();
        const current = child;
        current.once('error', (error) => {
          log('worker-launch-error', String(error));
          if (child === current) child = null;
        });
        current.once('exit', (code, signal) => {
          log('worker-exited', { pid: current.pid, code, signal });
          if (child === current) child = null;
          if (code === MANUAL_QUIT_CODE && !quitting) {
            log('manual-quit-received');
            app.quit();
          }
        });
        log('worker-started', { pid: current.pid });
      }
      writeGuardianStatus(claudePresent);
      return;
    }

    const statusFile = path.join(data, 'status.json');
    if (Date.now() - startedAt > STALE_GRACE_MS &&
        (!fs.existsSync(statusFile) || Date.now() - fs.statSync(statusFile).mtimeMs > STALE_TIMEOUT_MS)) {
      log('worker-stale-restart', { pid: child.pid });
      try { child.kill(); } catch {}
      child = null;
      writeGuardianStatus(claudePresent, true);
      return;
    }

    writeGuardianStatus(claudePresent);
  } catch (error) {
    log('guardian-loop-error', String(error.stack || error));
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.whenReady().then(() => {
    native = require('./native.cjs');
    log('guardian-started', { pid: process.pid, parent: process.ppid, console: false });
    timer = setInterval(tick, 2000);
    tick();
  }).catch((error) => {
    log('guardian-fatal', String(error.stack || error));
    app.quit();
  });
}
app.on('window-all-closed', () => {});
app.on('before-quit', () => {
  quitting = true;
  clearInterval(timer);
  log('guardian-stopped');
});
