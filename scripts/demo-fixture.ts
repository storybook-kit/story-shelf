#!/usr/bin/env bun
/**
 * Writes the browser tests' sample library: two invented books, drawn by e2e/make-book.ts, bundled
 * by demo-bundle.ts into e2e/fixtures/demo. The tests read it in place of demo/ (playwright.config.ts
 * sets STORY_SHELF_DEMO_DIR). Run it again after changing make-book.ts or the bundle format, and
 * commit the result; the tests themselves need neither pdftoppm nor cwebp.
 *
 *   bun scripts/demo-fixture.ts
 *
 * - "The Slowest Snail in the Whole Orchard": the longest title, in two art editions (pencil first).
 * - "Otter Counts the Stars": one edition, whose second spread (pages 3 and 4) is night-time.
 */
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { makeBook } from '../e2e/make-book';

const ROOT = resolve(import.meta.dir, '..');
const OUT = resolve(ROOT, 'e2e/fixtures/demo');

type Edition = { id: string; label: string; rank: number; hue: [number, number, number] };
type Book = { id: string; title: string; cloth: string; order: number; spreads: number; night?: number; editions: Edition[] };

const BOOKS: Book[] = [
  {
    id: 'the-slowest-snail',
    title: 'The Slowest Snail in the Whole Orchard',
    cloth: '#4f6b3a',
    order: 1,
    spreads: 4,
    editions: [
      { id: 'pencil', label: 'Pencil edition', rank: 1, hue: [0.45, 0.6, 0.35] },
      { id: 'paint', label: 'Paint edition', rank: 2, hue: [0.85, 0.55, 0.3] },
    ],
  },
  {
    id: 'otter-counts-the-stars',
    title: 'Otter Counts the Stars',
    cloth: '#3d5a80',
    order: 2,
    spreads: 3,
    night: 2,
    editions: [{ id: 'watercolour', label: 'Watercolour edition', rank: 1, hue: [0.35, 0.5, 0.7] }],
  },
];

function run(cmd: string[]): void {
  const p = Bun.spawnSync(cmd, { cwd: ROOT, env: { ...process.env, STORY_SHELF_DEMO_DIR: OUT }, stdout: 'inherit', stderr: 'inherit' });
  if (p.exitCode !== 0) {
    console.error(`demo-fixture: ${cmd.slice(0, 3).join(' ')} failed`);
    process.exit(2);
  }
}

rmSync(OUT, { recursive: true, force: true });
const work = mkdtempSync(join(tmpdir(), 'demo-fixture-'));
try {
  for (const book of BOOKS) {
    for (const ed of book.editions) {
      const pdf = join(work, `${book.id}-${ed.id}.pdf`);
      writeFileSync(pdf, await makeBook(book.title, book.spreads, ed.hue, { night: book.night }));
      run([
        'bun', 'scripts/demo-bundle.ts', 'add', '--invented',
        '--book', book.id, '--title', book.title, '--edition', ed.id, '--label', ed.label,
        '--cloth', book.cloth, '--shelf-order', String(book.order), '--edition-rank', String(ed.rank),
        '--pdf', pdf,
      ]);
    }
  }
  cpSync(resolve(ROOT, 'demo/_headers'), join(OUT, '_headers'));
  run(['bun', 'scripts/demo-bundle.ts', 'shelf']);
} finally {
  rmSync(work, { recursive: true, force: true });
}
console.log(`fixture sample library in ${OUT}`);
