import type { Page } from '@playwright/test';

/**
 * An invented library of 39 books for the box-set tests (README "Reading"): five series, four
 * kinds of standalone book, two books with neither, across three age ranges. Every title, series
 * and colour is made up. With the two books the library test publishes, the shelf holds 41.
 *
 * `seedLibrary` puts them on the emulator's shelf the way the other tests seed it: the pages go up
 * through the page Worker's owner route (scripts/dev-pages.ts, into its stand-in Drive) with the
 * owner's own ID token, and books/{id} is written to the Firestore emulator as its admin.
 */

export interface InventedBook {
  id: string;
  title: string;
  cloth: string;
  series?: string;
  seriesOrder?: number;
  kind?: string;
  ages?: string;
  /** Part of the small library, seeded first. */
  small?: boolean;
}

const series = (name: string, ages: string, kind: string, cloths: string[], titles: string[], small = false): InventedBook[] =>
  titles.map((title, i) => ({ id: slug(title), title, cloth: cloths[i % cloths.length]!, series: name, seriesOrder: i + 1, ages, kind, small }));

const standalone = (kind: string | undefined, ages: string | undefined, cloths: string[], titles: string[], small = false): InventedBook[] =>
  titles.map((title, i) => ({ id: slug(title), title, cloth: cloths[i % cloths.length]!, ...(kind ? { kind } : {}), ...(ages ? { ages } : {}), small }));

function slug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
}

export const LIBRARY: InventedBook[] = [
  ...series('Little Kettle', '0-3', 'Bedtime verse', ['#56708f', '#4f5d75', '#5a7fa3'], ['Little Kettle Sings', 'Little Kettle and the Rain', 'Little Kettle Says Goodnight'], true),
  ...series('Moss the Badger', '4-7', 'Adventure', ['#7d5a44', '#8c6a4f', '#6e4f3a'], ['Moss the Badger', 'Moss and the Muddy Lane', 'Moss Finds a Feather', 'Moss Under the Hill', 'Moss and the Lost Bell', 'Moss Goes Home']),
  ...series('The Brass Kite', '4-7', 'Adventure', ['#b5835a', '#a87447'], ['The Brass Kite', 'The Brass Kite Over the Sea', 'The Brass Kite and the Storm', 'The Brass Kite Comes Down', 'The Brass Kite in Winter']),
  ...series('Juniper Hops', '2-5', 'Everyday', ['#6f7f4f', '#7f8f5a'], ['Juniper Hops', 'Juniper Hops to School', 'Juniper Hops in the Snow', 'Juniper Hops Along']),
  ...series('Captain Puddle', '2-5', 'Everyday', ['#3d6f7a', '#4b7f8a'], ['Captain Puddle', 'Captain Puddle Sets Sail', 'Captain Puddle and the Duck']),
  ...standalone('Bedtime verse', '0-3', ['#4f5d75', '#5f6f8a'], ['Hush, Little Owl', 'The Sleepy Stars'], true),
  ...standalone('Bedtime verse', '0-3', ['#4f5d75', '#5f6f8a'], ['Ten Soft Blankets', 'Moon Over the Barn', 'Night Train Lullaby']),
  ...standalone('Counting', '0-3', ['#c98a3a', '#b8703a'], ['One Red Wagon'], true),
  ...standalone('Counting', '0-3', ['#c98a3a', '#b8703a'], ['Five Fat Pumpkins', 'Count the Clouds', 'Twelve Busy Bees']),
  ...standalone('Non-fiction', '4-7', ['#5f7a6e', '#6a8a7c'], ['How Snails Sleep', 'Diggers at Work', 'Inside a Seed', 'Where Rivers Go']),
  ...standalone('Adventure', '4-7', ['#8c4f4a', '#9a5a50'], ['The Teacup Whale', 'Over the Wall', 'The Night Ferry']),
  ...standalone(undefined, undefined, ['#9a6b78'], ['A Box of Odd Socks', 'The Very Long Afternoon']),
];

/** The covers and pages, drawn in the browser: the cloth, a soft shape and the title; no real content. */
async function drawPages(page: Page, books: InventedBook[]): Promise<{ covers: Record<string, string>; inner: string[] }> {
  return page.evaluate((list) => {
    const S = 600;
    const canvas = document.createElement('canvas');
    canvas.width = S;
    canvas.height = S;
    const g = canvas.getContext('2d')!;
    const shot = () => canvas.toDataURL('image/webp', 0.8).split(',')[1]!;
    const wrap = (text: string, max: number) => {
      const lines: string[] = [];
      let line = '';
      for (const word of text.split(' ')) {
        const next = line ? `${line} ${word}` : word;
        if (g.measureText(next).width > max && line) {
          lines.push(line);
          line = word;
        } else line = next;
      }
      return [...lines, line];
    };
    const covers: Record<string, string> = {};
    for (const b of list) {
      g.fillStyle = b.cloth;
      g.fillRect(0, 0, S, S);
      g.fillStyle = 'rgba(255, 240, 215, 0.28)';
      g.beginPath();
      g.ellipse(S * 0.3, S * 1.02, S * 0.55, S * 0.3, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(0, 0, 0, 0.16)';
      g.beginPath();
      g.ellipse(S * 0.85, S * 1.05, S * 0.5, S * 0.26, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(255, 240, 215, 0.35)';
      g.beginPath();
      g.arc(S * 0.68, S * 0.58, S * 0.13, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#fbf3e2';
      g.font = `600 ${S * 0.085}px Georgia, serif`;
      g.textAlign = 'center';
      wrap(b.title, S * 0.8).forEach((l, i) => g.fillText(l, S / 2, S * 0.2 + i * S * 0.1));
      covers[b.id] = shot();
    }
    const inner: string[] = [];
    for (let n = 1; n <= 5; n++) {
      g.fillStyle = n === 5 ? '#e9dcc6' : '#fbf6ec';
      g.fillRect(0, 0, S, S);
      g.fillStyle = 'rgba(120, 150, 130, 0.35)';
      g.beginPath();
      g.ellipse(S * (0.3 + 0.1 * (n % 3)), S * 0.55, S * 0.3, S * 0.2, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#5a4636';
      g.font = `italic ${S * 0.05}px Georgia, serif`;
      g.textAlign = 'center';
      g.fillText(n === 5 ? 'The end' : `An invented page ${n}`, S / 2, S * 0.88);
      inner.push(shot());
    }
    return { covers, inner };
  }, books);
}

const str = (s: string) => ({ stringValue: s });

/**
 * Seeds the books after any already on the shelf: their pages through the page Worker (as the
 * owner signed in on `page`), then books/{id} in the Firestore emulator.
 */
export async function seedLibrary(page: Page, books: InventedBook[], { firestore, project, pages, firstOrder }: { firestore: string; project: string; pages: string; firstOrder: number }): Promise<void> {
  const token = await page.evaluate(() => window.__testIdToken!());
  const { covers, inner } = await drawPages(page, books);
  const version = 'seed1';
  const upload = async (bookId: string, n: number, b64: string): Promise<string> => {
    const res = await fetch(`${pages}/owner/books/${bookId}/pages/${n}?edition=${version}`, { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'image/webp' }, body: Buffer.from(b64, 'base64') });
    if (!res.ok) throw new Error(`upload ${bookId}/${n}: ${res.status} ${await res.text()}`);
    return ((await res.json()) as { id: string }).id;
  };
  const queue = books.map((b, i) => ({ b, order: firstOrder + i }));
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const { b, order } = next;
        const files: string[] = [];
        files.push(await upload(b.id, 0, covers[b.id]!));
        for (let n = 0; n < inner.length; n++) files.push(await upload(b.id, n + 1, inner[n]!));
        const fields: Record<string, unknown> = {
          title: str(b.title),
          cloth: str(b.cloth),
          order: { integerValue: String(order) },
          edition: { mapValue: { fields: { version: str(version), files: { arrayValue: { values: files.map(str) } }, published: { timestampValue: new Date(Date.UTC(2026, 0, 1) + order * 60_000).toISOString() }, source: str('seed') } } },
          ...(b.series ? { series: str(b.series) } : {}),
          ...(b.seriesOrder !== undefined ? { seriesOrder: { integerValue: String(b.seriesOrder) } } : {}),
          ...(b.kind ? { kind: str(b.kind) } : {}),
          ...(b.ages ? { ages: str(b.ages) } : {}),
        };
        const res = await fetch(`${firestore}/v1/projects/${project}/databases/(default)/documents/books/${b.id}`, {
          method: 'PATCH',
          headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
          body: JSON.stringify({ fields }),
        });
        if (!res.ok) throw new Error(`writing ${b.id}: ${res.status} ${await res.text()}`);
      }
    }),
  );
}
