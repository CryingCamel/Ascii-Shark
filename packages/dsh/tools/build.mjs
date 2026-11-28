/**
 * Build the browser half of dsh-ascii-shark.
 *
 * The output is a single classic script that registers a factory with DSH's
 * module loader. React stays external and resolves through the host table.
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const banner = `/*! ${pkg.name} ${pkg.version} | ${pkg.license} | includes stackedlol/ascii-sharks (MIT) and Obsidian Prism 1.0.7 ripple-core (GPL-3.0-only). See LICENSE, NOTICE and THIRD_PARTY_NOTICES.md. */`;

async function loadEsbuild() {
  const candidates = [
    process.env.ESBUILD_JS,
    join(root, 'node_modules', 'esbuild', 'lib', 'main.js'),
    join(root, '..', 'codex', 'node_modules', 'esbuild', 'lib', 'main.js'),
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return import(pathToFileURL(candidate).href);
    }
  }
  throw new Error('esbuild not found. Run `npm install` or set ESBUILD_JS.');
}

const esbuild = await loadEsbuild();
const withMap = process.argv.includes('--sourcemap');
await mkdir(join(root, 'build'), { recursive: true });

await esbuild.build({
  entryPoints: [join(root, 'src', 'client.tsx')],
  bundle: true,
  format: 'iife',
  globalName: '__DSH_ASCII_SHARK_BUNDLE',
  platform: 'browser',
  target: ['chrome120'],
  jsx: 'transform',
  external: ['react'],
  minify: true,
  legalComments: 'eof',
  sourcemap: withMap ? 'external' : false,
  outfile: join(root, 'build', 'client.body.js'),
  logLevel: 'info',
});

const bodyRaw = await readFile(join(root, 'build', 'client.body.js'), 'utf8');
const body = withMap
  ? bodyRaw.replace(/\/\/# sourceMappingURL=client\.body\.js\.map\s*$/, '//# sourceMappingURL=client.js.map')
  : bodyRaw;
const wrapped = `${banner}
window.__ModuleLoader__.load({
  id: ${JSON.stringify(pkg.name)},
  factory(require) {
${body}
    return __DSH_ASCII_SHARK_BUNDLE;
  },
});
`;
await writeFile(join(root, 'client.js'), wrapped, 'utf8');
if (withMap) {
  const mapRaw = await readFile(join(root, 'build', 'client.body.js.map'), 'utf8');
  await writeFile(join(root, 'client.js.map'), mapRaw, 'utf8');
}
console.log(`client.js written (${(wrapped.length / 1024).toFixed(1)} KiB)`);
