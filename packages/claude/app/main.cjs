'use strict';
const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, nativeTheme, screen, globalShortcut } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const data = path.join(root, 'data');
fs.mkdirSync(data, { recursive: true });
app.setPath('userData', path.join(data, 'runtime'));
app.setPath('sessionData', path.join(data, 'runtime'));
app.setPath('crashDumps', path.join(data, 'crashes'));
app.setName('Claude 鲨鱼');
app.setAppUserModelId('ClaudeAsciiOcean.Overlay');

const { PRESET_A, PRESET_B, PRESET_C, clonePreset, readSettings, writeSettings, resolveTheme, normalize } = require('./settings.cjs');
const configFile = path.join(data, 'settings.json');
let config = readSettings(configFile);
if (!fs.existsSync(configFile)) {
  try { writeSettings(configFile, config); } catch {}
}

let win = null, dockWin = null, settingsWin = null, tray = null;
let native = null, timer = null, tickMs = 100, ready = false, creating = false, quitting = false;
let dockReady = false, dockCreating = false, dockVisible = false, lastDockBounds = '', lastDockState = '', dockBinding = null;
let stopWatching = null;
let lastBounds = '', lastVisible = false, lastTheme = 'light', target = null, preferred = null;
let metrics = {}, lastSaved = 0, lastStatusKey = '', lastState = '', binding = null, login = null;
const WM_INPUT = 0x00ff;
let inputEnabled = false, inputFailed = false, lastPressAt = -Infinity;
let ripplePresses = 0;

const DOCK_SIZE = 44;
const DOCK_MARGIN = 14;
const HEARTBEAT_MS = 10000;
const IDLE_EXIT_MS = 5000;
const MANUAL_QUIT_CODE = 42;
const isSupervised = process.argv.includes('--supervised');
let noClaudeSince = 0;
let manualQuitRequested = false;

function requestManualQuit() {
  manualQuitRequested = true;
  log('manual-quit');
  app.quit();
}

function log(event, detail) {
  try {
    const file = path.join(data, 'ocean.log');
    if (fs.existsSync(file) && fs.statSync(file).size > 1024 * 1024) fs.writeFileSync(file, '');
    fs.appendFileSync(file, JSON.stringify({ time: new Date().toISOString(), event, detail }) + '\n');
  } catch {}
}

function sendDockState() {
  if (!dockReady || !dockWin || dockWin.isDestroyed()) return;
  const payload = {
    theme: lastTheme,
    ocean: config.ocean,
    settingsOpen: !!(settingsWin && !settingsWin.isDestroyed() && settingsWin.isVisible()),
  };
  const key = JSON.stringify(payload);
  if (key !== lastDockState) {
    dockWin.webContents.send('dock:state', payload);
    lastDockState = key;
  }
}

function broadcastSettings() {
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.webContents.send('settings:changed', { config, resolvedTheme: lastTheme });
  }
  sendDockState();
  updateTrayMenu();
}

function applyConfig(next, persist = true) {
  config = normalize(next);
  if (persist) {
    try { writeSettings(configFile, config); } catch (error) { log('settings-write-error', String(error)); }
  }
  lastState = '';
  broadcastSettings();
  tick();
  return config;
}

function applyPreset(name) {
  const key = String(name || '').toLowerCase();
  const base = (key === 'b' || key === 'terracotta')
    ? clonePreset(PRESET_B)
    : (key === 'c' || key === 'classic')
      ? clonePreset(PRESET_C)
      : clonePreset(PRESET_A);
  // Keep the user's preferred in-window button position when switching visual presets.
  return applyConfig({ ...base, dockPosition: config.dockPosition }, true);
}

function openSettingsWindow() {
  if (quitting) return;
  if (settingsWin && !settingsWin.isDestroyed()) {
    if (settingsWin.isMinimized()) settingsWin.restore();
    settingsWin.show();
    settingsWin.focus();
    sendDockState();
    return;
  }
  const width = 560, height = 720;
  let x, y;
  if (target?.bounds) {
    const dip = screen.screenToDipRect(null, target.bounds);
    x = Math.round(dip.x + (dip.width - width) / 2);
    y = Math.round(dip.y + (dip.height - height) / 2);
  }
  const sw = new BrowserWindow({
    width, height, minWidth: 480, minHeight: 540,
    ...(Number.isFinite(x) && Number.isFinite(y) ? { x, y } : { center: true }),
    title: 'Claude ASCII 海洋设置',
    icon: path.join(__dirname, 'shark.png'),
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    minimizable: false,
    maximizable: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload-settings.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });
  settingsWin = sw;
  sw.setMenuBarVisibility(false);
  sw.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  sw.webContents.on('will-navigate', (e) => e.preventDefault());
  sw.once('ready-to-show', () => {
    if (!sw.isDestroyed()) { sw.show(); sw.focus(); sendDockState(); }
  });
  sw.on('closed', () => {
    if (settingsWin === sw) settingsWin = null;
    sendDockState();
  });
  sw.loadFile(path.join(__dirname, 'settings.html')).catch((err) => log('settings-load-error', String(err)));
}

function toggleSettingsWindow() {
  if (settingsWin && !settingsWin.isDestroyed() && settingsWin.isVisible()) {
    settingsWin.close();
  } else {
    openSettingsWindow();
  }
}

function updateTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  const menu = Menu.buildFromTemplate([
    { label: '自定义设置… (Ctrl+Alt+Shift+S)', click: () => openSettingsWindow() },
    {
      label: config.ocean ? '暂停海洋动画 (Ctrl+Alt+Shift+O)' : '恢复海洋动画 (Ctrl+Alt+Shift+O)',
      click: () => applyConfig({ ...config, ocean: !config.ocean }, true),
    },
    { type: 'separator' },
    { label: '套用方案 A：暖琥珀水墨（默认）', click: () => applyPreset('a') },
    { label: '套用方案 B：暖陶土手绘', click: () => applyPreset('b') },
    { label: '套用方案 C：经典原色水墨', click: () => applyPreset('c') },
    { type: 'separator' },
    {
      label: 'Claude 局内按钮位置',
      submenu: [
        { label: '右下角', type: 'radio', checked: config.dockPosition === 'bottom-right', click: () => applyConfig({ ...config, dockPosition: 'bottom-right' }, true) },
        { label: '左下角', type: 'radio', checked: config.dockPosition === 'bottom-left', click: () => applyConfig({ ...config, dockPosition: 'bottom-left' }, true) },
        { label: '隐藏（仅用快捷键/托盘）', type: 'radio', checked: config.dockPosition === 'hidden', click: () => applyConfig({ ...config, dockPosition: 'hidden' }, true) },
      ],
    },
    { type: 'separator' },
    { label: '退出 Claude 鲨鱼', click: () => requestManualQuit() },
  ]);
  tray.setContextMenu(menu);
  tray.setToolTip(`Claude ASCII 海洋（${config.ocean ? `${config.sharks.length} 条鲨鱼 · ${Math.round(config.oceanStrength * 100)}%` : '已暂停'}）`);
}

function initTray() {
  try {
    const iconPath = path.join(__dirname, 'shark.png');
    const icon = nativeImage.createFromPath(iconPath);
    tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon);
    tray.on('click', () => openSettingsWindow());
    updateTrayMenu();
  } catch (error) {
    log('tray-error', String(error));
  }
}

function command(argv) {
  if (argv.includes('--stop') || argv.includes('--remove-autostart')) { requestManualQuit(); return; }
  if (argv.includes('--settings')) { openSettingsWindow(); return; }
  for (const arg of argv) {
    if (arg === '--preset=a' || arg === '--preset=amber') { applyPreset('a'); return; }
    if (arg === '--preset=b' || arg === '--preset=terracotta') { applyPreset('b'); return; }
    if (arg === '--preset=c' || arg === '--preset=classic') { applyPreset('c'); return; }
  }
  const patch = {};
  if (argv.includes('--pause')) patch.ocean = false;
  else if (argv.includes('--resume')) patch.ocean = true;
  else if (argv.includes('--toggle')) patch.ocean = !config.ocean;
  for (const arg of argv) {
    if (arg.startsWith('--theme=')) patch.theme = arg.slice(8);
    if (arg.startsWith('--dock=')) patch.dockPosition = arg.slice(7);
    if (arg.startsWith('--strength=')) patch.oceanStrength = Number(arg.slice(11));
    if (arg.startsWith('--speed=')) patch.speed = Number(arg.slice(8));
    if (arg.startsWith('--density=')) patch.fishDensity = Number(arg.slice(10));
    if (arg === '--ripple=on' || arg === '--ripple=off') patch.ripple = arg.endsWith('on');
    if (arg.startsWith('--ripple-strength=')) patch.rippleStrength = Number(arg.slice(18));
  }
  if (Object.keys(patch).length > 0) applyConfig({ ...config, ...patch }, true);
}

function computeDockBounds(hostDipBounds) {
  const x = config.dockPosition === 'bottom-left'
    ? hostDipBounds.x + DOCK_MARGIN
    : hostDipBounds.x + hostDipBounds.width - DOCK_SIZE - DOCK_MARGIN;
  const y = hostDipBounds.y + hostDipBounds.height - DOCK_SIZE - DOCK_MARGIN;
  return { x: Math.round(x), y: Math.round(y), width: DOCK_SIZE, height: DOCK_SIZE };
}

async function createDock(firstTarget) {
  if (dockCreating || quitting) return;
  dockCreating = true;
  try {
    const dip = screen.screenToDipRect(null, firstTarget.bounds);
    const bounds = computeDockBounds(dip);
    const dock = new BrowserWindow({
      ...bounds,
      title: 'Claude 鲨鱼快捷按钮',
      transparent: true,
      backgroundColor: '#00000000',
      frame: false,
      show: false,
      focusable: false,
      skipTaskbar: true,
      hasShadow: false,
      resizable: false,
      maximizable: false,
      fullscreenable: false,
      minimizable: false,
      webPreferences: {
        preload: path.join(__dirname, 'preload-dock.cjs'),
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
      },
    });
    dockWin = dock; dockReady = false; dockVisible = false; lastDockBounds = ''; lastDockState = '';
    dock.setFocusable(false);
    dock.setSkipTaskbar(true);
    dockBinding = native.bindOwner(dock.getNativeWindowHandle(), firstTarget.hwnd);
    dock.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    dock.webContents.on('will-navigate', (event) => event.preventDefault());
    dock.on('closed', () => {
      if (dockWin === dock) { dockWin = null; dockReady = false; dockVisible = false; dockBinding = null; lastDockState = ''; }
    });
    await dock.loadFile(path.join(__dirname, 'dock.html'));
  } catch (error) {
    log('dock-create-error', String(error.stack || error));
    if (dockWin && !dockWin.isDestroyed()) dockWin.destroy();
  } finally {
    dockCreating = false;
  }
}

function sendState(active, theme, bounds) {
  if (!ready || !win || win.isDestroyed()) return;
  const point = active && config.pointer && target?.focused ? native.pointer() : null;
  const p = point ? screen.screenToDipPoint(point) : null;
  const pointer = {
    x: p ? p.x - bounds.x : 0,
    y: p ? p.y - bounds.y : 0,
    active: !!p && p.x >= bounds.x && p.y >= bounds.y && p.x < bounds.x + bounds.width && p.y < bounds.y + bounds.height,
  };
  const state = {
    active,
    ocean: active && config.ocean,
    focused: !!target?.focused,
    theme,
    oceanStrength: config.oceanStrength,
    speed: config.speed,
    inkColor: config.inkColor,
    grain: config.grain,
    sharks: config.sharks,
    fishDensity: config.fishDensity,
    ripple: config.ripple,
    rippleStrength: config.rippleStrength,
    pointer,
    owner: target?.hwnd,
  };
  const key = JSON.stringify(state);
  if (key !== lastState) {
    win.webContents.send('ocean-state', state);
    lastState = key;
  }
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
  const status = {
    appVersion: app.getVersion(),
    pid: process.pid,
    updatedAt: new Date().toISOString(),
    attached: lastVisible && !!target,
    dockVisible: dockVisible && !!target,
    paused: !config.ocean,
    target: target ? { hwnd: target.hwnd, pid: target.pid, exe: target.exe, physicalBounds: target.bounds, focused: target.focused } : null,
    theme: lastTheme,
    bounds: win && !win.isDestroyed() ? win.getBounds() : null,
    binding,
    dockBinding,
    login,
    tray: !!(tray && !tray.isDestroyed()),
    config,
    metrics,
    rippleInput: { registered: inputEnabled, presses: ripplePresses },
  };
  const key = JSON.stringify({ ...status, updatedAt: '' });
  if (!force && key === lastStatusKey) return;
  lastStatusKey = key;
  try {
    fs.writeFileSync(path.join(data, 'status.json.tmp'), JSON.stringify(status, null, 2));
    fs.renameSync(path.join(data, 'status.json.tmp'), path.join(data, 'status.json'));
  } catch (error) { log('status-write-error', String(error)); }
}

async function createOverlay(firstTarget) {
  if (creating || quitting) return;
  creating = true;
  try {
    const bounds = screen.screenToDipRect(null, firstTarget.bounds);
    const overlay = new BrowserWindow({
      ...bounds,
      title: 'Claude 鲨鱼透明层',
      transparent: true,
      backgroundColor: '#00000000',
      frame: false,
      show: false,
      focusable: false,
      skipTaskbar: true,
      hasShadow: false,
      resizable: false,
      maximizable: false,
      fullscreenable: false,
      minimizable: false,
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        backgroundThrottling: false,
      },
    });
    win = overlay; ready = false; lastState = ''; lastBounds = ''; lastVisible = false;
    overlay.setIgnoreMouseEvents(true);
    overlay.setFocusable(false);
    overlay.setSkipTaskbar(true);
    inputFailed = false;
    overlay.hookWindowMessage(WM_INPUT, (_wParam, message) => handleRippleInput(overlay, message));
    binding = native.bindOwner(overlay.getNativeWindowHandle(), firstTarget.hwnd);
    overlay.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    overlay.webContents.on('will-navigate', (event) => event.preventDefault());
    overlay.webContents.on('render-process-gone', (_event, detail) => {
      log('renderer-recovery', detail); ready = false; lastState = '';
      if (!quitting && !overlay.isDestroyed()) overlay.webContents.reload();
    });
    overlay.webContents.on('console-message', (event, level, message) => {
      const lvl = typeof level === 'number' ? level : event?.level;
      const msg = typeof message === 'string' ? message : event?.message;
      if (lvl === 'error' || lvl === 3) log('renderer-console', String(msg || ''));
    });
    overlay.on('closed', () => {
      if (win === overlay) setRippleInput(overlay, false);
      if (win === overlay) { win = null; ready = false; binding = null; lastVisible = false; lastState = ''; }
      log('owner-or-overlay-closed');
    });
    await overlay.loadFile(path.join(__dirname, 'ocean.html'));
  } catch (error) {
    log('overlay-create-error', String(error.stack || error));
    if (win && !win.isDestroyed()) win.destroy();
  } finally {
    creating = false;
  }
}

function syncDock(hostDipBounds) {
  const wantDock = !!target && config.dockPosition !== 'hidden';
  if (wantDock && (!dockWin || dockWin.isDestroyed())) {
    void createDock(target);
    return;
  }
  if (!dockWin || dockWin.isDestroyed()) return;
  if (!wantDock) {
    if (dockVisible) { dockWin.hide(); dockVisible = false; }
    return;
  }
  if (dockBinding?.owner !== target.hwnd) {
    dockBinding = native.bindOwner(dockWin.getNativeWindowHandle(), target.hwnd);
  }
  const db = computeDockBounds(hostDipBounds);
  const key = JSON.stringify(db);
  if (key !== lastDockBounds) {
    dockWin.setBounds(db, false);
    lastDockBounds = key;
  }
  sendDockState();
  if (dockReady && (!dockVisible || !native.isLayerVisible(dockWin.getNativeWindowHandle()))) {
    dockWin.showInactive();
    dockWin.setSkipTaskbar(true);
    dockVisible = true;
  }
  if (dockReady) {
    // Keep the quick-settings button directly above the ocean overlay (or above Claude if ocean is hidden).
    const anchor = (lastVisible && binding?.hwnd) ? binding.hwnd : target.hwnd;
    dockBinding = native.ensureAboveOwner(dockWin.getNativeWindowHandle(), anchor);
  }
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
    const wantLayer = config.ocean || (config.ripple && config.rippleStrength > 0);
    const active = !!target && wantLayer;
    const theme = resolveTheme(config.theme, target?.dark, nativeTheme.shouldUseDarkColors);
    if (theme !== lastTheme) {
      lastTheme = theme;
      sendDockState();
      if (settingsWin && !settingsWin.isDestroyed()) {
        settingsWin.webContents.send('settings:changed', { config, resolvedTheme: lastTheme });
      }
    }

    const hostDipBounds = target ? screen.screenToDipRect(null, target.bounds) : null;

    if (target && wantLayer && (!win || win.isDestroyed())) { createOverlay(target); }
    if (win && !win.isDestroyed()) {
      let bounds = win.getBounds();
      if (!target && lastVisible && wantLayer && binding?.owner && native.isMinimized(binding.owner)) {
        sendState(false, theme, bounds);
        setRippleInput(win, false);
      } else {
        if (target && hostDipBounds) {
          if (binding?.owner !== target.hwnd) binding = native.bindOwner(win.getNativeWindowHandle(), target.hwnd);
          bounds = hostDipBounds;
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

    if (hostDipBounds) syncDock(hostDipBounds);
    else if (dockWin && !dockWin.isDestroyed() && dockVisible) {
      if (!(dockBinding?.owner && native.isMinimized(dockBinding.owner))) {
        dockWin.hide();
        dockVisible = false;
      }
    }

    const claudeStillPresent = !!target || native.hasClaudeWindow();
    const settingsOpen = !!(settingsWin && !settingsWin.isDestroyed());
    if (claudeStillPresent || settingsOpen) {
      noClaudeSince = 0;
    } else {
      if (!noClaudeSince) noClaudeSince = Date.now();
      if (isSupervised && Date.now() - noClaudeSince >= IDLE_EXIT_MS) {
        log('idle-exit', { reason: 'claude-closed' });
        app.quit();
        return;
      }
    }

    if (Date.now() - lastSaved >= HEARTBEAT_MS) { saveStatus(true); lastSaved = Date.now(); }
    const desiredMs = !target ? 1000 : (active && target.focused ? 100 : 350);
    if (desiredMs !== tickMs) {
      tickMs = desiredMs;
      if (timer) { clearInterval(timer); timer = setInterval(tick, tickMs); }
    }
  } catch (error) {
    log('tracking-error', String(error.stack || error));
    setRippleInput(win, false);
    if (win && !win.isDestroyed()) win.hide();
    lastVisible = false;
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => command(argv));
  app.whenReady().then(() => {
    if (process.argv.includes('--stop') || process.argv.includes('--remove-autostart')) {
      requestManualQuit(); return;
    }
    native = require('./native.cjs');
    login = { mechanism: 'independent-scheduled-guardian', taskName: 'ClaudeAsciiOcean' };
    initTray();

    ipcMain.on('ocean-ready', (event) => { if (win && event.sender === win.webContents) { ready = true; lastState = ''; tick(); } });
    ipcMain.on('ocean-metrics', (event, value) => { if (win && event.sender === win.webContents) { metrics = value; saveStatus(); } });

    ipcMain.on('dock:ready', (event) => { if (dockWin && event.sender === dockWin.webContents) { dockReady = true; lastDockState = ''; tick(); } });
    ipcMain.on('dock:toggle-settings', () => toggleSettingsWindow());
    ipcMain.on('dock:toggle-ocean', () => applyConfig({ ...config, ocean: !config.ocean }, true));

    ipcMain.handle('settings:get', () => ({ config, resolvedTheme: lastTheme }));
    ipcMain.handle('settings:update', (_event, patch) => {
      if (patch && typeof patch === 'object') applyConfig({ ...config, ...patch }, true);
      return { config, resolvedTheme: lastTheme };
    });
    ipcMain.handle('settings:preset', (_event, name) => {
      applyPreset(name);
      return { config, resolvedTheme: lastTheme };
    });
    ipcMain.on('settings:close', () => {
      if (settingsWin && !settingsWin.isDestroyed()) settingsWin.close();
    });

    if (!globalShortcut.register('CommandOrControl+Alt+Shift+O', () => command(['--toggle']))) {
      log('shortcut-conflict', 'CommandOrControl+Alt+Shift+O');
    }
    if (!globalShortcut.register('CommandOrControl+Alt+Shift+S', () => toggleSettingsWindow())) {
      log('shortcut-conflict', 'CommandOrControl+Alt+Shift+S');
    }

    log('started', { version: app.getVersion(), parentPid: process.ppid, startup: login.mechanism });
    timer = setInterval(tick, 100);
    tick();
    if (process.argv.includes('--settings')) openSettingsWindow();
  }).catch((error) => {
    log('fatal', String(error.stack || error));
    app.quit();
  });
}

app.on('window-all-closed', () => { /* Hidden monitor survives Claude closing; recreate for its next window. */ });
app.on('before-quit', () => {
  quitting = true;
  clearInterval(timer);
  stopWatching?.();
  if (win && !win.isDestroyed()) setRippleInput(win, false);
  globalShortcut.unregisterAll();
  if (tray && !tray.isDestroyed()) tray.destroy();
  lastVisible = false;
  dockVisible = false;
  saveStatus(true);
  log('stopped', { manual: manualQuitRequested });
  if (manualQuitRequested) app.exit(MANUAL_QUIT_CODE);
});
