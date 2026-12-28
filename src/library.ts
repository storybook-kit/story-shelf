import { collection, deleteDoc, deleteField, doc, getDoc, getDocs, setDoc, updateDoc, type Timestamp } from 'firebase/firestore';
import { cleanText, FIELD_MAX, shelfFields } from './boxes';
import { cleanDays, type SpecialDay } from './eggs';
import { db } from './firebase';
import type { Box, Panels } from './shape';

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
  /** The pages' width over their height, for a book with tall pages; square when left out (src/shape.ts). */
  aspect?: number;
  /** The views of a page to show one at a time, by page index: each four numbers x, y, width, height, as fractions of the page. */
  panels?: Panels;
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

export interface Volume {
  number: number;
  name: string;
  /** #rrggbb */
  colour: string;
}

export interface BoxArt {
  /** Page index, the cover being 0. */
  page: number;
  /** Fractions of the page: x, y, width, height. */
  view: Box;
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
  /** The series' name where space is tight, such as "Lantern Fox". */
  seriesShort?: string;
  /** The part of its series the book belongs to: comics stand together by it. */
  volume?: Volume;
  /** The part of one of its pages that goes on the front of its series' box. */
  boxArt?: BoxArt;
  /** Where the book comes in its series: 1, 2, 3 and so on. */
  seriesOrder?: number;
  /** What kind of book it is, such as "Bedtime verse": the box a book without a series goes into. */
  kind?: string;
  /** The ages it is for, such as "0-3" or "4-7": the age chips filter by it. */
  ages?: string;
  /** The id of the book that tells the same story another way: a storybook's comic, or a comic's storybook. */
  alsoAs?: string;
  /** Whether an owner has still to approve these pages (`draft`) or has (`final`); most books have neither. New pages make a final book a draft. */
  status?: 'draft' | 'final';
}

export { cleanText, FIELD_MAX, shelfFields };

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

/** Takes a book off the shelf, out of every grant, and out of the books that name it as their other telling. */
export async function deleteBook(id: string, grants: Grant[], books: Book[]): Promise<void> {
  await Promise.all(grants.filter((g) => g.books.includes(id)).map((g) => saveGrant({ ...g, books: g.books.filter((b) => b !== id) })));
  await Promise.all(books.filter((b) => b.alsoAs === id).map((b) => updateDoc(doc(db, 'books', b.id), { alsoAs: deleteField() })));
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
