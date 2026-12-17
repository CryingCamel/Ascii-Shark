'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { PRESET_A, PRESET_B, PRESET_C, normalize, resolveTheme } = require('../app/settings.cjs');
const { isClaudePath, isMainSurface, hasClaudeWindow } = require('../app/native.cjs');

test('default settings match Preset A (暖琥珀水墨)', () => {
  const s = normalize();
  assert.equal(s.ocean, true);
  assert.equal(s.dockPosition, 'bottom-right');
  assert.equal(s.oceanStrength, 0.24);
  assert.equal(s.speed, 0.75);
  assert.equal(s.inkColor, null);
  assert.equal(s.grain, 1.05);
  assert.equal(s.fishDensity, 0.55);
  assert.equal(s.ripple, false);
  assert.equal(s.sharks.length, 5);
  assert.deepEqual(
    s.sharks.map((x) => `${x.kind}:${x.tone}`),
    ['thresher:amber', 'classic:amber', 'hammerhead:amber', 'zebra:amber', 'mako:amber'],
  );
});

test('Preset B and Preset C normalize cleanly', () => {
  const b = normalize(PRESET_B);
  assert.equal(b.inkColor, '#d97757');
  assert.equal(b.oceanStrength, 0.24);
  assert.equal(b.sharks.length, 4);

  const c = normalize(PRESET_C);
  assert.equal(c.inkColor, null);
  assert.equal(c.ripple, true);
  assert.equal(c.sharks.length, 5);
  assert.equal(normalize({ dockPosition: 'bottom-left' }).dockPosition, 'bottom-left');
  assert.equal(normalize({ dockPosition: 'invalid' }).dockPosition, 'bottom-right');
});

test('normalize clamps out-of-range inputs and deduplicates shark IDs', () => {
  const s = normalize({
    oceanStrength: 5,
    speed: 9,
    grain: 0.2,
    fishDensity: 10,
    inkColor: 'invalid',
    sharks: [
      { id: 'dup', kind: 'hammerhead', size: 3, tone: 'coral' },
      { id: 'dup', kind: 'unknown', size: 0.1, tone: 'bad' },
    ],
  });
  assert.equal(s.oceanStrength, 1);
  assert.equal(s.speed, 2);
  assert.equal(s.grain, 0.75);
  assert.equal(s.fishDensity, 2);
  assert.equal(s.inkColor, null);
  assert.equal(s.sharks.length, 2);
  assert.notEqual(s.sharks[0].id, s.sharks[1].id);
  assert.equal(s.sharks[0].size, 1.6);
  assert.equal(s.sharks[1].kind, 'classic');
  assert.equal(s.sharks[1].size, 0.5);
  assert.equal(s.sharks[1].tone, 'auto');
});

test('resolveTheme respects explicit preference then window DWM dark flag', () => {
  assert.equal(resolveTheme('light', true, true), 'light');
  assert.equal(resolveTheme('dark', false, false), 'dark');
  assert.equal(resolveTheme('auto', false, true), 'light');
  assert.equal(resolveTheme('auto', true, false), 'dark');
  assert.equal(resolveTheme('auto', null, true), 'dark');
});

test('isClaudePath matches Claude Desktop and rejects headless Claude Code CLI', () => {
  assert.equal(isClaudePath('C:\\Users\\Alice\\AppData\\Local\\AnthropicClaude\\app-19.28495.1\\claude.exe'), true);
  assert.equal(isClaudePath('C:\\Program Files\\Claude\\claude.exe'), true);
  assert.equal(isClaudePath('C:\\Users\\Alice\\AppData\\Local\\Claude-3p\\claude-code\\2.1.347\\e269f208bade\\claude.exe'), false);
  assert.equal(isClaudePath('C:\\Windows\\System32\\notepad.exe'), false);
});

test('isMainSurface accepts Claude Desktop main window style and rejects tool/popup windows', () => {
  assert.equal(isMainSurface(0x15C70000, 0x00280100), true);
  assert.equal(isMainSurface(0x40000000, 0x00000000), false); // WS_CHILD
  assert.equal(isMainSurface(0x15C70000, 0x00000080), false); // WS_EX_TOOLWINDOW
  assert.equal(isMainSurface(0x80000000, 0x00000000), false); // WS_POPUP without WS_THICKFRAME
  assert.equal(typeof hasClaudeWindow(), 'boolean');
});
