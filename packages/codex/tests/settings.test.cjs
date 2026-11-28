const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normalize, resolveTheme } = require('../app/settings.cjs');
test('invalid user settings cannot produce invisible or runaway animation', () => {
  assert.deepEqual(normalize({ theme: 'bad', strength: 100, speed: -1 }), { theme: 'auto', strength: .5, speed: .4, paused: false, pointer: true, ripple: true, rippleStrength: .60 });
  assert.equal(normalize({ strength: NaN }).strength, .24);
  assert.equal(normalize({ ripple: false, rippleStrength: 4 }).ripple, false);
  assert.equal(normalize({ rippleStrength: 4 }).rippleStrength, 1);
  assert.equal(normalize({ rippleStrength: -1 }).rippleStrength, 0);
});
test('window theme wins over OS theme, without reading chat or preference databases', () => {
  assert.equal(resolveTheme('auto',true,false),'dark');
  assert.equal(resolveTheme('auto',false,true),'light');
  assert.equal(resolveTheme('auto',undefined,true),'dark');
  assert.equal(resolveTheme('light',true,true),'light');
  assert.equal(resolveTheme('dark',false,false),'dark');
});
