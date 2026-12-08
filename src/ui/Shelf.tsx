import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { STORAGE_PREFIX } from '../config';
import { findEgg, tapCounter } from '../eggs';
import type { Book } from '../library';
import { bookPageUrl } from '../pages';
import { inkFor } from './color';
import type { Origin } from './Lift';

interface Props {
  books: Book[];
  /** The book to stand face-out instead of spine-out: the one being read, or the newest. */
  featured: { book: Book; label: string } | null;
  /** The book currently off the shelf, whose place stays empty. */
  away: string | null;
  owner: boolean;
  onOpen: (book: Book, from: DOMRect, origin: Origin) => void;
  /** The books are hopping (a curiosity, src/eggs.ts). */
  hopping?: boolean;
  /** Someone drummed on a shelf board. */
  onDrum?: () => void;
}

const GAP = 3;

/** A spine's width from the book's page count, like a real book's thickness. */
export function spineWidth(book: Book): number {
  const pages = book.edition?.files.length ?? 24;
  return Math.round(Math.min(78, Math.max(42, 30 + pages * 0.36)));
}

const BLOOM_KEY = `${STORAGE_PREFIX}bloom`;

/** The plant on the top shelf. It sways when tapped, and flowers for someone who keeps at it. */
function Plant() {
  const [bloom, setBloom] = useState(() => localStorage.getItem(BLOOM_KEY) === '1');
  const [sway, setSway] = useState(false);
  const knock = useRef(tapCounter(3));
  return (
    <button
      className={`plant${sway ? ' sway' : ''}${bloom ? ' bloom' : ''}`}
      aria-label={bloom ? 'The plant, in flower' : 'The plant'}
      onClick={() => {
        setSway(true);
        if (!knock.current() || bloom) return;
        setBloom(true);
        localStorage.setItem(BLOOM_KEY, '1');
        findEgg('plant');
      }}
      onAnimationEnd={(e) => e.animationName === 'sway' && setSway(false)}
    >
      <svg width="64" height="96" viewBox="0 0 64 96" aria-hidden="true">
        <g className="leaves">
          {bloom && <path className="stem" d="M34 52 C36 40 40 30 44 16" stroke="#58704a" strokeWidth="2.2" fill="none" strokeLinecap="round" />}
          <path d="M32 58 C30 40 18 34 10 30 C20 30 30 38 32 50 C33 34 40 22 54 18 C44 26 36 38 34 58 Z" fill="#6f8a5a" />
          <path d="M32 60 C28 48 22 44 14 44 C22 48 28 54 30 62 Z" fill="#58704a" />
          <path d="M33 60 C38 46 46 42 56 42 C48 46 40 52 36 62 Z" fill="#7d9866" />
          {bloom && (
            <g className="flower">
              {[0, 72, 144, 216, 288].map((a) => (
                <ellipse key={a} cx="44" cy="9.5" rx="3.6" ry="5.6" fill="#e9a6ae" transform={`rotate(${a} 44 15)`} />
              ))}
              <circle cx="44" cy="15" r="3.2" fill="#d8b46a" />
            </g>
          )}
        </g>
        <path d="M14 62 h36 l-5 32 h-26 z" fill="#b8694a" />
        <rect x="12" y="58" width="40" height="7" rx="2" fill="#c97b59" />
      </svg>
    </button>
  );
}

/** A shelf board: four quick knocks on it set the books hopping. */
function Board({ onDrum }: { onDrum?: () => void }) {
  const knock = useRef(tapCounter(4, 1500));
  return <div className="board" onClick={() => knock.current() && onDrum?.()} />;
}

function Spine({ book, height, away, leaning, place, onOpen }: { book: Book; height: number; away: boolean; leaning: boolean; place: number; onOpen: Props['onOpen'] }) {
  const ref = useRef<HTMLButtonElement>(null);
  const ready = !!book.edition?.files.length;
  return (
    <button
      ref={ref}
      className={`spine${away ? ' away' : ''}${leaning ? ' leaning' : ''}`}
      data-book={book.id}
      style={{ '--cloth': book.cloth, '--spine-ink': inkFor(book.cloth), '--w': `${spineWidth(book)}px`, '--spine-h': `${height}px`, '--i': place } as React.CSSProperties}
      aria-label={ready ? `Open ${book.title}` : `${book.title}, not ready to read yet`}
      aria-disabled={!ready}
      onClick={() => ready && ref.current && onOpen(book, ref.current.getBoundingClientRect(), 'spine')}
    >
      <span className="band top" />
      <span className="title">{book.title}</span>
      <span className="band bottom" />
      {!ready && <span className="soon">soon</span>}
    </button>
  );
}

function FaceOut({ book, label, height, away, onOpen }: { book: Book; label: string; height: number; away: boolean; onOpen: Props['onOpen'] }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [cover, setCover] = useState<string | null>(null);
  useEffect(() => {
    if (!book.edition) return;
    let live = true;
    bookPageUrl(book, 0)
      .then((u) => live && setCover(u))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [book]);
  return (
    <button
      ref={ref}
      className={`faceout${away ? ' away' : ''}`}
      data-book-cover={book.id}
      style={{ '--cloth': book.cloth, '--spine-h': `${height}px` } as React.CSSProperties}
      aria-label={`Open ${book.title}`}
      onClick={() => {
        const el = ref.current?.querySelector('.cover');
        if (el) onOpen(book, el.getBoundingClientRect(), 'cover');
      }}
    >
      <span className="label">{label}</span>
      <span className="cover" style={cover ? { backgroundImage: `url(${cover})` } : undefined} />
    </button>
  );
}

/** Packs the spines into shelves as wide as the bookcase. */
function pack(books: Book[], width: number, firstRowTaken: number): Book[][] {
  const rows: Book[][] = [[]];
  let used = firstRowTaken;
  for (const b of books) {
    const w = spineWidth(b) + GAP;
    if (used + w > width && rows[rows.length - 1]!.length > 0) {
      rows.push([]);
      used = 0;
    }
    rows[rows.length - 1]!.push(b);
    used += w;
  }
  return rows;
}

export function Shelf({ books, featured: feature, away, owner, onOpen, hopping, onDrum }: Props) {
  const featured = feature?.book ?? null;
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const height = width < 520 ? 196 : width < 900 ? 236 : 270;
  const inner = width - (width < 520 ? 24 : 72);
  const faceW = featured ? height * 0.9 + 16 : 0;
  const plantW = 72;
  // The face-out book stands instead of its spine, not as well as it.
  const spines = books.filter((b) => b.id !== featured?.id);
  const spinesW = spines.reduce((s, b) => s + spineWidth(b) + GAP, 0);
  // The face-out book and the plant share the first shelf with the spines when they fit; otherwise
  // they get the top shelf to themselves.
  const together = spinesW + faceW + plantW <= inner;
  const rows = together || spines.length === 0 ? pack(spines, inner, faceW + plantW) : [[] as Book[], ...pack(spines, inner, 0)];
  // As wide as the books need, with room to breathe, up to the room's width.
  const used = Math.max(...rows.map((row, r) => row.reduce((s, b) => s + spineWidth(b) + GAP, r === 0 ? faceW + plantW : 0)));
  const caseWidth = Math.min(width, Math.max(Math.min(width, 560), used + (width < 520 ? 24 : 72) + 140));

  return (
    <div className="bookcase-wrap" ref={ref}>
    <div className={`bookcase${hopping ? ' hopping' : ''}`} style={{ width: caseWidth }}>
      {rows.map((row, r) => (
        <div className="shelf-row" key={r}>
          <div className={books.length === 0 ? 'shelf-back is-empty' : 'shelf-back'} style={{ '--spine-h': `${height}px` } as React.CSSProperties}>
            {r === 0 && <Plant />}
            {row.map((b, i) => (
              <Spine key={b.id} book={b} height={height} away={away === b.id} leaning={r === rows.length - 1 && i === row.length - 1 && row.length > 2} place={spines.indexOf(b)} onOpen={onOpen} />
            ))}
            {r === 0 && featured && <FaceOut book={featured} label={feature!.label} height={height} away={away === featured.id} onOpen={onOpen} />}
            {books.length === 0 && r === 0 && (
              <p className="empty-note">{owner ? 'The shelf is empty. Add a book from Manage.' : 'No books on your shelf yet. Ask whoever invited you to add this address.'}</p>
            )}
          </div>
          <Board onDrum={onDrum} />
        </div>
      ))}
    </div>
    </div>
  );
}
