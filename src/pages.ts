import { PAGES_URL } from './config';
import { auth } from './firebase';
import { originOf } from './images';
import type { Book } from './library';
import { ticketOf, type TvTicket } from './ticket';

/**
 * Page images from the page Worker, fetched with the reader's ID token and shown as object URLs.
 * Kept in memory for the session (a small LRU), and in the browser's own HTTP cache, which the
 * Worker marks private.
 */

const MAX = 48;
const urls = new Map<string, Promise<string>>();

export class PageError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

async function idToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new PageError('sign-in');
  return user.getIdToken();
}

export async function workerFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(`${PAGES_URL}${path}`, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${await idToken()}` } });
  if (!res.ok) {
    const { error } = (await res.json().catch(() => ({}))) as { error?: string };
    throw new PageError(error ?? `http-${res.status}`);
  }
  return res;
}

/** A ticket that lets a TV show the book's showing edition for a while; the Worker asks the rules each time. */
export async function tvTicket(book: Book): Promise<TvTicket> {
  const art = book.edition?.art;
  const r = await workerFetch(`/books/${book.id}/tv`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(art ? { art } : {}), signal: AbortSignal.timeout(15_000) });
  const ticket = ticketOf(await r.json().catch(() => null));
  if (!ticket) throw new PageError('ticket');
  return ticket;
}

/** Page `n` of the book's showing edition: a sample's own URL, or one fetched from the Worker. */
export function bookPageUrl(book: Book, n: number): Promise<string> {
  const e = book.edition;
  if (!e) return Promise.reject(new PageError('not-found'));
  if (e.direct) return e.files[n] ? Promise.resolve(e.files[n]) : Promise.reject(new PageError('not-found'));
  return pageUrl(book.id, e.version, n, e.art);
}

/** An object URL for page `n` of the book's `version`; `art` names one of the book's art editions. */
export function pageUrl(bookId: string, version: string, n: number, art?: string): Promise<string> {
  const key = `${bookId}/${version}/${n}`;
  const hit = urls.get(key);
  if (hit) {
    urls.delete(key);
    urls.set(key, hit);
    return hit;
  }
  const p = workerFetch(`/books/${bookId}/pages/${n}?v=${encodeURIComponent(version)}${art ? `&e=${encodeURIComponent(art)}` : ''}`)
    .then((r) => r.blob())
    .then((b) => URL.createObjectURL(b));
  p.catch(() => urls.delete(key));
  urls.set(key, p);
  while (urls.size > MAX) {
    const [oldest, old] = urls.entries().next().value as [string, Promise<string>];
    urls.delete(oldest);
    old.then((u) => URL.revokeObjectURL(u)).catch(() => {});
  }
  return p;
}

const alsoForget: (() => void)[] = [];
/** For a module that keeps pictures made from pages (src/thumbs.ts): called when the pages are dropped. */
export const onForget = (drop: () => void): void => void alsoForget.push(drop);

/** Drop every page held in memory, and what was made from them (on sign-out). */
export function forgetPages(): void {
  for (const drop of alsoForget) drop();
  for (const p of urls.values()) p.then((u) => URL.revokeObjectURL(u)).catch(() => {});
  urls.clear();
}
