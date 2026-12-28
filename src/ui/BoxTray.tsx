import { useEffect, useRef, useState } from 'react';
import { agesOf, type BoxSet } from '../boxes';
import type { Book } from '../library';
import { bookPageUrl } from '../pages';
import { inkFor } from './color';
import { pageAspect } from '../shape';
import { prefersReducedMotion } from './geometry';
import type { Origin } from './Lift';
import { Mark, openLabel } from './Mark';

interface Props {
  box: BoxSet;
  /** The book currently off the shelf, whose cover stays empty. */
  away: string | null;
  narrow: boolean;
  onOpen: (book: Book, from: DOMRect, origin: Origin) => void;
  onClose: () => void;
  /** To the same stories on the comics rack, when they are there. */
  onComics?: (from: { x: number; y: number }) => void;
}

/**
 * One cover in an open box's tray. Its image is fetched only once it scrolls near the tray's
 * window, so opening a box of twenty asks for the few covers in view, not all twenty.
 */
function TrayCover({ book, number, size, away, root, onOpen }: { book: Book; number: number | null; size: number; away: boolean; root: React.RefObject<HTMLDivElement | null>; onOpen: Props['onOpen'] }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [near, setNear] = useState(false);
  const [cover, setCover] = useState<string | null>(null);
  const ready = !!book.edition?.files.length;

  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), { root: root.current, rootMargin: `0px ${size}px` });
    io.observe(el);
    return () => io.disconnect();
  }, [near, root, size]);

  useEffect(() => {
    if (!near || !ready) return;
    let live = true;
    bookPageUrl(book, 0)
      .then((u) => live && setCover(u))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [near, ready, book]);

  return (
    <button
      ref={ref}
      className={`tray-book${away ? ' away' : ''}`}
      data-book-cover={book.id}
      style={{ '--cloth': book.cloth, '--spine-ink': inkFor(book.cloth), '--size': `${size}px`, '--aspect': pageAspect(book.edition) } as React.CSSProperties}
      aria-label={ready ? openLabel(book, number !== null ? `, book ${number}` : '') : `${book.title}, not ready to read yet`}
      aria-disabled={!ready}
      onClick={() => {
        const el = ref.current?.querySelector('.cover');
        if (ready && el) onOpen(book, el.getBoundingClientRect(), 'cover');
      }}
    >
      <span className="cover" style={cover ? { backgroundImage: `url(${cover})` } : undefined}>
        {!cover && <span className="cover-title">{book.title}</span>}
        {ready && <Mark book={book} />}
      </span>
      {number !== null && (
        <span className="tray-number" aria-hidden="true">
          {number}
        </span>
      )}
      {!ready && <span className="soon">soon</span>}
    </button>
  );
}

/** The tray under an open box: its covers in reading order, numbered for a series (by its number in the series, when it has one), scrolling sideways. */
export function BoxTray({ box, away, narrow, onOpen, onClose, onComics }: Props) {
  const ref = useRef<HTMLElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const count = box.books.length;
  const ages = agesOf(box.books);
  const size = narrow ? 104 : 140;

  // Opened, the tray comes into view and the first cover takes focus; Escape (in Library) or the
  // close button puts the box back and gives focus to it.
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    row.current?.querySelector<HTMLButtonElement>('.tray-book')?.focus({ preventScroll: true });
  }, []);

  return (
    <section className="tray" id="box-tray" ref={ref} aria-label={box.name}>
      <div className="tray-head">
        <h2>{box.name}</h2>
        <span className="tray-sub">
          {count} {count === 1 ? 'book' : 'books'}
          {ages.length > 0 && ` · ages ${ages.join(', ')}`}
        </span>
        {onComics && (
          <button
            className="quiet-button tray-comics"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              onComics({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
            }}
          >
            The comics
          </button>
        )}
        <button className="tray-close" aria-label="Put the box back" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="tray-row" ref={row}>
        {box.books.map((b, i) => (
          <TrayCover key={b.id} book={b} number={box.type === 'series' ? (b.seriesOrder ?? i + 1) : null} size={size} away={away === b.id} root={row} onOpen={onOpen} />
        ))}
      </div>
    </section>
  );
}
