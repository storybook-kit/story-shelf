#!/usr/bin/env bun
/**
 * Placeholder sample books for the demo until the written ones are in: the invented test books of
 * e2e/make-book.ts, one of them in two editions. `bun scripts/demo-placeholders.ts`
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { makeBook } from '../e2e/make-book';

// They stand after the painted samples, whose bundles (storybook-kit/sample-books) bring places 1 to 3.
const BOOKS = [
  { book: 'the-moon-kettle', title: 'The Moon Kettle', cloth: '#56708f', order: 4, spreads: 6, editions: [{ id: 'blue', label: 'Blue wash', hue: [0.34, 0.44, 0.56] as const }, { id: 'amber', label: 'Amber wash', hue: [0.71, 0.51, 0.35] as const }] },
  { book: 'a-hedgehog-goes-sailing', title: 'A Hedgehog Goes Sailing', cloth: '#5f7a6e', order: 5, spreads: 5, editions: [{ id: 'sage', label: 'Sage wash', hue: [0.37, 0.48, 0.43] as const }] },
  { book: 'how-clouds-are-made', title: 'How Clouds Are Made', cloth: '#9a6b78', order: 6, spreads: 4, editions: [{ id: 'rose', label: 'Rose wash', hue: [0.6, 0.42, 0.47] as const }] },
];

const work = mkdtempSync(join(tmpdir(), 'demo-placeholders-'));
const bundle = resolve(import.meta.dir, 'demo-bundle.ts');
try {
  for (const b of BOOKS) {
    for (const e of b.editions) {
      const pdf = join(work, `${b.book}-${e.id}.pdf`);
      writeFileSync(pdf, await makeBook(b.title, b.spreads, [...e.hue]));
      const p = Bun.spawnSync(['bun', bundle, 'add', '--invented', '--replace', '--book', b.book, '--title', b.title, '--edition', e.id, '--label', e.label, '--cloth', b.cloth, '--shelf-order', String(b.order), '--pdf', pdf], { stdout: 'inherit', stderr: 'inherit' });
      if (p.exitCode !== 0) process.exit(p.exitCode ?? 1);
    }
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
