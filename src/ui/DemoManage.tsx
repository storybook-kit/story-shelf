import { useRef, useState } from 'react';
import { bookIdFrom, type Book } from '../library';
import { drawPdfHere, type Progress } from '../publish';
import { shapeFields } from '../shape';
import { CLOTHS } from './color';

/**
 * Manage, in the sample library: the same steps an owner takes, with nothing leaving the device.
 * "Add a book" draws the PDF into pages in this tab, as publishing does, and puts it on this
 * visitor's shelf until they leave. Drive and sharing are shown and explained, not reachable.
 */

const LOCAL = 'here-';

/** Frees the page images a book drawn in this tab holds. */
function forget(book: Book | null | undefined) {
  if (book?.edition?.direct) for (const u of book.edition.files) if (u.startsWith('blob:')) URL.revokeObjectURL(u);
}

interface Props {
  books: Book[];
  onClose: () => void;
  onAdd: (book: Book) => void;
  onRemove: (id: string) => void;
}

export function DemoManage({ books, onClose, onAdd, onRemove }: Props) {
  const file = useRef<HTMLInputElement>(null);
  const replacing = useRef<Book | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const draw = async (f: File) => {
    const into = replacing.current;
    replacing.current = null;
    try {
      const { title, pages, aspect } = await drawPdfHere(f, setProgress);
      if (pages.length < 2) throw new Error('the PDF has fewer than two pages');
      const id = into?.id ?? `${LOCAL}${bookIdFrom(title, books.filter((b) => b.id.startsWith(LOCAL)).map((b) => b.id.slice(LOCAL.length)))}`;
      onAdd({
        id,
        title: into?.title ?? title,
        cloth: into?.cloth ?? CLOTHS[books.length % CLOTHS.length]!,
        order: into?.order ?? books.length + 1,
        edition: { version: `${id}/${Date.now().toString(36)}`, files: pages, published: new Date(), source: f.name.slice(0, 200), direct: true, ...shapeFields(aspect, undefined) },
      });
      forget(into);
      setToast(`${into?.title ?? title} is on this shelf, in this tab only`);
    } catch (e) {
      setToast(`That PDF could not be drawn: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setProgress(null);
    }
  };

  const pick = (book: Book | null) => {
    replacing.current = book;
    if (file.current) file.current.value = '';
    file.current?.click();
  };

  return (
    <div className="sheet-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <section className="sheet" role="dialog" aria-modal="true" aria-label="Manage the sample library">
        <div className="sheet-head">
          <h2>Manage the library</h2>
          <button className="quiet-button" onClick={onClose}>
            Close
          </button>
        </div>
        <p className="hint">This is the sample library. Try adding a book: the PDF is drawn into pages right here, nothing is uploaded, and it is gone when you leave.</p>

        <h3>Drive</h3>
        <p className="hint">In a family's library, pages are kept in a folder in the owner's Google Drive that only that account can open. Nothing is shared from Drive; readers see pages through this app after signing in.</p>
        <button className="quiet-button" disabled title="Not in the sample library">
          Connect Google Drive
        </button>

        <h3>Books</h3>
        <p className="hint">A book comes from its digital-edition PDF: a square cover, two-page spreads, a square back cover. Spreads are cut into pages.</p>
        {books.map((b) => {
          const mine = b.id.startsWith(LOCAL);
          return (
            <div className="row-card" key={b.id}>
              <div className="line">
                <span className="swatch" style={{ background: b.cloth }} />
                <div className="grow">
                  <div style={{ fontWeight: 600 }}>{b.title}</div>
                  <div className="muted">
                    {b.edition?.files.length ?? 0} pages
                    {b.editions ? `, ${b.editions.length} art editions` : ''}
                    {mine ? ', added in this tab' : ', a sample book'}
                  </div>
                </div>
              </div>
              {mine && (
                <div className="line" style={{ marginTop: 6 }}>
                  <button className="link-button" onClick={() => pick(b)} disabled={!!progress}>
                    Replace with a new PDF
                  </button>
                  <button
                    className="link-button"
                    onClick={() => {
                      forget(b);
                      onRemove(b.id);
                    }}
                    disabled={!!progress}
                  >
                    Remove
                  </button>
                </div>
              )}
            </div>
          );
        })}
        <input ref={file} type="file" accept="application/pdf" hidden onChange={(e) => e.target.files?.[0] && void draw(e.target.files[0])} />
        {progress ? (
          <div className="row-card">
            <div className="muted">
              {progress.stage === 'reading' ? 'Opening the PDF' : 'Drawing pages'} {progress.total > 1 ? `(${progress.done} of ${progress.total})` : ''}
            </div>
            <div className="progress">
              <span style={{ width: `${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%` }} />
            </div>
          </div>
        ) : (
          <div className="line">
            <button className="quiet-button" onClick={() => pick(null)}>
              Add a book
            </button>
            <button className="quiet-button" disabled title="Not in the sample library">
              Add from Drive
            </button>
          </div>
        )}

        <h3>Who can read</h3>
        <p className="hint">
          An owner shares each book with a relative's Google address. That person signs in and sees only the books turned on for them; the database's security rules and the page server refuse everything else, whatever the screen shows.
        </p>
        <div className="row-card" style={{ display: 'grid', gap: 10 }}>
          <div style={{ fontWeight: 600 }}>Share with someone</div>
          <input className="field" type="email" placeholder="Their email address" aria-label="Email address" disabled />
          <div className="muted">Sharing needs a family library to share from.</div>
        </div>
      </section>
      {toast && (
        <div className="toast" role="status" onAnimationEnd={() => setTimeout(() => setToast(null), 3000)}>
          {toast}
        </div>
      )}
    </div>
  );
}
