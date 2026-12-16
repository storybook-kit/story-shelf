import { DEMO_URL } from './config';
import { DEMO_FORMAT, type DemoManifest, type DemoShelf } from './demo-format';
import { shelfFields, type ArtEdition, type Book, type Shelf } from './library';

/**
 * The demo: invented sample books anyone can open without signing in. They are static files on
 * their own origin (the samples Worker, samples/wrangler.toml, serving demo/); the demo never asks
 * Firestore or the page Worker for anything, so it reaches no family book.
 */

export const DEMO_PATH = '/sample';
export const DEMO_ON = !!DEMO_URL;

export const isDemoPath = (path = window.location.pathname) => DEMO_ON && (path === DEMO_PATH || path.startsWith(`${DEMO_PATH}/`));

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return (await res.json()) as T;
}

/** The sample shelf. A book whose bundle cannot be read is left off; the rest still show. */
export async function loadDemoShelf(): Promise<Shelf> {
  const shelf = await json<DemoShelf>(`${DEMO_URL}/shelf.json`, { cache: 'no-cache' });
  if (shelf.format !== DEMO_FORMAT) throw new Error(`demo shelf format ${shelf.format}`);
  const loaded = await Promise.allSettled(
    shelf.books.map(async (b): Promise<Book> => {
      const editions = await Promise.all(
        b.editions.map(async (e): Promise<ArtEdition> => {
          const dir = `${DEMO_URL}/${b.id}/${e.id}`;
          const v = `?v=${encodeURIComponent(e.version)}`;
          const m = await json<DemoManifest>(`${dir}/manifest.json${v}`);
          return { id: e.id, label: m.label, edition: { version: `${b.id}/${e.id}/${e.version}`, files: m.pages.map((p) => `${dir}/${p}${v}`), published: new Date(0), source: '', direct: true } };
        }),
      );
      return { id: b.id, title: b.title, cloth: b.cloth, order: b.order, ...shelfFields({ ...b }), edition: editions[0]?.edition ?? null, ...(editions.length > 1 ? { editions } : {}) };
    }),
  );
  const books: Book[] = [];
  loaded.forEach((r, i) => (r.status === 'fulfilled' ? books.push(r.value) : console.warn(`sample book ${shelf.books[i]?.id} left off:`, r.reason)));
  return { owner: false, books };
}
