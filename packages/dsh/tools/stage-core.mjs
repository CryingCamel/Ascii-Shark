/**
 * Stages ../../core into ./core during `npm pack` / `npm publish` so the published
 * tarball ships complete GPL-3.0 corresponding source without duplicating core in Git.
 */
import { cpSync, existsSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const localCore = join(root, 'core');
const monoCore = resolve(root, '..', 'core');
const action = process.argv[2];

if (action === 'stage') {
  if (existsSync(monoCore)) {
    rmSync(localCore, { recursive: true, force: true });
    cpSync(monoCore, localCore, { recursive: true });
  }
} else if (action === 'clean') {
  if (existsSync(monoCore) && existsSync(localCore)) {
    rmSync(localCore, { recursive: true, force: true });
  }
}
