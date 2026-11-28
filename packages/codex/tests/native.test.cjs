const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isCodexPath, isMainSurface } = require('../app/native.cjs');
test('recognize store upgrades without matching unrelated windows or the Codex CLI', () => {
  assert.equal(isCodexPath('C:\\Program Files\\WindowsApps\\OpenAI.Codex_26.1027.3384.0_x64__2p2nqsd0c76g0\\app\\ChatGPT.exe'),true);
  assert.equal(isCodexPath('C:\\Program Files\\WindowsApps\\OpenAI.Codex_99.1.2.0_x64__publisher\\app\\Codex.exe'),true);
  assert.equal(isCodexPath('C:\\Users\\x\\AppData\\Local\\OpenAI\\Codex\\bin\\abc\\codex.exe'),false);
  assert.equal(isCodexPath('C:\\OtherApp\\ChatGPT.exe'),false);
});
test('tray popups cannot replace the main ocean surface, including ownerless menus', () => {
  assert.equal(isMainSurface(0x16cf0000, 0x100), true);
  assert.equal(isMainSurface(0x14c70000, 0x240100), true); // Installed Codex main.
  assert.equal(isMainSurface(0x14000000, 0x200088), false); // Installed tray helper.
  assert.equal(isMainSurface(0x960f0000, 0x100), true); // Resizable frameless app.
  assert.equal(isMainSurface(0x960f0000 | 0, 0x100), true); // Signed native LONG.
  assert.equal(isMainSurface(0x94000000, 0x8), false); // Ownerless tray menu.
  assert.equal(isMainSurface(0x94c80000, 0x100), false); // Non-resizable popup.
  assert.equal(isMainSurface(0x16cf0000, 0x80), false); // Tool window.
  assert.equal(isMainSurface(0x16cf0000, 0x08000000), false);
  assert.equal(isMainSurface(0x56cf0000, 0x100), false); // Child window.
});
