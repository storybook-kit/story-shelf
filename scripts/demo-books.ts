#!/usr/bin/env bun
/**
 * Draws the demo's invented books (scripts/demo-art/books.ts) and bundles them into demo/ with
 * demo-bundle.ts. Run it after changing a book or the drawing kit, look at the pages, and commit
 * demo/. It needs cwebp and Playwright's Chromium; neither the site's build nor the tests run it.
 *
 *   bun scripts/demo-books.ts [--only <book id>] [--sheets <folder>]
 *
 *   --only     draw one book again and leave the others as they are
 *   --sheets   also write one PNG per book with all its pages, for looking them over
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { BOOKS } from './demo-art/books';

const ROOT = resolve(import.meta.dir, '..');
const args = process.argv.slice(2);

function fail(msg: string): never {
  console.error(`demo-books: ${msg}`);
  process.exit(2);
}

function option(name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return undefined;
  const value = args[i + 1];
  if (!value || value.startsWith('--')) fail(`--${name} needs a value`);
  return value;
}

export const idOf = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function main(): Promise<void> {
  const only = option('only');
  const sheets = option('sheets');
  if (only && !BOOKS.some((b) => idOf(b.title) === only)) fail(`no book ${only}`);
  if (sheets) mkdirSync(sheets, { recursive: true });
  const font = readFileSync(join(ROOT, 'node_modules/@fontsource-variable/fraunces/files/fraunces-latin-wght-normal.woff2')).toString('base64');
  const html = (body: string) => `<style>@font-face{font-family:Fraunces;src:url(data:font/woff2;base64,${font});font-weight:100 900}body{margin:0;background:#33281f}svg{display:block}.sheet{display:flex;flex-wrap:wrap;gap:8px}</style>${body}`;
  const work = mkdtempSync(join(tmpdir(), 'demo-books-'));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const [i, book] of BOOKS.entries()) {
      const id = idOf(book.title);
      if (only && id !== only) continue;
      const dir = join(work, id);
      mkdirSync(dir);
      for (const [n, a] of book.art.entries()) {
        await page.setViewportSize({ width: a.w, height: 1600 });
        await page.setContent(html(`<svg width="${a.w}" height="1600">${a.svg}</svg>`));
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: join(dir, `${n}.png`) });
      }
      if (sheets) {
        await page.setViewportSize({ width: 1624, height: 400 });
        await page.setContent(html(`<div class="sheet">${book.art.map((a) => `<svg width="${a.w / 4}" height="400" viewBox="0 0 ${a.w} 1600">${a.svg}</svg>`).join('')}</div>`));
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: join(sheets, `${String(i + 1).padStart(2, '0')}-${id}.png`), fullPage: true });
      }
      const place = [...(book.series ? ['--series', book.series, '--series-order', String(book.seriesOrder)] : []), ...(book.kind ? ['--kind', book.kind] : []), '--ages', book.ages];
      const add = Bun.spawnSync(
        ['bun', 'scripts/demo-bundle.ts', 'add', '--invented', '--replace', '--book', id, '--title', book.title, '--edition', 'cut-paper', '--label', 'Cut paper', '--cloth', book.cloth, '--shelf-order', String(i + 1), ...place, '--images', dir],
        { cwd: ROOT, stdout: 'pipe', stderr: 'inherit' },
      );
      if (add.exitCode !== 0) fail(`${id} was not bundled`);
      console.log(add.stdout.toString().split('\n')[0]);
    }
  } finally {
    await browser.close();
    rmSync(work, { recursive: true, force: true });
  }
}

if (import.meta.main) await main();
