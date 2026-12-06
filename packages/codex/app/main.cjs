'use strict';
const { app, BrowserWindow, ipcMain, nativeTheme, screen, globalShortcut } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const data = path.join(root, 'data');
fs.mkdirSync(data, { recursive: true });
app.setPath('userData', path.join(data, 'runtime'));
app.setPath('sessionData', path.join(data, 'runtime'));
app.setPath('crashDumps', path.join(data, 'crashes'));
app.setName('Codex 鲨鱼');
app.setAppUserModelId('CodexAsciiOcean.Overlay');
const { readSettings, writeSettings, resolveTheme, normalize } = require('./settings.cjs');
const configFile = path.join(data, 'settings.json');
let config = readSettings(configFile);
let win = null, native, timer, tickMs = 100, ready = false, creating = false, quitting = false;
let stopWatching;
let lastBounds = '', lastVisible = false, lastTheme = '', target = null, preferred = null, metrics = {}, lastSaved = 0, lastStatusKey = '', lastState = '', binding = null, login = null;
const WM_INPUT = 0x00ff;
let inputEnabled = false, inputFailed = false, lastPressAt = -Infinity;
let ripplePresses = 0;
function log(event, detail) {
  const file = path.join(data, 'ocean.log');
  if (fs.existsSync(file) && fs.statSync(file).size > 1024 * 1024) fs.writeFileSync(file, '');
  fs.appendFileSync(file, JSON.stringify({ time: new Date().toISOString(), event, detail }) + '\n');
}
function command(argv) {
  if (argv.includes('--stop')) { app.quit(); return; }
  if (argv.includes('--remove-autostart')) {
    app.quit(); return;
  }
  const adjustsRipple = argv.some(arg => arg.startsWith('--ripple=') || arg.startsWith('--ripple-strength='));
  const paused = argv.includes('--pause') || (argv.includes('--toggle') ? !config.paused : adjustsRipple && config.paused);
  const values = { paused };
  for (const arg of argv) {
    if (arg.startsWith('--theme=')) values.theme = arg.slice(8);
    if (arg.startsWith('--strength=')) values.strength = Number(arg.slice(11));
    if (arg === '--ripple=on' || arg === '--ripple=off') values.ripple = arg.endsWith('on');
    if (arg.startsWith('--ripple-strength=')) values.rippleStrength = Number(arg.slice(18));
  }
  config = normalize({ ...config, ...values });
  writeSettings(configFile, config); lastState = ''; tick();
}
function sendState(active, theme, bounds) {
  if (!ready || !win || win.isDestroyed()) return;
  const point = active && config.pointer && target?.focused ? native.pointer() : null;
  const p = point ? screen.screenToDipPoint(point) : null;
  const pointer = { x: p ? p.x - bounds.x : 0, y: p ? p.y - bounds.y : 0, active: !!p && p.x >= bounds.x && p.y >= bounds.y && p.x < bounds.x + bounds.width && p.y < bounds.y + bounds.height };
  const state = { active, focused: !!target?.focused, theme, strength: config.strength, speed: config.speed, pointer,
    ripple: config.ripple, rippleStrength: config.rippleStrength, owner: target?.hwnd };
  const key = JSON.stringify(state);
  if (key !== lastState) { win.webContents.send('ocean-state', state); lastState = key; }
}
function setRippleInput(overlay, enabled) {
  if (inputEnabled === enabled || (enabled && inputFailed)) return;
  try {
    native.mouseInput(enabled ? overlay.getNativeWindowHandle() : null);
    inputEnabled = enabled;
  } catch (error) {
    inputEnabled = false;
    inputFailed = true;
    log('ripple-input-error', String(error));
  }
}
function handleRippleInput(overlay, message) {
  if (!inputEnabled || !lastVisible || !ready || !target || win !== overlay || quitting) return;
  try {
    const point = native.leftPress(message);
    if (!point) return;
    const now = performance.now();
    if (now - lastPressAt < 30) return;
    const press = native.clickOnTarget(point, target);
    if (!press) return;
    lastPressAt = now;
    ripplePresses++;
    overlay.webContents.send('ocean-ripple', { ...press, owner: target.hwnd });
  } catch (error) {
    setRippleInput(overlay, false);
    inputFailed = true;
    log('ripple-input-error', String(error));
  }
}
function saveStatus(force = false) {
  const status = { appVersion: app.getVersion(), pid: process.pid, updatedAt: new Date().toISOString(), attached: lastVisible && !!target, paused: config.paused,
    target: target ? { hwnd: target.hwnd, pid: target.pid, exe: target.exe, physicalBounds: target.bounds, focused: target.focused } : null,
    theme: lastTheme, bounds: win && !win.isDestroyed() ? win.getBounds() : null, binding, login, tray: false, config, metrics,
    rippleInput: { registered: inputEnabled, presses: ripplePresses } };
  const key = JSON.stringify({ ...status, updatedAt: '' });
  if (!force && key === lastStatusKey) return;
  lastStatusKey = key;
  try { fs.writeFileSync(path.join(data, 'status.json.tmp'), JSON.stringify(status, null, 2)); fs.renameSync(path.join(data, 'status.json.tmp'), path.join(data, 'status.json')); } catch (error) { log('status-write-error', String(error)); }
}
async function createOverlay(firstTarget) {
  if (creating || quitting) return;
  creating = true;
  try {
    const bounds = screen.screenToDipRect(null, firstTarget.bounds);
    const overlay = new BrowserWindow({ ...bounds, title: 'Codex 鲨鱼透明层', transparent: true, backgroundColor: '#00000000', frame: false, show: false,
      focusable: false, skipTaskbar: true, hasShadow: false, resizable: false, maximizable: false, fullscreenable: false, minimizable: false,
      webPreferences: { preload: path.join(__dirname, 'preload.cjs'), nodeIntegration: false, contextIsolation: true, sandbox: true, backgroundThrottling: false }
    });
    win = overlay; ready = false; lastState = ''; lastBounds = ''; lastVisible = false;
    overlay.setIgnoreMouseEvents(true); overlay.setFocusable(false); overlay.setSkipTaskbar(true);
    inputFailed = false;
    overlay.hookWindowMessage(WM_INPUT, (_wParam, message) => handleRippleInput(overlay, message));
    binding = native.bindOwner(overlay.getNativeWindowHandle(), firstTarget.hwnd);
    overlay.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    overlay.webContents.on('will-navigate', event => event.preventDefault());
    overlay.webContents.on('render-process-gone', (_event, detail) => {
      log('renderer-recovery', detail); ready = false; lastState = '';
      if (!quitting && !overlay.isDestroyed()) overlay.webContents.reload();
    });
    overlay.webContents.on('console-message', (_event, detail) => { if (detail.level === 'error') log('renderer-console', detail.message); });
    overlay.on('closed', () => {
      if (win === overlay) setRippleInput(overlay, false);
      if (win === overlay) { win = null; ready = false; binding = null; lastVisible = false; lastState = ''; }
      log('owner-or-overlay-closed');
    });
    await overlay.loadFile(path.join(__dirname, 'ocean.html'));
  } catch (error) { log('overlay-create-error', String(error.stack || error)); if (win && !win.isDestroyed()) win.destroy(); }
  finally { creating = false; }
}
function tick() {
  if (!native || quitting) return;
  try {
    target = native.currentTarget(preferred);
    if (target && preferred !== target.hwnd) {
      stopWatching?.();
      preferred = target.hwnd;
      stopWatching = native.watchTarget(target, tick);
    }
    const active = !!target && !config.paused;
    const theme = resolveTheme(config.theme, target?.dark, nativeTheme.shouldUseDarkColors);
    lastTheme = theme;
    if (target && (!win || win.isDestroyed())) { createOverlay(target); return; }
    if (win && !win.isDestroyed()) {
      let bounds = win.getBounds();
      if (!target && lastVisible && !config.paused && binding?.owner && native.isMinimized(binding.owner)) {
        // The Windows owner restores the existing frame. Pause drawing while it is minimized.
        sendState(false, theme, bounds);
        setRippleInput(win, false);
      } else {
        if (target) {
          if (binding?.owner !== target.hwnd) binding = native.bindOwner(win.getNativeWindowHandle(), target.hwnd);
          bounds = screen.screenToDipRect(null, target.bounds);
          const key = JSON.stringify(bounds);
          if (key !== lastBounds) { win.setBounds(bounds, false); lastBounds = key; }
        }
        sendState(active, theme, bounds);
        if (active && ready && (!lastVisible || !native.isLayerVisible(win.getNativeWindowHandle()))) {
          win.showInactive(); win.setSkipTaskbar(true); log('attached', { pid: target.pid, bounds });
        }
        if (active && ready) binding = native.ensureAboveOwner(win.getNativeWindowHandle(), target.hwnd);
        if (!active && lastVisible) { win.hide(); log('hidden'); }
        lastVisible = active && ready;
        setRippleInput(win, lastVisible && config.ripple && config.rippleStrength > 0);
      }
    }
    if (Date.now() - lastSaved > 15000) { saveStatus(false); lastSaved = Date.now(); }
    const desiredMs = !target ? 1000 : (active && target.focused ? 100 : 350);
    if (desiredMs !== tickMs) {
      tickMs = desiredMs;
      if (timer) { clearInterval(timer); timer = setInterval(tick, tickMs); }
    }
  } catch (error) { log('tracking-error', String(error.stack || error)); setRippleInput(win, false); if (win && !win.isDestroyed()) win.hide(); lastVisible = false; }
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (_event, argv) => command(argv));
  app.whenReady().then(() => {
    if (process.argv.includes('--stop') || process.argv.includes('--remove-autostart')) {
      app.quit(); return;
    }
    native = require('./native.cjs');
    login = { mechanism: 'independent-scheduled-guardian', taskName: 'CodexAsciiOcean' };
    config.paused = false; writeSettings(configFile, config);
    ipcMain.on('ocean-ready', event => { if (win && event.sender === win.webContents) { ready = true; lastState = ''; tick(); } });
    ipcMain.on('ocean-metrics', (event, value) => { if (win && event.sender === win.webContents) { metrics = value; saveStatus(); } });
    globalShortcut.register('CommandOrControl+Alt+Shift+O', () => command(['--toggle']));
    log('started', { version: app.getVersion(), parentPid: process.ppid, startup: login.mechanism });
    timer = setInterval(tick, 100); tick();
  }).catch(error => { log('fatal', String(error.stack || error)); app.quit(); });
}
app.on('window-all-closed', () => { /* Hidden monitor survives Codex closing; recreate for its next window. */ });
app.on('before-quit', () => { quitting = true; clearInterval(timer); stopWatching?.(); setRippleInput(win, false); globalShortcut.unregisterAll(); lastVisible = false; saveStatus(true); log('stopped'); });
