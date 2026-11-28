const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Exercise the production selection logic with a visible ownerless tray helper
// in front of the real main window. Both belong to the same application.
function tracker(mainVisible = true, hit = 1n) {
  const exe = 'C:\\Program Files\\WindowsApps\\OpenAI.Codex_26.1027.3384.0_x64__2p2nqsd0c76g0\\app\\ChatGPT.exe';
  const windows = new Map([
    [1n, { visible: mainVisible, style: 0x14c70000, ex: 0x240100, width: 2100, height: 1450 }],
    [2n, { visible: true, style: 0x14000000, ex: 0x200088, width: 900, height: 1060 }]
  ]);
  const functions = {
    GetForegroundWindow: () => 2n,
    GetAncestor: hwnd => hwnd === 3n ? 1n : hwnd,
    WindowFromPoint: () => hit,
    GetWindowThreadProcessId: (_hwnd, pid) => { pid[0] = 42; return 1; },
    IsWindowVisible: hwnd => !!windows.get(hwnd)?.visible,
    IsIconic: () => false,
    IsZoomed: () => false,
    GetWindow: () => null,
    GetWindowLongPtrW: (hwnd, key) => key === -16 ? windows.get(hwnd).style : windows.get(hwnd).ex,
    DwmGetWindowAttribute: (_hwnd, _attribute, value) => { value[0] = 0; return 0; },
    GetClientRect: (hwnd, rect) => { Object.assign(rect, {left:0, top:0, right:windows.get(hwnd).width, bottom:windows.get(hwnd).height}); return true; },
    ClientToScreen: (_hwnd, point) => { Object.assign(point, {x:100,y:20}); return true; },
    OpenProcess: () => 42n,
    CloseHandle: () => true,
    QueryFullProcessImageNameW: (_process, _flags, buffer, length) => { buffer.write(exe, 'utf16le'); length[0] = exe.length; return true; },
    EnumWindows: callback => { for (const hwnd of [2n, 1n]) if (!callback(hwnd)) break; return true; }
  };
  const dll = { func: declaration => {
    const name = declaration.includes('(') ? declaration.match(/(\w+)\(/)[1] : declaration;
    return (...args) => { if (!functions[name]) throw new Error('Unexpected native call: ' + name); return functions[name](...args); };
  }};
  const koffi = {load:()=>dll, struct:()=>({}), proto:()=>({}), pointer:()=>({})};
  const sandbox = { module: {exports:{}}, require: name => { assert.equal(name,'koffi'); return koffi; }, Buffer };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../app/native.cjs'),'utf8'), sandbox);
  return sandbox.module.exports;
}
test('opening the tray menu keeps the existing main-window binding and animation area', () => {
  const target = tracker().currentTarget('1');
  assert.equal(target.hwnd, '1');
  assert.equal(target.focused, false);
  assert.equal(target.bounds.width, 2100);
});
test('starting with the tray menu open discovers the main window, not the larger popup helper', () => {
  assert.equal(tracker().currentTarget(null).hwnd, '1');
});
test('a tray menu alone cannot show sharks when the main application is hidden', () => {
  assert.equal(tracker(false).currentTarget('1'), null);
});
test('only the top-level Codex client or its child receives a ripple, including at high DPI', () => {
  const target = tracker().currentTarget('1');
  const center = { x: 1150, y: 745 };
  const result = tracker(true, 3n).clickOnTarget(center, target);
  assert.equal(result.x, .5);
  assert.equal(result.y, .5);
  assert.equal(tracker(true, 2n).clickOnTarget(center, target), null);
  assert.equal(tracker(true, 9n).clickOnTarget(center, target), null);
  assert.equal(tracker().clickOnTarget({ x: 2200, y: 100 }, target), null);
});
