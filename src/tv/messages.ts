import { isBox, MIN_ASPECT, type Box } from '../shape';

/**
 * What a reader's device and the TV page say to each other over Google Cast. The TV page can be
 * opened by any Cast device, and anything on the same network can send it messages, so a message
 * holds no words, names or addresses: only a ticket from the page Worker (which decides what it
 * opens), page numbers and shapes. What does not fit is ignored.
 */
export const NAMESPACE = 'urn:x-cast:story-shelf.book';

/** Where the book is open: a page, and a view of it when it is read panel by panel. */
export interface At {
  page: number;
  box?: Box;
}

export interface TvBook {
  ticket: string;
  /** Page count, covers included. */
  pages: number;
  /** A page's width over its height. */
  aspect: number;
  /** Read in the comics' room. */
  comic: boolean;
}

/** How long a ticket still opens pages, by the sender's clock: the two devices' clocks may differ. */
interface Lasting {
  lastsMs: number;
}

export type ToTv = ({ type: 'book'; at: At } & TvBook & Lasting) | { type: 'at'; at: At } | ({ type: 'ticket'; ticket: string } & Lasting);
/** The TV asks for a ticket when a page was refused or its ticket ran out. */
export type FromTv = { type: 'ticket' };

const within = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const whole = (v: unknown, lo: number, hi: number): v is number => within(v, lo, hi) && Number.isInteger(v);
const ticketOk = (v: unknown): v is string => typeof v === 'string' && /^[\w.~+/=-]{1,100000}$/.test(v);
/** Longer than any ticket the Worker gives. */
const LONGEST = 60 * 60_000;

function atOf(v: unknown): At | null {
  if (!v || typeof v !== 'object') return null;
  const { page, box } = v as Record<string, unknown>;
  if (!whole(page, 0, 999)) return null;
  if (box === undefined) return { page };
  return isBox(box) ? { page, box } : null;
}

/** A message for the TV, checked and with nothing but its own fields; null when it is anything else. */
export function toTv(data: unknown): ToTv | null {
  if (!data || typeof data !== 'object') return null;
  const m = data as Record<string, unknown>;
  if (m.type === 'ticket') return ticketOk(m.ticket) && within(m.lastsMs, 0, LONGEST) ? { type: 'ticket', ticket: m.ticket, lastsMs: m.lastsMs } : null;
  const at = atOf(m.at);
  if (!at) return null;
  if (m.type === 'at') return { type: 'at', at };
  if (m.type !== 'book' || !ticketOk(m.ticket) || !within(m.lastsMs, 0, LONGEST) || !whole(m.pages, 2, 999) || !within(m.aspect, MIN_ASPECT, 1) || at.page >= m.pages) return null;
  return { type: 'book', at, ticket: m.ticket, lastsMs: m.lastsMs, pages: m.pages, aspect: m.aspect, comic: m.comic === true };
}

/** One page of an open book on a screen this size, two pages side by side, with a little room around it. */
export function tvPage(aspect: number, width: number, height: number): { width: number; height: number } {
  const h = Math.floor(Math.min(height * 0.94, (width * 0.96) / 2 / aspect));
  return { width: Math.round(h * aspect), height: h };
}
