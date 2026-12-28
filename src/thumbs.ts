import { atATime, copySize, originOf } from './images';
import type { Book } from './library';
import { bookPageUrl, onForget } from './pages';

/**
 * Small copies of covers, made in the browser. The comics corner shows up to a score of covers at
 * once, and a page's full picture takes some 15 MB of memory while it is decoded: two are copied
 * at a time, and only the copies are kept.
 */

/** Wide enough for the largest cover on the comics rack, on a screen of three pixels to a point. */
const THUMB_PX = 720;
const thumbs = new Map<string, Promise<string>>();
const inTurn = atATime(2);
/** Counts sign-outs: a copy asked for before one is not made, or not kept, after it. */
let signedIn = 0;

const revoke = (url: string) => void (url.startsWith('blob:') && URL.revokeObjectURL(url));

async function copy(src: string): Promise<string> {
  const img = new Image();
  img.crossOrigin = originOf(src) ?? null;
  img.src = src;
  await img.decode();
  const canvas = document.createElement('canvas');
  Object.assign(canvas, copySize(img.naturalWidth, img.naturalHeight, THUMB_PX));
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  // The full picture is let go before the next one is decoded.
  img.src = '';
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.86));
  return blob ? URL.createObjectURL(blob) : src;
}

/** The book's cover, small. Asked for first is made first: the small rack asks for the comics that stand in front. */
export const coverThumb = (book: Book): Promise<string> => pageThumb(book, 0);

/** One of the book's pages, small. */
export function pageThumb(book: Book, n: number): Promise<string> {
  const key = `${book.id}/${book.edition?.version}/${n}`;
  const hit = thumbs.get(key);
  if (hit) return hit;
  const asked = signedIn;
  const p = inTurn(async () => {
    if (asked !== signedIn) throw new Error('signed out');
    const url = await copy(await bookPageUrl(book, n));
    if (asked === signedIn) return url;
    revoke(url);
    throw new Error('signed out');
  });
  p.catch(() => thumbs.get(key) === p && thumbs.delete(key));
  thumbs.set(key, p);
  return p;
}

// Dropped with the pages, on sign-out. A cover that could not be copied is the page's own URL, which goes with the page.
onForget(() => {
  signedIn++;
  for (const p of thumbs.values()) p.then(revoke).catch(() => {});
  thumbs.clear();
});
