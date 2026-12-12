/**
 * The samples Worker for local runs and browser tests: demo/ on its own origin, with the headers
 * demo/_headers gives it in production and a real 404 for anything missing. STORY_SHELF_DEMO_DIR
 * serves another folder of bundles instead.
 *
 *   bun scripts/dev-samples.ts            (port 8788)
 */
import { existsSync, statSync } from 'node:fs';
import { join, normalize, resolve } from 'node:path';

const PORT = Number(process.env.SAMPLES_PORT ?? 8788);
/** demo/, or the folder STORY_SHELF_DEMO_DIR names (the browser tests' fixture). */
const ROOT = process.env.STORY_SHELF_DEMO_DIR ? resolve(process.env.STORY_SHELF_DEMO_DIR) : resolve(import.meta.dir, '..', 'demo');
const HEADERS = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex' };

Bun.serve({
  port: PORT,
  hostname: '127.0.0.1',
  fetch(req) {
    const path = normalize(decodeURIComponent(new URL(req.url).pathname)).replace(/^(\.\.[/\\])+/, '');
    const file = join(ROOT, path);
    if (!file.startsWith(ROOT) || path.includes('_headers') || !existsSync(file) || statSync(file).isDirectory()) return new Response('Not found', { status: 404, headers: HEADERS });
    return new Response(Bun.file(file), { headers: HEADERS });
  },
});
console.log(`sample books on http://127.0.0.1:${PORT}`);
