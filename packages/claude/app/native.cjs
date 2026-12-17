'use strict';
const koffi = require('koffi');
const user = koffi.load('user32.dll');
const kernel = koffi.load('kernel32.dll');
const dwm = koffi.load('dwmapi.dll');

const windowAttribute = dwm.func('int32_t __stdcall DwmGetWindowAttribute(void *hwnd, uint32_t attribute, _Out_ int32_t *value, uint32_t size)');
const RECT = koffi.struct('OceanRECT', { left: 'int32_t', top: 'int32_t', right: 'int32_t', bottom: 'int32_t' });
const POINT = koffi.struct('OceanPOINT', { x: 'int32_t', y: 'int32_t' });
const foreground = user.func('void * __stdcall GetForegroundWindow()');
const ancestor = user.func('void * __stdcall GetAncestor(void *hwnd, uint32_t flags)');
const getPid = user.func('uint32_t __stdcall GetWindowThreadProcessId(void *hwnd, _Out_ uint32_t *pid)');
const visible = user.func('bool __stdcall IsWindowVisible(void *hwnd)');
const iconic = user.func('bool __stdcall IsIconic(void *hwnd)');
const zoomed = user.func('bool __stdcall IsZoomed(void *hwnd)');
const clientRect = user.func('bool __stdcall GetClientRect(void *hwnd, _Out_ OceanRECT *rect)');
const toScreen = user.func('bool __stdcall ClientToScreen(void *hwnd, _Inout_ OceanPOINT *point)');
const cursorPos = user.func('bool __stdcall GetCursorPos(_Out_ OceanPOINT *point)');
const windowFromPoint = user.func('void * __stdcall WindowFromPoint(OceanPOINT point)');
const RAWINPUTDEVICE = koffi.struct('OceanRawInputDevice', {
  usagePage: 'uint16_t', usage: 'uint16_t', flags: 'uint32_t', target: 'void *',
});
const registerRawInput = user.func('bool __stdcall RegisterRawInputDevices(const OceanRawInputDevice *devices, uint32_t count, uint32_t size)');
const getRawInput = user.func('uint32_t __stdcall GetRawInputData(void *input, uint32_t command, void *data, _Inout_ uint32_t *size, uint32_t headerSize)');
const openProcess = kernel.func('void * __stdcall OpenProcess(uint32_t access, bool inherit, uint32_t pid)');
const closeHandle = kernel.func('bool __stdcall CloseHandle(void *handle)');
const imageName = kernel.func('bool __stdcall QueryFullProcessImageNameW(void *process, uint32_t flags, void *buffer, _Inout_ uint32_t *size)');
const getLong = user.func('intptr_t __stdcall GetWindowLongPtrW(void *hwnd, int32_t index)');
const setLong = user.func('intptr_t __stdcall SetWindowLongPtrW(void *hwnd, int32_t index, intptr_t value)');
const setPos = user.func('bool __stdcall SetWindowPos(void *hwnd, void *after, int32_t x, int32_t y, int32_t cx, int32_t cy, uint32_t flags)');
const getWindow = user.func('void * __stdcall GetWindow(void *hwnd, uint32_t command)');
const enumProc = koffi.proto('bool __stdcall OceanEnumProc(void *hwnd, intptr_t param)');
const enumWindows = user.func('EnumWindows', 'bool', [koffi.pointer(enumProc), 'intptr_t']);
const setError = kernel.func('void __stdcall SetLastError(uint32_t value)');
const getError = kernel.func('uint32_t __stdcall GetLastError()');
const winEvent = koffi.proto('void __stdcall OceanWinEvent(void *hook, uint32_t event, void *window, int32_t object, int32_t child, uint32_t thread, uint32_t time)');
const hookEvents = user.func('void * __stdcall SetWinEventHook(uint32_t first, uint32_t last, void *module, OceanWinEvent *callback, uint32_t process, uint32_t thread, uint32_t flags)');
const unhookEvents = user.func('int __stdcall UnhookWinEvent(void *hook)');

const cache = new Map();

function isClaudePath(exe) {
  if (!exe || /\\claude-code\\/i.test(exe)) return false;
  return /\\AnthropicClaude\\(?:app-[^\\]+\\)?claude\.exe$/i.test(exe) ||
    /\\(?:Claude|claude-desktop)\\(?:app[^\\]*\\)?claude\.exe$/i.test(exe) ||
    /\\WindowsApps\\Claude_[^\\]+\\(?:app\\)?claude\.exe$/i.test(exe);
}

function isMainSurface(style, extendedStyle) {
  const s = BigInt.asUintN(32, BigInt(style));
  const ex = BigInt.asUintN(32, BigInt(extendedStyle));
  // Exclude child surfaces, tool windows, non-activating popups, and quick-entry / tray menus.
  if ((s & 0x40000000n) || (ex & (0x80n | 0x08000000n))) return false;
  return !(s & 0x80000000n) || !!(s & 0x40000n);
}

function processPath(pid) {
  const old = cache.get(pid);
  if (old && Date.now() - old.time < 10000) return old.path;
  const handle = openProcess(0x1000, false, pid);
  let exe = '';
  if (handle) {
    try {
      const buffer = Buffer.alloc(65536);
      const length = [32768];
      if (imageName(handle, 0, buffer, length)) exe = buffer.toString('utf16le', 0, length[0] * 2);
    } finally { closeHandle(handle); }
  }
  if (cache.size > 100) cache.clear();
  cache.set(pid, { path: exe, time: Date.now() });
  return exe;
}

function describe(root) {
  if (!root || !visible(root) || iconic(root) || getWindow(root, 4)) return null;
  if (!isMainSurface(getLong(root, -16), getLong(root, -20))) return null;
  const pid = [0];
  getPid(root, pid);
  const exe = processPath(pid[0]);
  if (!isClaudePath(exe)) return null;
  const cloaked = [0];
  if (windowAttribute(root, 14, cloaked, 4) === 0 && cloaked[0]) return null;
  const rect = {};
  const origin = { x: 0, y: 0 };
  if (!clientRect(root, rect) || !toScreen(root, origin)) return null;
  const bounds = { x: origin.x, y: origin.y, width: rect.right - rect.left, height: rect.bottom - rect.top };
  if (bounds.width < 360 || bounds.height < 240) return null;
  const dark = [0];
  const themeKnown = windowAttribute(root, 20, dark, 4) === 0;
  return { hwnd: String(root), pid: pid[0], exe, bounds, maximized: zoomed(root), dark: themeKnown ? dark[0] !== 0 : null };
}

function currentTarget(preferred) {
  const active = foreground();
  const activeRoot = active && (ancestor(active, 3) || ancestor(active, 2) || active);
  let target = describe(activeRoot);
  if (!target && preferred) target = describe(BigInt(preferred));
  if (!target) enumWindows((hwnd) => { target = describe(hwnd); return !target; }, 0);
  return target ? { ...target, focused: String(activeRoot) === target.hwnd } : null;
}

function hasClaudeWindow() {
  let found = false;
  enumWindows((hwnd) => {
    if (!hwnd || getWindow(hwnd, 4)) return true;
    if (!visible(hwnd) && !iconic(hwnd)) return true;
    if (!isMainSurface(getLong(hwnd, -16), getLong(hwnd, -20))) return true;
    const pid = [0];
    getPid(hwnd, pid);
    if (isClaudePath(processPath(pid[0]))) {
      found = true;
      return false;
    }
    return true;
  }, 0);
  return found;
}

function watchTarget(target, onChange) {
  const owner = BigInt(target.hwnd);
  let queued;
  const callback = koffi.register((_hook, _event, window, object, child) => {
    if (window !== owner || object !== 0 || child !== 0 || queued) return;
    queued = setImmediate(() => { queued = undefined; onChange(); });
  }, koffi.pointer(winEvent));
  const hooks = [[0x03, 0x03], [0x16, 0x17], [0x8002, 0x8003], [0x800b, 0x800b]]
    .map(([first, last]) => hookEvents(first, last, null, callback, target.pid, 0, 0)).filter(Boolean);
  return () => {
    clearImmediate(queued);
    hooks.forEach((hook) => unhookEvents(hook));
    koffi.unregister(callback);
  };
}

function handle(buffer) { return buffer.length === 8 ? buffer.readBigUInt64LE() : BigInt(buffer.readUInt32LE()); }

function mouseInput(enabledWindow) {
  const device = { usagePage: 1, usage: 2, flags: enabledWindow ? 0x100 : 1, target: enabledWindow ? handle(enabledWindow) : null };
  if (!registerRawInput(device, 1, koffi.sizeof(RAWINPUTDEVICE))) {
    throw new Error('RegisterRawInputDevices: ' + getError());
  }
}

const rawMouse = Buffer.alloc(64);
const bytesRead = [rawMouse.length];

function leftPress(message) {
  const headerSize = 8 + 2 * message.length;
  bytesRead[0] = rawMouse.length;
  const read = getRawInput(handle(message), 0x10000003, rawMouse, bytesRead, headerSize);
  if (read === 0xffffffff || read < headerSize + 24 ||
      rawMouse.readUInt32LE(0) !== 0 || !(rawMouse.readUInt16LE(headerSize + 4) & 1)) return null;
  return pointer();
}

function clickOnTarget(point, target) {
  const { x, y, width, height } = target.bounds;
  if (point.x < x || point.y < y || point.x >= x + width || point.y >= y + height) return null;
  const hit = windowFromPoint(point);
  if (!hit || String(ancestor(hit, 2) || hit) !== target.hwnd) return null;
  return { x: (point.x - x) / width, y: (point.y - y) / height };
}

function bindOwner(buffer, owner) {
  const hwnd = handle(buffer);
  if (BigInt(getLong(hwnd, -8)) !== BigInt(owner)) {
    setError(0);
    const previous = setLong(hwnd, -8, BigInt(owner));
    if (!previous && getError()) throw new Error('绑定 Claude 窗口失败：' + getError());
  }
  const style = BigInt(getLong(hwnd, -20));
  const next = (style | 0x80n | 0x08000000n) & ~0x40000n;
  if (style !== next) setLong(hwnd, -20, next);
  setPos(hwnd, -2n, 0, 0, 0, 0, 0x233);
  return windowInfo(buffer);
}

function ensureAboveOwner(buffer, owner) {
  const hwnd = handle(buffer);
  const ownerHwnd = BigInt(owner);
  const previous = getWindow(ownerHwnd, 3);
  if (previous !== hwnd) {
    const previousTopmost = previous && (BigInt(getLong(previous, -20)) & 8n);
    const anchor = previousTopmost ? 0n : previous || 0n;
    if (!setPos(hwnd, anchor, 0, 0, 0, 0, 0x213)) throw new Error('调整 Claude 动画层级失败');
  }
  return { ...windowInfo(buffer), visible: visible(hwnd), aboveOwner: getWindow(ownerHwnd, 3) === hwnd };
}

function windowInfo(buffer) {
  const hwnd = handle(buffer);
  const style = BigInt(getLong(hwnd, -20));
  return { hwnd: String(hwnd), owner: String(getLong(hwnd, -8)), toolWindow: !!(style & 0x80n), appWindow: !!(style & 0x40000n), noActivate: !!(style & 0x08000000n), topmost: !!(style & 8n) };
}

function pointer() { const point = {}; return cursorPos(point) ? point : null; }

module.exports = {
  currentTarget, hasClaudeWindow, watchTarget,
  isMinimized: (hwnd) => iconic(BigInt(hwnd)),
  isLayerVisible: (buffer) => visible(handle(buffer)),
  pointer, mouseInput, leftPress, clickOnTarget,
  isClaudePath, isMainSurface, bindOwner, windowInfo, ensureAboveOwner,
};
