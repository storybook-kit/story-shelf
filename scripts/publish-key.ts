import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

/**
 * Where scripts/publish.ts finds the publish key for a Worker: a file only its owner can read, in
 * ~/.config/story-shelf/ on the machine that publishes. The Worker holds only the key's SHA-256.
 */
export const publishKeyPath = (worker: string) => join(process.env.STORY_SHELF_KEYS ?? join(homedir(), '.config', 'story-shelf'), `${worker}.publish-key`);

export function writePublishKey(path: string, key: string): void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  writeFileSync(path, `${key}\n`, { mode: 0o600 });
  chmodSync(path, 0o600);
}
