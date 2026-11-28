import { build } from 'esbuild';
await build({ entryPoints: ['src/ocean.ts'], bundle: true, outfile: 'dist/ocean.js', platform: 'browser', target: 'chrome140', format: 'iife', sourcemap: true });
console.log('动画已构建。');
