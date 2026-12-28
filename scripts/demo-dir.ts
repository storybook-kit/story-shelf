import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * The folder of demo bundles: demo/, or the folder STORY_SHELF_DEMO_DIR names (the browser tests'
 * fixture, e2e/fixtures/demo). A named folder must already exist unless `create` allows a new one, so
 * a mistyped path stops here instead of becoming an empty shelf or a 404 for every page.
 */
export function demoDir({ create = false }: { create?: boolean } = {}): string {
  const named = process.env.STORY_SHELF_DEMO_DIR;
  if (!named) return resolve(import.meta.dir, '..', 'demo');
  const dir = resolve(named);
  if (!create && !(existsSync(dir) && statSync(dir).isDirectory())) {
    console.error(`STORY_SHELF_DEMO_DIR names ${dir}, which is not a folder`);
    process.exit(2);
  }
  return dir;
}
