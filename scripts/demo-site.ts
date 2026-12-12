#!/usr/bin/env bun
/**
 * Builds the demo-only site: the sample library alone, with the sample books beside it, for a
 * static host at a project path. GitHub Pages serves it at /story-shelf/ (.github/workflows/pages.yml).
 *
 *   bun scripts/demo-site.ts [--base /story-shelf/] [--out dist-demo]
 *
 * No sign-in, Firebase or page Worker: the build is given no Firebase or Worker setting (no VITE_*
 * variable but its own, and no .env file), and the app built with VITE_DEMO_ONLY creates no Firebase.
 * Every bundle passes `demo-bundle.ts shelf` first, since everything in demo/ is published.
 * STORY_SHELF_DEMO_DIR builds it from another folder of bundles (the browser tests' fixture).
 */
import { cpSync, rmSync } from 'node:fs';
import { basename, resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '..');
/** demo/, or the folder STORY_SHELF_DEMO_DIR names (the browser tests' fixture). */
const DEMO = process.env.STORY_SHELF_DEMO_DIR ? resolve(process.env.STORY_SHELF_DEMO_DIR) : resolve(ROOT, 'demo');

function fail(msg: string): never {
  console.error(`demo-site: ${msg}`);
  process.exit(2);
}

function option(name: string, fallback: string): string {
  const args = process.argv.slice(2);
  const i = args.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const value = args[i + 1];
  if (!value || value.startsWith('--')) fail(`--${name} needs a value`);
  return value;
}

function run(cmd: string[], env?: Record<string, string | undefined>): void {
  const p = Bun.spawnSync(cmd, { cwd: ROOT, env, stdout: 'inherit', stderr: 'inherit' });
  if (p.exitCode !== 0) fail(`${cmd.slice(0, 3).join(' ')} failed`);
}

const base = option('base', '/story-shelf/');
if (!/^\/([a-z0-9-]+\/)*$/.test(base)) fail('--base is a path that starts and ends with /, such as /story-shelf/');
const out = resolve(ROOT, option('out', 'dist-demo'));

run(['bun', 'scripts/demo-bundle.ts', 'shelf']);

const env: Record<string, string | undefined> = {};
for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('VITE_')) env[k] = v;
Object.assign(env, { VITE_DEMO_ONLY: '1', VITE_DEMO_URL: `${base}demo`, STORY_SHELF_BASE: base });
run(['bunx', 'vite', 'build', '--outDir', out, '--emptyOutDir'], env);

rmSync(resolve(out, 'demo'), { recursive: true, force: true });
// _headers is the samples Worker's; a static host serves the files with its own headers.
cpSync(DEMO, resolve(out, 'demo'), { recursive: true, filter: (src) => basename(src) !== '_headers' });
console.log(`demo-only site in ${out}, for ${base}`);
