import { saveBook, type Book } from './library';
import { workerFetch } from './pages';
import { PAGE_PX, splitPlan } from './spread';

/**
 * Publishing a book from its digital-edition PDF, in the owner's browser: each PDF page is drawn
 * with pdf.js, a two-page spread is cut into its left and right pages, and every page goes to the
 * page Worker, which writes it to the owner's Drive. The book's edition switches to the new files
 * only once all of them are in, and the previous edition's files then go to Drive's bin.
 *
 * The digital editions are square pages: a single cover, two-page spreads, a single back cover.
 */

const UPLOADS_AT_ONCE = 3;

export interface Progress {
  stage: 'reading' | 'drawing' | 'uploading' | 'saving' | 'done';
  done: number;
  total: number;
}

export interface PdfInfo {
  title: string;
  pages: number;
}

async function pdfjs() {
  const lib = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  lib.GlobalWorkerOptions.workerSrc = worker.default;
  return lib;
}

export async function readPdfInfo(file: File): Promise<PdfInfo> {
  const lib = await pdfjs();
  const task = lib.getDocument({ data: await file.arrayBuffer() });
  const pdf = await task.promise;
  const meta = (await pdf.getMetadata().catch(() => null))?.info as { Title?: string } | undefined;
  const title = meta?.Title?.trim() || file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ');
  const pages = pdf.numPages;
  await task.destroy();
  return { title, pages };
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (webp) => {
        if (webp && webp.type === 'image/webp') return resolve(webp);
        // Safari draws WebP as PNG; JPEG keeps the size down there.
        canvas.toBlob((jpeg) => (jpeg ? resolve(jpeg) : reject(new Error('Could not encode a page'))), 'image/jpeg', 0.9);
      },
      'image/webp',
      0.86,
    );
  });
}

/** The PDF's pages drawn and cut into reading pages, as WebP (JPEG on Safari) blobs. */
export async function* renderPages(file: File, onPage: (done: number, total: number) => void): AsyncGenerator<Blob> {
  const lib = await pdfjs();
  const task = lib.getDocument({ data: await file.arrayBuffer() });
  const pdf = await task.promise;
  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: PAGE_PX / base.height });
      const full = document.createElement('canvas');
      full.width = Math.round(viewport.width);
      full.height = Math.round(viewport.height);
      await page.render({ canvas: full, viewport }).promise;
      for (const part of splitPlan(full.width, full.height)) {
        const out = document.createElement('canvas');
        out.width = Math.round(part.w);
        out.height = full.height;
        out.getContext('2d')!.drawImage(full, Math.round(part.x), 0, out.width, out.height, 0, 0, out.width, out.height);
        yield await toBlob(out);
      }
      page.cleanup();
      onPage(i, pdf.numPages);
    }
  } finally {
    await task.destroy();
  }
}

export async function publishPdf(book: Book, file: File, onProgress: (p: Progress) => void): Promise<Book> {
  const version = `e${Date.now().toString(36)}`;
  onProgress({ stage: 'reading', done: 0, total: 1 });
  const files: string[] = [];
  const uploads = new Set<Promise<void>>();
  let uploaded = 0;
  let drawn = 0;
  let failure: unknown = null;
  let pdfPage = 0;
  let pdfPages = 1;

  const report = () => onProgress({ stage: drawn > uploaded ? 'uploading' : 'drawing', done: pdfPage, total: pdfPages });

  for await (const blob of renderPages(file, (done, total) => ((pdfPage = done), (pdfPages = total), report()))) {
    if (failure) break;
    const n = drawn++;
    const p = workerFetch(`/owner/books/${book.id}/pages/${n}?edition=${version}`, { method: 'PUT', headers: { 'Content-Type': blob.type }, body: blob })
      .then((r) => r.json() as Promise<{ id: string }>)
      .then(({ id }) => {
        files[n] = id;
        uploaded++;
        report();
      })
      .catch((e: unknown) => {
        failure ??= e;
      })
      .finally(() => uploads.delete(p));
    uploads.add(p);
    if (uploads.size >= UPLOADS_AT_ONCE) await Promise.race(uploads);
  }
  await Promise.all(uploads);
  if (failure) {
    // The pages that did arrive are left out of every edition; trash them so Drive keeps no strays.
    await trash(files.filter(Boolean));
    throw failure;
  }

  onProgress({ stage: 'saving', done: pdfPages, total: pdfPages });
  // A PDF makes the book one edition again: every art edition's pages go to the bin with the old one.
  const previous = [...new Set([...(book.edition?.files ?? []), ...(book.editions ?? []).flatMap((a) => a.edition.files)])];
  const { editions: _replaced, ...rest } = book;
  const next: Book = { ...rest, edition: { version, files, published: new Date(), source: file.name.slice(0, 200) } };
  await saveBook(next);
  await trash(previous);
  onProgress({ stage: 'done', done: pdfPages, total: pdfPages });
  return next;
}

async function trash(files: string[]): Promise<void> {
  for (let i = 0; i < files.length; i += 400) {
    await workerFetch('/owner/trash', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ files: files.slice(i, i + 400) }) }).catch(() => {});
  }
}

/**
 * The demo's "Add a book": the PDF is drawn into pages in this tab only, the same way publishing
 * draws it, and nothing is uploaded. The pages are object URLs, gone when the tab is.
 */
export async function drawPdfHere(file: File, onProgress: (p: Progress) => void): Promise<{ title: string; pages: string[] }> {
  onProgress({ stage: 'reading', done: 0, total: 1 });
  const { title } = await readPdfInfo(file);
  const pages: string[] = [];
  for await (const blob of renderPages(file, (done, total) => onProgress({ stage: 'drawing', done, total }))) pages.push(URL.createObjectURL(blob));
  return { title, pages };
}
