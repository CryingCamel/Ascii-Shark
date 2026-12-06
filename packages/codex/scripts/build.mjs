import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const localCore = join(root, 'core');
const monoCore = resolve(root, '..', 'core');
const coreDir = existsSync(localCore) ? localCore : monoCore;

const coreAliasPlugin = {
  name: 'resolve-core',
  setup(b) {
    b.onResolve({ filter: /^\.\.\/\.\.\/core\// }, (args) => {
      const rel = args.path.replace(/^\.\.\/\.\.\/core\//, '');
      const base = join(coreDir, rel);
      for (const ext of ['', '.ts', '.tsx', '.js', '.mjs']) {
        if (existsSync(base + ext)) return { path: base + ext };
      }
      return { path: base };
    });
  },
};

await build({
  entryPoints: [join(root, 'src', 'ocean.ts')],
  bundle: true,
  outfile: join(root, 'dist', 'ocean.js'),
  platform: 'browser',
  target: 'chrome140',
  format: 'iife',
  sourcemap: true,
  plugins: [coreAliasPlugin],
});
console.log('动画已构建。');
