import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { plainItems, type BoxSet, type PlainItem } from '../boxes';
import { STORAGE_PREFIX } from '../config';
import { findEgg, tapCounter } from '../eggs';
import type { Book } from '../library';
import { bookPageUrl } from '../pages';
import { pageThumb } from '../thumbs';
import { pageAspect } from '../shape';
import { BoxTray } from './BoxTray';
import { inkFor } from './color';
import type { Origin } from './Lift';
import { Mark, openLabel } from './Mark';

interface Props {
  books: Book[];
  /** The book to stand face-out instead of spine-out: the one being read, or the newest. */
  featured: { book: Book; label: string } | null;
  /** The book currently off the shelf, whose place stays empty. */
  away: string | null;
  owner: boolean;
  /** There are comics on the rack, so an empty shelf is not an empty library. */
  comics?: boolean;
  onOpen: (book: Book, from: DOMRect, origin: Origin) => void;
  /** The books are hopping (a curiosity, src/eggs.ts). */
  hopping?: boolean;
  /** Someone drummed on a shelf board. */
  onDrum?: () => void;
  /** A large library's box sets (src/boxes.ts), already filtered by age; null for a plain shelf. */
  boxes?: BoxSet[] | null;
  /** The favourites box on the top shelf; shown only when it holds a book. */
  favourites?: BoxSet | null;
  /** The box whose tray is open. */
  openBox?: string | null;
  onToggleBox?: (id: string) => void;
  onCloseBox?: () => void;
  /** The comic that tells a story of this box, if there is one on the rack. */
  comicOf?: (box: BoxSet) => Book | undefined;
  onComics?: (comic: Book, from: { x: number; y: number }) => void;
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
      aria-label={ready ? openLabel(book) : `${book.title}, not ready to read yet`}
      aria-disabled={!ready}
      onClick={() => ready && ref.current && onOpen(book, ref.current.getBoundingClientRect(), 'spine')}
    >
      <span className="band top" />
      <span className="title">{book.title}</span>
      <span className="band bottom" />
      {ready ? <Mark book={book} /> : <span className="soon">soon</span>}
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
      style={{ '--cloth': book.cloth, '--spine-h': `${height}px`, '--aspect': pageAspect(book.edition) } as React.CSSProperties}
      aria-label={openLabel(book)}
      onClick={() => {
        const el = ref.current?.querySelector('.cover');
        if (el) onOpen(book, el.getBoundingClientRect(), 'cover');
      }}
    >
      <span className="label">{label}</span>
      <span className="cover" style={cover ? { backgroundImage: `url(${cover})` } : undefined}>
        <Mark book={book} />
      </span>
    </button>
  );
}

const BOOKEND_W = 12;
const BOOKEND_MARGIN = 6;

/** Packs items of known widths into shelves as wide as the bookcase. */
function pack<T>(items: T[], widthOf: (t: T) => number, width: number, firstRowTaken: number): T[][] {
  const rows: T[][] = [[]];
  let used = firstRowTaken;
  for (const it of items) {
    const w = widthOf(it) + GAP;
    if (used + w > width && rows[rows.length - 1]!.length > 0) {
      rows.push([]);
      used = 0;
    }
    rows[rows.length - 1]!.push(it);
    used += w;
  }
  return rows;
}

/** A wooden bookend, at either end of a series on a plain shelf. */
function Bookend({ series, at }: { series: string; at: 'start' | 'end' }) {
  return <span className={`bookend ${at}`} data-series={series} aria-hidden="true" />;
}

/** A box set's width: a little wider for every book in it, up to a dozen. */
export function boxWidth(box: BoxSet, narrow: boolean): number {
  const front = box.art ? (narrow ? 104 : 136) : narrow ? 54 : 74;
  return front + Math.min(box.books.length, 12) * (narrow ? 2 : 3);
}

/** A picture on a box's front: the part of a page its book names, whole, as wide as the box. */
function BoxArt({ art }: { art: NonNullable<BoxSet['art']> }) {
  const [src, setSrc] = useState<string | null>(null);
  const { book, page } = art;
  useEffect(() => {
    let live = true;
    pageThumb(book, page)
      .then((u) => live && setSrc(u))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [book, page]);
  const [x, y, w, h] = art.view;
  return (
    <span className="box-art" aria-hidden="true" style={{ aspectRatio: `${w * pageAspect(book.edition)} / ${h}` }}>
      {src && <img src={src} alt="" draggable={false} style={{ width: `${100 / w}%`, left: `${(-100 * x) / w}%`, top: `${(-100 * y) / h}%` }} />}
    </span>
  );
}

/** A cloth slipcase: a paper label with its name, its count, and its books' coloured tops over the rim. */
function BoxCase({ box, width, height, narrow, open, onToggle }: { box: BoxSet; width: number; height: number; narrow: boolean; open: boolean; onToggle: (id: string) => void }) {
  const count = box.books.length;
  const shown = narrow ? (box.short ?? box.name) : box.name;
  // What the button is called holds the words on it, for people who speak to their screen.
  const name = box.name.includes(shown) ? box.name : `${shown}, ${box.name}`;
  return (
    <button
      className={`box box-${box.type}${box.art ? ' pictured' : ''}${open ? ' open' : ''}`}
      data-box={box.id}
      style={{ '--cloth': box.cloth, '--spine-ink': inkFor(box.cloth), width, height } as React.CSSProperties}
      aria-label={`${name}, ${count} ${count === 1 ? 'book' : 'books'}`}
      aria-expanded={open}
      aria-controls={open ? 'box-tray' : undefined}
      onClick={() => onToggle(box.id)}
    >
      <span className="box-tops" aria-hidden="true">
        {box.books.slice(0, 12).map((b) => (
          <span key={b.id} style={{ background: b.cloth }} />
        ))}
      </span>
      <span className="box-label" aria-hidden="true">
        <span className="box-name">{shown}</span>
      </span>
      {box.art && <BoxArt art={box.art} />}
      <span className="box-count" aria-hidden="true">
        {box.type === 'favourites' && <span className="heart">♥</span>}
        {count}
      </span>
    </button>
  );
}

/** The width the bookcase leaves for books on one shelf, as styles.css lays it out. */
function innerWidth(width: number): number {
  const vw = window.innerWidth;
  const clamp = (lo: number, v: number, hi: number) => Math.min(hi, Math.max(lo, v));
  return width - 2 * clamp(10, vw * 0.02, 22) - 2 * clamp(12, vw * 0.03, 36);
}

export function Shelf(props: Props) {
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
  // The width the case leaves free, for what stands beside it (comics.css).
  useLayoutEffect(() => {
    const el = ref.current;
    const shelves = el?.firstElementChild as HTMLElement | null | undefined;
    if (el && shelves) el.style.setProperty('--slack', `${el.clientWidth - shelves.offsetWidth}px`);
  });
  return (
    <div className="bookcase-wrap" ref={ref}>
      {props.boxes ? <BoxShelves {...props} boxes={props.boxes} width={width} /> : <PlainShelves {...props} width={width} />}
    </div>
  );
}

/** Up to a dozen books: one plain shelf, spines out, a series between bookends. */
function PlainShelves({ books, featured: feature, away, owner, comics, onOpen, hopping, onDrum, width }: Props & { width: number }) {
  const featured = feature?.book ?? null;
  const height = width < 520 ? 196 : width < 900 ? 236 : 270;
  const inner = width - (width < 520 ? 24 : 72);
  const faceW = featured ? height * 0.9 * pageAspect(featured.edition) + 16 : 0;
  const plantW = 72;
  // The face-out book stands instead of its spine, not as well as it.
  const items = plainItems(books.filter((b) => b.id !== featured?.id));
  const spines = items.flatMap((it) => ('book' in it ? [it.book] : []));
  const widthOf = (it: PlainItem) => ('book' in it ? spineWidth(it.book) : BOOKEND_W + BOOKEND_MARGIN);
  const itemsW = items.reduce((s, it) => s + widthOf(it) + GAP, 0);
  // The face-out book and the plant share the first shelf with the spines when they fit; otherwise
  // they get the top shelf to themselves.
  const together = itemsW + faceW + plantW <= inner;
  const rows = together || items.length === 0 ? pack(items, widthOf, inner, faceW + plantW) : [[] as PlainItem[], ...pack(items, widthOf, inner, 0)];
  // As wide as the books need, with room to breathe, up to the room's width.
  const used = Math.max(...rows.map((row, r) => row.reduce((s, it) => s + widthOf(it) + GAP, r === 0 ? faceW + plantW : 0)));
  const caseWidth = Math.min(width, Math.max(Math.min(width, 560), used + (width < 520 ? 24 : 72) + 140));

  return (
    <div className={`bookcase${hopping ? ' hopping' : ''}`} style={{ width: caseWidth }}>
      {rows.map((row, r) => (
        <div className="shelf-row" key={r}>
          <div className={books.length === 0 ? 'shelf-back is-empty' : 'shelf-back'} style={{ '--spine-h': `${height}px` } as React.CSSProperties}>
            {r === 0 && <Plant />}
            {row.map((it, i) => {
              if (!('book' in it)) return <Bookend key={`${it.bookend}:${it.series}`} series={it.series} at={it.bookend} />;
              const b = it.book;
              return <Spine key={b.id} book={b} height={height} away={away === b.id} leaning={r === rows.length - 1 && i === row.length - 1 && row.length > 2} place={spines.indexOf(b)} onOpen={onOpen} />;
            })}
            {r === 0 && featured && <FaceOut book={featured} label={feature!.label} height={height} away={away === featured.id} onOpen={onOpen} />}
            {books.length === 0 && r === 0 && (
              <p className="empty-note">{comics ? 'Only comics so far: they are on the rack.' : owner ? 'The shelf is empty. Add a book from Manage.' : 'No books on your shelf yet. Ask whoever invited you to add this address.'}</p>
            )}
          </div>
          <Board onDrum={onDrum} />
        </div>
      ))}
    </div>
  );
}

/**
 * A large library: the top shelf holds the plant, the favourites box and the face-out book; below
 * it, a box set per series and kind. An open box's tray slides out under its shelf.
 */
function BoxShelves({ boxes, favourites, featured: feature, away, onOpen, hopping, onDrum, openBox, onToggleBox, onCloseBox, comicOf, onComics, width }: Props & { boxes: BoxSet[]; width: number }) {
  const featured = feature?.book ?? null;
  const narrow = width < 520;
  const height = narrow ? 170 : width < 900 ? 210 : 230;
  const inner = innerWidth(width);
  const widthOf = (b: BoxSet) => boxWidth(b, narrow) + 4;
  const fav = favourites && favourites.books.length ? favourites : null;
  const rows: BoxSet[][] = [fav ? [fav] : [], ...(boxes.length ? pack(boxes, widthOf, inner, 0) : [])];
  const toggle = (id: string) => onToggleBox?.(id);
  const all = fav ? [fav, ...boxes] : boxes;
  const open = all.find((b) => b.id === openBox) ?? null;
  const comic = open ? comicOf?.(open) : undefined;

  // One flat list, so the tray keeps its identity (its focus, its scroll, no second entrance)
  // when a resize moves its box to another shelf.
  const children = rows.flatMap((row, r) => {
    const shelf = (
      <div className="shelf-row" key={`row-${r}`}>
        <div className="shelf-back" style={{ '--spine-h': `${height}px` } as React.CSSProperties}>
          {r === 0 && <Plant />}
          {row.map((b) => (
            <BoxCase key={b.id} box={b} narrow={narrow} width={boxWidth(b, narrow)} height={b.type === 'favourites' ? Math.round(height * 0.82) : height} open={b.id === openBox} onToggle={toggle} />
          ))}
          {r === 0 && featured && <FaceOut book={featured} label={feature!.label} height={height} away={away === featured.id} onOpen={onOpen} />}
        </div>
        <Board onDrum={onDrum} />
      </div>
    );
    return open && row.includes(open) ? [shelf, <BoxTray key={`tray-${open.id}`} box={open} away={away} narrow={narrow} onOpen={onOpen} onClose={() => onCloseBox?.()} onComics={comic && ((from) => onComics?.(comic, from))} />] : [shelf];
  });

  return <div className={`bookcase boxed${hopping ? ' hopping' : ''}`}>{children}</div>;
}
