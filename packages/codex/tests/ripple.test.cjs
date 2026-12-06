const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { buildSync } = require('esbuild');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const isStandalone = fs.existsSync(path.join(root, 'core'));
const coreDir = isStandalone ? path.join(root, 'core') : path.resolve(root, '..', 'core');
const { createWaveField, GLYPHS } = require(path.join(coreDir, 'obsidian-prism', 'ripple-core.js'));
const moduleBox = { exports: {} };
const rippleSrcPath = path.resolve(__dirname, '../src/ripple.ts');
const rippleSrc = fs.readFileSync(rippleSrcPath, 'utf8').replaceAll('../../core/', isStandalone ? '../core/' : '../../core/');
const code = buildSync({
  stdin: { contents: rippleSrc, resolveDir: path.dirname(rippleSrcPath), loader: 'ts' },
  bundle: true,
  format: 'cjs',
  write: false,
}).outputFiles[0].text;
vm.runInNewContext(code, { module: moduleBox, exports: moduleBox.exports });
const { RippleCanvas } = moduleBox.exports;

function fixture() {
  const createImageData = (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) });
  const context = {
    setTransform() {},
    clearRect() {},
    fillText() {},
    getImageData(_x, _y, width, height) {
      // A solid test atlas lets us measure which cells the real renderer writes.
      const image = createImageData(width, height);
      image.data.fill(255);
      return image;
    },
    createImageData,
    putImageData(image) { this.latest = image; },
  };
  const makeCanvas = () => ({ style: {}, getContext: name => name === '2d' ? context : null,
    addEventListener() {}, removeEventListener() {}, ownerDocument: { createElement: makeCanvas } });
  const canvas = makeCanvas();
  const ripple = new RippleCanvas(canvas);
  ripple.resize(252, 180, 1);
  return { ripple, canvas, context };
}

test('the original wave field propagates in two axes and rests after a click', () => {
  const cols = 75, waves = createWaveField(cols, 40, () => .5);
  waves.disturb(37, 20);
  for (let i = 0; i < 20; i++) waves.advance(1 / 60);
  assert.ok(Math.abs(waves.height[20 * cols + 48]) > .001);
  assert.ok(Math.abs(waves.height[26 * cols + 37]) > .001);
  assert.match(GLYPHS, /^[0-9a-zA-Z]+$/);
  for (let i = 0; i < 720 && waves.active(); i++) waves.advance(1 / 60);
  assert.equal(waves.active(), false);
});

test('the overlay adapter uses unscaled reference cells, clips resize and removes idle ink', () => {
  const { ripple, canvas, context } = fixture();
  ripple.resize(255, 183, 1.5);
  assert.equal(canvas.style.width, '259px');
  assert.equal(canvas.style.height, '195px');
  assert.ok(canvas.hidden);
  ripple.draw(1000, 'dark', 1);
  assert.equal(ripple.frames, 0);
  ripple.press(.45, .42, 1000);
  for (let now = 1017; now <= 1230; now += 17) ripple.draw(now, 'dark', 1);
  assert.equal(ripple.mode, '2d');
  assert.ok(context.latest.data.some((value, index) => index % 4 === 3 && value > 0));
  for (let now = 1240; now <= 23000 && ripple.active; now += 40) ripple.draw(now, 'dark', 1);
  assert.ok(canvas.hidden);
  const frames = ripple.frames;
  ripple.draw(25000, 'light', 1);
  assert.equal(ripple.frames, frames);
});
