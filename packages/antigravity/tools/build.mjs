#!/usr/bin/env node
/**
 * Bundle src/entry.ts -> runtime/ocean-runtime.js for Antigravity ASCII Shark.
 * Resolves shared core from ./core (standalone) or ../../core (monorepo).
 */
import { existsSync } from 'node:fs';
import { readFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));

async function loadEsbuild() {
  const candidates = [
    process.env.ESBUILD_JS,
    join(root, 'node_modules', 'esbuild', 'lib', 'main.js'),
    join(root, '..', 'Codex-Ascii-Shark', 'node_modules', 'esbuild', 'lib', 'main.js'),
    join(root, '..', 'codex', 'node_modules', 'esbuild', 'lib', 'main.js'),
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (existsSync(candidate)) return import(pathToFileURL(candidate).href);
  }
  throw new Error('esbuild not found. Run `npm install` or set ESBUILD_JS.');
}

const localCore = join(root, 'core');
const monoCore = resolve(root, '..', 'core');
const coreDir = existsSync(localCore) ? localCore : monoCore;

const coreAliasPlugin = {
  name: 'resolve-core',
  setup(build) {
    build.onResolve({ filter: /^\.\.\/\.\.\/core\// }, (args) => {
      const rel = args.path.replace(/^\.\.\/\.\.\/core\//, '');
      const base = join(coreDir, rel);
      for (const ext of ['', '.ts', '.tsx', '.js', '.mjs']) {
        if (existsSync(base + ext)) return { path: base + ext };
      }
      return { path: base };
    });
  },
};

const esbuild = await loadEsbuild();
await mkdir(join(root, 'runtime'), { recursive: true });
const banner = `/*! antigravity-ascii-shark ${pkg.version} | GPL-3.0-only | includes stackedlol/ascii-sharks (MIT) and Obsidian Prism 1.0.7 ripple-core (GPL-3.0-only). See LICENSE, NOTICE and THIRD_PARTY_NOTICES.md. */`;

await esbuild.build({
  entryPoints: [join(root, 'src', 'entry.ts')],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['chrome120'],
  minify: true,
  legalComments: 'eof',
  banner: { js: banner },
  plugins: [coreAliasPlugin],
  outfile: join(root, 'runtime', 'ocean-runtime.js'),
  logLevel: 'info',
});
console.log('Built runtime/ocean-runtime.js successfully.');
