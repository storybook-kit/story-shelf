import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { STORAGE_PREFIX } from '../config';
import { clampTurned, faces, isNear, leafCount, pageLabel, stackOrder, bookShift } from '../flip';
import type { Book } from '../library';
import { bookPageUrl, PageError } from '../pages';
import type { Geometry } from './geometry';

interface Props {
  book: Book;
  geometry: Geometry;
  /** The cover image already loaded for the flight, shown at once. */
  cover: string | null;
  /** The reader asked to go back; the book closes, then `onClosed`. */
  onClosed: () => void;
}

const TURN_MS = 900;
const STAGGER_MS = 45;
const MAX_STAGGER_MS = 700;

/** Leaves within this many of a place are drawn. */
const DRAWN = 3;
const near = (leaf: number, turned: number) => leaf >= turned - DRAWN && leaf < turned + DRAWN;

const savedKey = (id: string) => `${STORAGE_PREFIX}page:${id}`;

/** The saved page (an index into the book's pages), for the same edition only. */
function savedPage(book: Book): number | null {
  try {
    const raw = JSON.parse(localStorage.getItem(savedKey(book.id)) ?? 'null') as { v?: string; page?: number } | null;
    return raw && raw.v === book.edition?.version && typeof raw.page === 'number' ? raw.page : null;
  } catch {
    return null;
  }
}

function turnedForPage(page: number, mode: Geometry['mode']): number {
  return mode === 'spread' ? Math.ceil(page / 2) : page;
}

const PROBLEMS: Record<string, string> = {
  'drive-not-connected': 'The pages are resting. Ask the person who invited you to check the library.',
  'drive-revoked': 'The pages are resting. Ask the person who invited you to check the library.',
  'not-found': 'This page is not available to you.',
};

function PageImage({ book, n, near }: { book: Book; n: number | null; near: boolean }) {
  const [src, setSrc] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const version = book.edition?.version;

  useEffect(() => {
    if (!near || n === null || !version || src) return;
    let live = true;
    bookPageUrl(book, n)
      .then((u) => live && setSrc(u))
      .catch((e: unknown) => live && setProblem(e instanceof PageError ? e.code : 'network'));
    return () => {
      live = false;
    };
    // A book's edition is fixed for this image; a switched edition remounts it (its key).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [near, n, version, book.id, src]);

  if (n === null) return null;
  if (problem) return <div className="page-problem">{PROBLEMS[problem] ?? 'This page could not be fetched. Turn back and forward to try again.'}</div>;
  if (!src) return <div className="page-loading" />;
  return <img src={src} alt={n === 0 ? `Cover of ${book.title}` : `Page ${n}`} draggable={false} decoding="async" onContextMenu={(e) => e.preventDefault()} />;
}

export function Reader({ book: given, geometry, cover: givenCover, onClosed }: Props) {
  // A book in several art editions switches between them at the same place.
  const [art, setArt] = useState(given.edition?.version);
  const book = useMemo(() => {
    const chosen = given.editions?.find((e) => e.edition.version === art);
    return chosen ? { ...given, edition: chosen.edition } : given;
  }, [given, art]);
  const cover = book.edition?.version === given.edition?.version ? givenCover : null;
  const pages = book.edition?.files.length ?? 0;
  const { mode, page: P } = geometry;
  const count = leafCount(pages, mode);
  // The book lands closed, on its cover; opening it goes to the saved place.
  const [turned, setTurned] = useState(0);
  // Where opening the cover goes: the saved place, read as the book is opened.
  const resumeAt = useCallback(() => {
    const saved = savedPage(book);
    const t = saved === null ? 1 : clampTurned(turnedForPage(saved, mode), count);
    return t >= 1 && t < count ? t : 1;
  }, [book, mode, count]);
  const [moving, setMoving] = useState<{ from: number; to: number } | null>(null);
  const [closing, setClosing] = useState(false);
  const previousMode = useRef(mode);
  const pointer = useRef<{ x: number; y: number; t: number } | null>(null);
  const turnedRef = useRef(turned);
  turnedRef.current = turned;

  const go = useCallback(
    (to: number) => {
      const from = turnedRef.current;
      // Opening the cover goes to the saved place.
      const target = from === 0 && to === 1 ? resumeAt() : clampTurned(to, count);
      if (target === from) return;
      setMoving({ from, to: target });
      setTurned(target);
    },
    [count, resumeAt],
  );

  // An art edition with fewer pages keeps the reader inside the book.
  useEffect(() => {
    setTurned((t) => clampTurned(t, count));
  }, [count]);

  // A rotated phone switches between one page and spreads, keeping the place.
  useEffect(() => {
    if (previousMode.current === mode) return;
    const page = previousMode.current === 'spread' ? 2 * turnedRef.current : turnedRef.current;
    previousMode.current = mode;
    setMoving(null);
    setTurned(clampTurned(turnedForPage(page, mode), leafCount(pages, mode)));
  }, [mode, pages]);

  useEffect(() => {
    if (!moving) return;
    const leaves = Math.abs(moving.to - moving.from);
    const t = setTimeout(() => setMoving(null), TURN_MS + Math.min(MAX_STAGGER_MS, leaves * STAGGER_MS) + 50);
    return () => clearTimeout(t);
  }, [moving]);

  // Remember the place (not the cover or the back cover).
  useEffect(() => {
    if (closing || !book.edition || turned === 0 || turned >= count) return;
    const page = mode === 'spread' ? 2 * turned : turned;
    localStorage.setItem(savedKey(book.id), JSON.stringify({ v: book.edition.version, page }));
  }, [turned, closing, book, mode, count]);

  // The shelf underneath does not scroll while the book is open.
  useEffect(() => {
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = before;
    };
  }, []);

  const close = useCallback(() => {
    if (closing) return;
    setClosing(true);
    const leaves = turnedRef.current;
    go(0);
    setTimeout(onClosed, leaves === 0 ? 50 : TURN_MS + Math.min(MAX_STAGGER_MS, leaves * STAGGER_MS));
  }, [closing, go, onClosed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (closing) return;
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') (e.preventDefault(), go(turnedRef.current + 1));
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') (e.preventDefault(), go(turnedRef.current - 1));
      else if (e.key === 'Home') go(1);
      else if (e.key === 'End') go(count);
      else if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, close, closing, count]);

  const onPointerCancel = () => {
    pointer.current = null;
  };
  const onPointerDown = (e: React.PointerEvent) => {
    pointer.current = { x: e.clientX, y: e.clientY, t: Date.now() };
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const start = pointer.current;
    pointer.current = null;
    if (!start || closing) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) return go(turnedRef.current + (dx < 0 ? 1 : -1));
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && Date.now() - start.t < 500) {
      if (turnedRef.current === 0) return go(1);
      const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const at = (e.clientX - box.left) / box.width;
      if (at > 0.62) go(turnedRef.current + 1);
      else if (at < 0.38) go(turnedRef.current - 1);
    }
  };

  const leaves = useMemo(() => Array.from({ length: count }, (_, i) => ({ i, ...faces(i, pages, mode) })), [count, pages, mode]);
  // Only the leaves near the open place (and near where a turn started) are drawn: each is a 3D
  // layer, and a phone slows down with a hundred of them. The rest lie hidden under these.
  const drawn = (i: number) => near(i, turned) || (!!moving && near(i, moving.from));
  const shift = bookShift(turned, count, mode);
  const label = pageLabel(turned, pages, mode);
  const canFullscreen = typeof document !== 'undefined' && !!document.documentElement.requestFullscreen;

  const delayFor = (i: number): number => {
    if (!moving) return 0;
    const lo = Math.min(moving.from, moving.to);
    const hi = Math.max(moving.from, moving.to);
    if (i < lo || i >= hi || hi - lo < 2) return 0;
    const step = Math.min(STAGGER_MS, MAX_STAGGER_MS / (hi - lo));
    return Math.round((moving.to > moving.from ? i - lo : hi - 1 - i) * step);
  };

  return (
    <div className={`reading${closing ? ' closing' : ''}`} role="dialog" aria-modal="true" aria-label={book.title}>
      <div className="reading-bar">
        <button className="dark-button" onClick={close}>
          Back to the shelf
        </button>
        <div className="book-title">
          {book.title}
          {given.editions && (
            <label className="art-choice">
              <span className="visually-hidden">Art edition</span>
              <select value={art} onChange={(e) => setArt(e.target.value)} disabled={closing}>
                {given.editions.map((e) => (
                  <option key={e.id} value={e.edition.version}>
                    {e.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {canFullscreen ? (
          <button className="dark-button fullscreen" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})}>
            Full screen
          </button>
        ) : (
          <span />
        )}
      </div>

      <div className="stage" onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel}>
        <div className={`book ${mode}`} data-at={turned === 0 ? 'cover' : turned >= count ? 'back' : 'open'} style={{ '--page': `${P}px`, '--cols': mode === 'spread' ? 2 : 1, '--shift': shift } as React.CSSProperties}>
          {leaves.filter(({ i }) => drawn(i)).map(({ i, front, back }) => {
            const isMoving = !!moving && i >= Math.min(moving.from, moving.to) && i < Math.max(moving.from, moving.to);
            return (
              <div
                key={i}
                className={`leaf${i < turned ? ' turned' : ''}${isMoving ? ' moving' : ''}`}
                style={{ zIndex: stackOrder(i, turned, count), '--delay': `${delayFor(i)}ms` } as React.CSSProperties}
                data-leaf={i}
              >
                <div className={`face front${front === 0 ? ' cover' : ''}`}>
                  {front === 0 && cover ? <img src={cover} alt={`Cover of ${book.title}`} draggable={false} decoding="async" /> : <PageImage key={book.edition?.version} book={book} n={front} near={isNear(front, turned, mode)} />}
                  <div className="shade" />
                </div>
                {mode === 'spread' && (
                  <div className={`face back${back === pages - 1 ? ' cover' : ''}`}>
                    <PageImage key={book.edition?.version} book={book} n={back} near={isNear(back, turned, mode)} />
                  </div>
                )}
              </div>
            );
          })}
          <div className="book-shadow" />
        </div>
      </div>

      <div className="reading-foot">
        <button className="dark-button" onClick={() => go(turned - 1)} disabled={turned <= 0 || closing} aria-label="Previous page">
          Back
        </button>
        <div className="page-label" aria-live="polite">
          {label}
        </div>
        {turned === 0 ? (
          <button className="dark-button open" onClick={() => go(1)} disabled={closing}>
            {resumeAt() > 1 ? 'Continue reading' : 'Open the book'}
          </button>
        ) : (
          <button className="dark-button" onClick={() => go(turned + 1)} disabled={turned >= count || closing} aria-label="Next page">
            Next
          </button>
        )}
      </div>
    </div>
  );
}
