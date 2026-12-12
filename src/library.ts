import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc, type Timestamp } from 'firebase/firestore';
import { cleanDays, type SpecialDay } from './eggs';
import { db } from './firebase';

/**
 * The library in Firestore. The rules (firestore.rules) decide what each person can read; this
 * module only asks. A reader gets their grant (access/{email}) and then each granted book by id.
 */

export interface Edition {
  version: string;
  /** Drive file ids of the page images, in reading order: cover, then left and right pages, then the back cover. */
  files: string[];
  published: Timestamp | Date;
  /** The PDF's file name, for the owners' reference. */
  source: string;
  /** Demo only: `files` are the page images' own URLs (sample bundles, or pages drawn in this tab), not Drive ids. */
  direct?: boolean;
  /** The art edition's id, for a book in more than one: the page Worker serves that edition's pages. */
  art?: string;
}

/**
 * One of a book's art editions, for a book that comes in more than one. In Firestore a book keeps
 * them as `editions`, a list of { id, label, version, files, published, source }, written by the
 * publish script (scripts/publish.ts); `edition` is then the one that leads.
 */
export interface ArtEdition {
  id: string;
  label: string;
  edition: Edition;
}

export interface Book {
  id: string;
  title: string;
  cloth: string;
  order: number;
  edition: Edition | null;
  /** The book's art editions, when it has more than one; `edition` is the one showing. */
  editions?: ArtEdition[];
  /** Days the book marks every year with a note on its cover (src/eggs.ts), set by an owner. */
  days?: SpecialDay[];
  /** The series the book belongs to, such as "The Lantern Fox": its box set on a large shelf (src/boxes.ts). */
  series?: string;
  /** Where the book comes in its series: 1, 2, 3 and so on. */
  seriesOrder?: number;
  /** What kind of book it is, such as "Bedtime verse": the box a book without a series goes into. */
  kind?: string;
  /** The ages it is for, such as "0-3" or "4-7": the age chips filter by it. */
  ages?: string;
}

/** The limits on a book's shelf fields; firestore.rules and scripts/publish.ts check the same. */
export const FIELD_MAX = { series: 60, kind: 40, ages: 10 } as const;

/** A shelf field's text, trimmed, or undefined when it is empty, too long or not text. */
export function cleanText(v: unknown, max: number): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t && t.length <= max ? t : undefined;
}

/** A book's series, number in it, kind and ages, only those set and valid. */
export function shelfFields(d: Record<string, unknown>): Pick<Book, 'series' | 'seriesOrder' | 'kind' | 'ages'> {
  const series = cleanText(d.series, FIELD_MAX.series);
  const kind = cleanText(d.kind, FIELD_MAX.kind);
  const ages = cleanText(d.ages, FIELD_MAX.ages);
  const seriesOrder = typeof d.seriesOrder === 'number' && Number.isFinite(d.seriesOrder) ? d.seriesOrder : undefined;
  return {
    ...(series ? { series } : {}),
    ...(seriesOrder !== undefined ? { seriesOrder } : {}),
    ...(kind ? { kind } : {}),
    ...(ages ? { ages } : {}),
  };
}

export interface Grant {
  email: string;
  name?: string;
  books: string[];
}

export interface Shelf {
  owner: boolean;
  books: Book[];
}

function artEditions(raw: unknown): ArtEdition[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((r: Record<string, unknown> | null) => {
    if (!r || typeof r.id !== 'string' || typeof r.version !== 'string' || !Array.isArray(r.files)) return [];
    const { id, label, ...edition } = r;
    return [{ id, label: typeof label === 'string' ? label : id, edition: { ...(edition as unknown as Edition), art: id } }];
  });
}

const toBook = (id: string, d: Record<string, unknown>): Book => {
  const days = cleanDays(d.days);
  const editions = artEditions(d.editions);
  const given = (d.edition as Edition | null | undefined) ?? null;
  // The leading edition is one of the art editions, so it carries its id.
  const edition = (given && editions.find((e) => e.edition.version === given.version)?.edition) ?? given;
  return {
    id,
    title: String(d.title ?? id),
    cloth: typeof d.cloth === 'string' ? d.cloth : '#6b4f3a',
    order: typeof d.order === 'number' ? d.order : 0,
    edition,
    ...(editions.length > 1 ? { editions } : {}),
    ...(days.length ? { days } : {}),
    ...shelfFields(d),
  };
};

const byOrder = (a: Book, b: Book) => a.order - b.order || a.title.localeCompare(b.title);

async function isOwner(): Promise<boolean> {
  try {
    return (await getDoc(doc(db, 'meta/access'))).exists();
  } catch {
    return false;
  }
}

export async function loadShelf(email: string): Promise<Shelf> {
  if (await isOwner()) {
    const snap = await getDocs(collection(db, 'books'));
    return { owner: true, books: snap.docs.map((d) => toBook(d.id, d.data())).sort(byOrder) };
  }
  const grant = await getDoc(doc(db, 'access', email)).catch(() => null);
  const ids = grant?.exists() ? ((grant.data().books as string[] | undefined) ?? []) : [];
  const books = await Promise.all(
    ids.map(async (id) => {
      const snap = await getDoc(doc(db, 'books', id)).catch(() => null);
      return snap?.exists() ? toBook(snap.id, snap.data()) : null;
    }),
  );
  return { owner: false, books: books.filter((b): b is Book => b !== null).sort(byOrder) };
}

// Owners only below; the rules refuse anyone else.

const stored = ({ art: _art, direct: _direct, ...e }: Edition) => e;

export async function saveBook(book: Book): Promise<void> {
  const days = cleanDays(book.days);
  const editions = book.editions?.map((a) => ({ id: a.id, label: a.label, ...stored(a.edition) }));
  await setDoc(doc(db, 'books', book.id), {
    title: book.title,
    cloth: book.cloth,
    order: book.order,
    edition: book.edition && stored(book.edition),
    ...(editions?.length ? { editions } : {}),
    ...(days.length ? { days } : {}),
    ...shelfFields(book as unknown as Record<string, unknown>),
  });
}

export async function deleteBook(id: string, grants: Grant[]): Promise<void> {
  await Promise.all(grants.filter((g) => g.books.includes(id)).map((g) => saveGrant({ ...g, books: g.books.filter((b) => b !== id) })));
  await deleteDoc(doc(db, 'books', id));
}

export async function listGrants(): Promise<Grant[]> {
  const snap = await getDocs(collection(db, 'access'));
  return snap.docs.map((d) => ({ email: d.id, books: (d.data().books as string[]) ?? [], ...(d.data().name ? { name: String(d.data().name) } : {}) })).sort((a, b) => (a.name ?? a.email).localeCompare(b.name ?? b.email));
}

export async function saveGrant(grant: Grant): Promise<void> {
  const email = grant.email.trim().toLowerCase();
  await setDoc(doc(db, 'access', email), { books: grant.books, ...(grant.name?.trim() ? { name: grant.name.trim() } : {}) });
}

export async function removeGrant(email: string): Promise<void> {
  await deleteDoc(doc(db, 'access', email));
}

export async function loadOwners(): Promise<string[]> {
  const snap = await getDoc(doc(db, 'meta/access'));
  return (snap.data()?.owners as string[] | undefined) ?? [];
}

export async function saveOwners(owners: string[]): Promise<void> {
  await updateDoc(doc(db, 'meta/access'), { owners: [...new Set(owners.map((o) => o.trim().toLowerCase()).filter(Boolean))] });
}

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A book id from its title: lowercase words joined by hyphens, as the rules allow. */
export function bookIdFrom(title: string, taken: string[]): string {
  const base =
    title
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 34) || 'book';
  let id = base;
  for (let i = 2; taken.includes(id); i++) id = `${base}-${i}`;
  return id;
}
