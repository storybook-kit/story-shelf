import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { STORAGE_PREFIX } from '../config';
import { addDwell, countOpening, favouritePage, findEgg, isNightScene, occasionFor, readRecord, tapCounter, type ReadingRecord } from '../eggs';
import { clampTurned, faces, finishedAt, isNear, lastTurn, leafCount, pageLabel, showing, stackOrder, bookShift, turnedForPage } from '../flip';
import type { Book } from '../library';
import { originOf } from '../images';
import { bookPageUrl, PageError } from '../pages';
import { pageAspect } from '../shape';
import { lastView, panelLabel, step, viewsOf, type Place } from '../views';
import { prefersReducedMotion, type Geometry } from './geometry';
import { PanelView } from './PanelView';
import { useShowOnTv } from './useShowOnTv';

/** The title's sizes, largest first: it wraps to two lines, and steps down only if two are not enough. */
const TITLE_SIZES = [17, 15, 13];

/** How many lines a block of text takes, counted from its line boxes. */
function lineCount(el: HTMLElement): number {
  const range = document.createRange();
  range.selectNodeContents(el);
  return new Set(Array.from(range.getClientRects(), (r) => Math.round(r.top))).size;
}

/** Sets the title's size to the largest of TITLE_SIZES that keeps it within two lines. */
function useTwoLineTitle(title: string, width: number) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let live = true;
    const fit = () => {
      if (!live) return;
      for (const size of TITLE_SIZES) {
        el.style.fontSize = `${size}px`;
        if (lineCount(el) <= 2) return;
      }
    };
    fit();
    // The book's typeface may arrive after the first measurement, with other widths.
    void document.fonts?.ready.then(fit);
    return () => {
      live = false;
    };
  }, [title, width]);
  return ref;
}

interface Props {
  book: Book;
  geometry: Geometry;
  /** The cover image already loaded for the flight, shown at once. */
  cover: string | null;
  /** The reader asked to go back; the book closes, then `onClosed`. */
  onClosed: () => void;
  /** Who is reading (their account id, or the sample library's), for the bookplate's record. */
  reader: string;
  /** Whether the book is one of this device's favourites; the heart on its closed cover toggles it. */
  favourite?: boolean;
  onFavourite?: () => void;
  /** A comic: read in the corner's room, and panel by panel on a phone unless the reader chose otherwise. */
  comic?: boolean;
  /** Where Back goes, in full and in a word. */
  backTo?: { long: string; short: string };
  /** The same story as a comic or as a storybook, offered on the closed cover. */
  also?: { as: 'comic' | 'storybook'; open: () => void };
}

const THE_SHELF = { long: 'Back to the shelf', short: 'Shelf' };

const TURN_MS = 900;
const STAGGER_MS = 45;
const MAX_STAGGER_MS = 700;
/** A press held this long without moving brings up the magnifier. */
const HOLD_MS = 450;
/** Resting this long on a night-time page brings out the fireflies. */
const REST_MS = 2500;
const WORM_MS = 4500;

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

/** Whether this device reads comics panel by panel. */
const PANELS_KEY = `${STORAGE_PREFIX}panels`;
function readsByPanel(): boolean | null {
  try {
    const kept = localStorage.getItem(PANELS_KEY);
    return kept === null ? null : kept === '1';
  } catch {
    return null;
  }
}

const PROBLEMS: Record<string, string> = {
  'drive-not-connected': 'The pages are resting. Ask the person who invited you to check the library.',
  'drive-revoked': 'The pages are resting. Ask the person who invited you to check the library.',
  'not-found': 'This page is not available to you.',
};

const PROBLEM = 'This page could not be fetched. Turn back and forward to try again.';

/** Whether a page is a night-time scene, from a tiny copy of its pixels; known answers are kept. */
const nights = new Map<string, boolean>();
function nightOf(img: HTMLImageElement): boolean {
  const known = nights.get(img.src);
  if (known !== undefined) return known;
  let night = false;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 16;
    const g = canvas.getContext('2d', { willReadFrequently: true });
    if (g) {
      g.drawImage(img, 0, 0, 16, 16);
      night = isNightScene(g.getImageData(0, 0, 16, 16).data);
    }
  } catch {
    // A page from another origin that does not allow it cannot be read: no fireflies there.
  }
  nights.set(img.src, night);
  return night;
}

const FLIES: readonly [number, number, number][] = [
  [16, 28, 9],
  [70, 20, 11],
  [38, 60, 10],
  [82, 56, 12],
  [24, 80, 11],
  [58, 38, 13],
  [50, 86, 10],
];

/** A few fireflies drifting over a night-time page, in their own places on each page. Still, for a
 * reader who asks for less motion. */
function Fireflies({ page }: { page: number }) {
  useEffect(() => findEgg('fireflies'), []);
  return (
    <div className="fireflies" aria-hidden="true">
      {FLIES.map(([x, y, s], i) => (
        <span key={i} style={{ '--x': `${((x + page * 29) % 84) + 8}%`, '--y': `${((y + page * 17) % 80) + 10}%`, '--s': `${s}s`, '--d': `${-i * 1.7}s` } as React.CSSProperties} />
      ))}
    </div>
  );
}

/**
 * Page `n`'s image, or in words why there is none; nothing while it is on its way. It is fetched once
 * the page is `near`, and stays when it no longer is.
 */
function usePageSrc(book: Book, n: number | null, near: boolean): { src?: string; problem?: string } {
  const [page, setPage] = useState<{ key: string; src?: string; problem?: string } | null>(null);
  const key = `${book.id} ${book.edition?.version} ${n}`;
  const here = page?.key === key ? page : null;
  const had = !!here?.src;
  useEffect(() => {
    if (!near || n === null || !book.edition || had) return;
    let live = true;
    bookPageUrl(book, n)
      .then((src) => live && setPage({ key, src }))
      .catch((e: unknown) => live && setPage({ key, problem: PROBLEMS[e instanceof PageError ? e.code : 'network'] ?? PROBLEM }));
    return () => {
      live = false;
    };
    // The key names the book, its edition and the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, near, had]);
  return here ?? {};
}

function PageImage({ book, n, near, lit }: { book: Book; n: number | null; near: boolean; lit: boolean }) {
  const [night, setNight] = useState(false);
  const { src, problem } = usePageSrc(book, n, near);

  if (n === null) return null;
  if (problem) return <div className="page-problem">{problem}</div>;
  if (!src) return <div className="page-loading" />;
  return (
    <>
      <img
        src={src}
        crossOrigin={originOf(src)}
        alt={n === 0 ? `Cover of ${book.title}` : `Page ${n}`}
        draggable={false}
        decoding="async"
        onContextMenu={(e) => e.preventDefault()}
        onLoad={(e) => setNight(nightOf(e.currentTarget))}
      />
      {night && lit && <Fireflies page={n} />}
    </>
  );
}

/** A comic's page, one view at a time, over the open book. */
function Guided({ book, place }: { book: Book; place: Place }) {
  const { src, problem } = usePageSrc(book, place.page, true);
  if (problem) return <div className="panel-view page-problem">{problem}</div>;
  const panels = book.edition?.panels;
  return <PanelView src={src ?? null} box={viewsOf(panels, place.page)[place.view]!} aspect={pageAspect(book.edition)} alt={panelLabel(panels, place) ?? `Page ${place.page}`} />;
}

/** The magnifier: a closer look at the picture under a held finger or mouse. */
interface Lens {
  src: string;
  x: number;
  y: number;
  img: DOMRect;
  /** A finger hides what is under it, so the lens shows above it. */
  above: boolean;
}

const LENS_R = 84;
const LENS_ZOOM = 2.5;

function Loupe({ lens }: { lens: Lens }) {
  const rx = lens.x - lens.img.left;
  const ry = lens.y - lens.img.top;
  let cy = lens.above ? lens.y - LENS_R - 40 : lens.y;
  if (cy - LENS_R < 4) cy = lens.y + LENS_R + 40;
  return (
    <div
      className="loupe"
      aria-hidden="true"
      style={{
        left: lens.x - LENS_R,
        top: cy - LENS_R,
        width: 2 * LENS_R,
        height: 2 * LENS_R,
        backgroundImage: `url(${JSON.stringify(lens.src)})`,
        backgroundSize: `${lens.img.width * LENS_ZOOM}px ${lens.img.height * LENS_ZOOM}px`,
        backgroundPosition: `${LENS_R - rx * LENS_ZOOM}px ${LENS_R - ry * LENS_ZOOM}px`,
      }}
    />
  );
}

/** The page image under a point, if there is one. */
function pageAt(x: number, y: number): HTMLImageElement | null {
  const el = document.elementFromPoint(x, y);
  return el instanceof HTMLImageElement && el.closest('.face') ? el : null;
}

/** A bookworm peeking out past the back cover. */
function Bookworm() {
  return (
    <div className="bookworm" role="note">
      <svg width="76" height="64" viewBox="0 0 76 64" aria-hidden="true">
        <path d="M6 60 C10 44 22 44 26 52 C30 60 40 60 44 50 C48 40 52 30 60 28" stroke="#8fae6b" strokeWidth="13" fill="none" strokeLinecap="round" />
        <circle cx="61" cy="25" r="12" fill="#a3c27c" />
        <circle cx="56" cy="23" r="4.6" fill="#fbf6ec" stroke="#3b2a1e" strokeWidth="1.6" />
        <circle cx="67" cy="23" r="4.6" fill="#fbf6ec" stroke="#3b2a1e" strokeWidth="1.6" />
        <path d="M60.6 23 h1.8" stroke="#3b2a1e" strokeWidth="1.6" />
        <circle cx="57" cy="23.5" r="1.6" fill="#3b2a1e" />
        <circle cx="66" cy="23.5" r="1.6" fill="#3b2a1e" />
        <path d="M57 30 Q61.5 33.5 66 30" stroke="#3b2a1e" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      </svg>
      <span className="bubble">The end! I read it too.</span>
    </div>
  );
}

const CONFETTI_COLOURS = ['#e9a6ae', '#d8b46a', '#9cc0d8', '#a3c27c'];

/** Paper confetti falling once over the reading room, for a special day. */
function Confetti({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 7000);
    return () => clearTimeout(t);
  }, [onDone]);
  return (
    <div className="confetti" aria-hidden="true">
      {Array.from({ length: 28 }, (_, i) => (
        <span
          key={i}
          style={
            {
              '--x': `${(i * 37) % 100}%`,
              '--d': `${(i % 7) * 0.4}s`,
              '--s': `${4.5 + (i % 5) * 0.5}s`,
              '--r': `${(i * 53) % 360}deg`,
              '--c': CONFETTI_COLOURS[i % CONFETTI_COLOURS.length],
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

function Bookplate({ book, record, onClose }: { book: Book; record: ReadingRecord | null; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => close.current?.focus(), []);
  const favourite = record ? favouritePage(record) : null;
  const since = record ? new Date(`${record.since}T00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : null;
  return (
    <div className="bookplate" role="region" aria-label="Bookplate">
      <div className="ex-libris">Ex libris</div>
      <div className="plate-title">{book.title}</div>
      {record && (
        <p>
          Opened {record.opens === 1 ? 'once' : `${record.opens} times`} on this device since {since}.
        </p>
      )}
      {favourite !== null && <p>The page you linger on most: page {favourite}.</p>}
      <p className="plate-small">Kept on this device only.</p>
      <button ref={close} className="dark-button" onClick={onClose}>
        Close
      </button>
    </div>
  );
}

export function Reader({ book: given, geometry, cover: givenCover, onClosed, reader, favourite, onFavourite, comic, backTo = THE_SHELF, also }: Props) {
  // A book in several art editions switches between them at the same place.
  const [art, setArt] = useState(given.edition?.version);
  const book = useMemo(() => {
    const chosen = given.editions?.find((e) => e.edition.version === art);
    return chosen ? { ...given, edition: chosen.edition } : given;
  }, [given, art]);
  const cover = book.edition?.version === given.edition?.version ? givenCover : null;
  const pages = book.edition?.files.length ?? 0;
  const { mode, page: P, height: H } = geometry;
  const count = leafCount(pages, mode);
  const last = lastTurn(pages, mode);
  // The book lands closed, on its cover; opening it goes to the saved place.
  const [turned, setTurned] = useState(0);
  // Where opening the cover goes: the saved place, read as the book is opened. A book read to
  // its end starts over.
  const resumeAt = useCallback(() => {
    const saved = savedPage(book);
    if (saved === null || finishedAt(saved, pages)) return 1;
    const t = clampTurned(turnedForPage(saved, mode), last);
    return t >= 1 && t < last ? t : 1;
  }, [book, mode, last, pages]);
  const [moving, setMoving] = useState<{ from: number; to: number } | null>(null);
  const [closing, setClosing] = useState(false);
  const previousMode = useRef(mode);
  const pointer = useRef<{ x: number; y: number; t: number } | null>(null);
  const turnedRef = useRef(turned);
  turnedRef.current = turned;

  // Panel by panel: the story pages of a book that has views, one view at a time. The open book
  // underneath keeps the page, so the saved place, the label and the way back are the same.
  const panels = book.edition?.panels;
  const [chosen, setByPanel] = useState(readsByPanel);
  const [viewed, setViewed] = useState<Place>({ page: 0, view: 0 });
  // On a TV a comic's page is too small to read whole, so a show starts one view at a time.
  const [tvPanels, setTvPanels] = useState(false);
  const byPanel = tvPanels || (chosen ?? (!!comic && mode === 'single'));
  // Pages of story, between the covers.
  const story = pages - 2;
  const guiding = byPanel && !!panels && !closing && turned > 0 && turned < last;
  const first = showing(turned, pages, mode);
  // The view last stepped to, unless the book was turned some other way since.
  const place = turnedForPage(viewed.page, mode) === turned ? viewed : { page: first.left ?? first.right ?? 0, view: 0 };
  const guide = useRef<Place | null>(null);
  guide.current = guiding ? place : null;
  const tvPage = guiding ? place.page : turned === 0 ? 0 : turned >= last ? pages - 1 : (first.left ?? first.right ?? 0);
  const tv = useShowOnTv(book, tvPage, guiding ? viewsOf(panels, place.page)[place.view] : undefined, !!comic, reader !== 'sample');
  useEffect(() => setTvPanels(!!comic && tv.state === 'on'), [tv.state, comic]);

  // Curiosities (src/eggs.ts).
  const [worm, setWorm] = useState(false);
  const [resting, setResting] = useState(false);
  const [lens, setLens] = useState<Lens | null>(null);
  const hold = useRef<{ timer: number; x: number; y: number } | null>(null);
  const lensOn = useRef(false);
  const [plate, setPlate] = useState<ReadingRecord | null | false>(false);
  const plateOpen = useRef(false);
  plateOpen.current = plate !== false;
  const stage = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  // Closed, the bookplate gives focus back to the book rather than dropping it on the page.
  const closePlate = useCallback(() => {
    setPlate(false);
    stage.current?.focus({ preventScroll: true });
  }, []);
  const knock = useRef(tapCounter(3));
  const titleRef = useTwoLineTitle(given.title, geometry.cx);
  const occasion = useMemo(() => occasionFor(given, new Date()), [given]);
  const [confetti, setConfetti] = useState(() => !!occasion && !prefersReducedMotion());
  const confettiDone = useCallback(() => setConfetti(false), []);

  const go = useCallback(
    (to: number) => {
      const from = turnedRef.current;
      // Turning on past the back cover finds who else was reading.
      if (last > 0 && to > last && from >= last) {
        setWorm(true);
        findEgg('bookworm');
        return;
      }
      // Opening the cover goes to the saved place.
      const target = from === 0 && to === 1 ? resumeAt() : clampTurned(to, last);
      if (target === from) return;
      setMoving({ from, to: target });
      setTurned(target);
    },
    [last, resumeAt],
  );
  // Next and Back: a view while reading panel by panel, a turn of the page otherwise.
  const move = useCallback(
    (by: 1 | -1) => {
      const from = turnedRef.current;
      const at = guide.current;
      if (!at) {
        // Back from the back cover comes to the last page's last view.
        if (by === -1 && from === last) setViewed(lastView(panels, story));
        return go(from + by);
      }
      const next = step(panels, at, by, story);
      // The covers are the book's own: it closes on them.
      if (typeof next === 'string') return go(next === 'cover' ? 0 : last);
      setViewed(next);
      setMoving(null);
      setTurned(turnedForPage(next.page, mode));
    },
    [go, last, mode, story, panels],
  );
  const togglePanels = () => {
    setTvPanels(false);
    setByPanel(!byPanel);
    try {
      localStorage.setItem(PANELS_KEY, byPanel ? '0' : '1');
    } catch {
      // Not remembered, but it still works for this book.
    }
  };
  // Start over, or read again from the back cover: the first page, whatever was saved.
  const startOver = useCallback(() => {
    const from = turnedRef.current;
    if (from === 1 || last < 1) return;
    setMoving({ from, to: 1 });
    setTurned(1);
  }, [last]);

  // The reader takes focus when it opens, so the keys reach it rather than the shelf behind it.
  useEffect(() => {
    stage.current?.focus({ preventScroll: true });
  }, []);
  // A focused button that gave way to another (Next to Read again, Start over to Back) leaves focus
  // on the page; it goes back to the book.
  useEffect(() => {
    if (!closing && document.activeElement === document.body) stage.current?.focus({ preventScroll: true });
  }, [turned, closing]);

  // An art edition with fewer pages keeps the reader inside the book.
  useEffect(() => {
    setTurned((t) => clampTurned(t, last));
  }, [last]);

  // A rotated phone switches between one page and spreads, keeping the place.
  useEffect(() => {
    if (previousMode.current === mode) return;
    const page = guide.current?.page ?? (previousMode.current === 'spread' ? 2 * turnedRef.current : turnedRef.current);
    previousMode.current = mode;
    setMoving(null);
    setTurned(clampTurned(turnedForPage(page, mode), lastTurn(pages, mode)));
  }, [mode, pages]);

  useEffect(() => {
    if (!moving) return;
    const leaves = Math.abs(moving.to - moving.from);
    const t = setTimeout(() => setMoving(null), TURN_MS + Math.min(MAX_STAGGER_MS, leaves * STAGGER_MS) + 50);
    return () => clearTimeout(t);
  }, [moving]);

  // Remember the place (not the cover). The back cover is kept too, so a book read to its end
  // opens at the start (finishedAt) however the reader got there.
  useEffect(() => {
    if (closing || !book.edition || turned === 0) return;
    const page = Math.min(mode === 'spread' ? 2 * turned : turned, pages - 1);
    localStorage.setItem(savedKey(book.id), JSON.stringify({ v: book.edition.version, page }));
  }, [turned, closing, book, mode, pages]);

  // The bookplate's record: one opening, and the time spent on each story page, on this device.
  const counted = useRef(false);
  useEffect(() => {
    if (counted.current) return;
    counted.current = true;
    countOpening(given, reader, new Date());
  }, [given, reader]);

  useEffect(() => {
    const shown = showing(turned, pages, mode);
    const story = [shown.left, shown.right].filter((p): p is number => p !== null && p > 0 && p < pages - 1);
    let since = Date.now();
    const flush = () => {
      addDwell(book, reader, story, Date.now() - since);
      since = Date.now();
    };
    const onVisible = () => (document.hidden ? flush() : (since = Date.now()));
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      if (!document.hidden) flush();
    };
  }, [turned, pages, mode, book, reader]);

  // A while on the same place, nothing moving: the fireflies come out on a night-time page.
  useEffect(() => {
    setResting(false);
    if (moving || closing || guiding) return;
    const t = setTimeout(() => setResting(true), REST_MS);
    return () => clearTimeout(t);
  }, [turned, moving, closing, guiding]);

  useEffect(() => {
    if (!worm) return;
    const t = setTimeout(() => setWorm(false), WORM_MS);
    return () => clearTimeout(t);
  }, [worm]);

  useEffect(() => {
    if (turned < last) setWorm(false);
  }, [turned, last]);

  useEffect(() => {
    if (occasion) findEgg('special-day');
  }, [occasion]);

  // A press still being held when the book closes is forgotten.
  useEffect(
    () => () => {
      if (hold.current) clearTimeout(hold.current.timer);
    },
    [],
  );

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
    setPlate(false);
    const leaves = turnedRef.current;
    go(0);
    setTimeout(onClosed, leaves === 0 ? 50 : TURN_MS + Math.min(MAX_STAGGER_MS, leaves * STAGGER_MS));
  }, [closing, go, onClosed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (closing) return;
      if (e.key === 'Escape') return plateOpen.current ? closePlate() : close();
      if (plateOpen.current) return;
      // Space on a focused control in the reader presses that control (Start over, Read again), not Next.
      if (e.key === ' ' && e.target instanceof Element && root.current?.contains(e.target) && e.target.closest('button, select, input, textarea, a')) return;
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') (e.preventDefault(), move(1));
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') (e.preventDefault(), move(-1));
      else if (e.key === 'Home') go(1);
      else if (e.key === 'End') go(last);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, move, close, closePlate, closing, last]);

  const endHold = () => {
    if (hold.current) clearTimeout(hold.current.timer);
    hold.current = null;
  };
  const endLens = () => {
    endHold();
    if (!lensOn.current) return false;
    lensOn.current = false;
    setLens(null);
    return true;
  };

  const onPointerCancel = () => {
    endLens();
    pointer.current = null;
  };
  const onPointerDown = (e: React.PointerEvent) => {
    pointer.current = { x: e.clientX, y: e.clientY, t: Date.now() };
    endHold();
    const { clientX: x, clientY: y } = e;
    const above = e.pointerType !== 'mouse';
    hold.current = {
      x,
      y,
      timer: window.setTimeout(() => {
        const img = pageAt(x, y);
        if (!img || closing) return;
        lensOn.current = true;
        // The press became a look, not a tap or a swipe.
        pointer.current = null;
        setLens({ src: img.currentSrc || img.src, x, y, img: img.getBoundingClientRect(), above });
        findEgg('loupe');
      }, HOLD_MS),
    };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (lensOn.current) {
      const { clientX: x, clientY: y } = e;
      const img = pageAt(x, y);
      setLens((l) => l && (img ? { ...l, x, y, src: img.currentSrc || img.src, img: img.getBoundingClientRect() } : { ...l, x, y }));
      return;
    }
    const h = hold.current;
    if (h && Math.hypot(e.clientX - h.x, e.clientY - h.y) > 10) endHold();
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (endLens()) return;
    const start = pointer.current;
    pointer.current = null;
    if (!start || closing) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) return move(dx < 0 ? 1 : -1);
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && Date.now() - start.t < 500) {
      if (turnedRef.current === 0) return go(1);
      const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const at = (e.clientX - box.left) / box.width;
      if (at > 0.62) move(1);
      else if (at < 0.38) move(-1);
    }
  };

  const leaves = useMemo(() => Array.from({ length: count }, (_, i) => ({ i, ...faces(i, pages, mode) })), [count, pages, mode]);
  // Only the leaves near the open place (and near where a turn started) are drawn: each is a 3D
  // layer, and a phone slows down with a hundred of them. The rest lie hidden under these.
  const drawn = (i: number) => near(i, turned) || (!!moving && near(i, moving.from));
  const shift = bookShift(turned, count, mode);
  const label = !guiding ? pageLabel(turned, pages, mode) : [`Page ${place.page} of ${story}`, panelLabel(panels, place)?.toLowerCase()].filter(Boolean).join(', ');
  const shown = showing(turned, pages, mode);
  const lit = (n: number | null) => resting && n !== null && (n === shown.left || n === shown.right);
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
    <div ref={root} className={`reading${comic ? ' comic-room' : ''}${closing ? ' closing' : ''}`} role="dialog" aria-modal="true" aria-label={book.title}>
      <div className="reading-bar">
        <button className="dark-button back" onClick={close} aria-label={backTo.long}>
          <span className="back-long">{backTo.long}</span>
          <span className="back-short">
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {backTo.short}
          </span>
        </button>
        <div className="book-title">
          <span
            ref={titleRef}
            className="title-text"
            onClick={() => {
              if (!knock.current() || closing) return;
              setPlate(readRecord(book, reader));
              findEgg('bookplate');
            }}
          >
            {book.title}
          </span>
          {book.status && <span className="status">{book.status === 'draft' ? 'Draft' : 'Final'}</span>}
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
          {tv.problem && (
            <span className="occasion" role="status">
              {tv.problem}
            </span>
          )}
          {occasion && turned === 0 && (
            <span className="occasion" role="note">
              <span aria-hidden="true">✶ </span>
              <span className="visually-hidden">{occasion.kind === 'day' ? 'A special day: ' : 'A shelf anniversary: '}</span>
              {occasion.note}
            </span>
          )}
        </div>
        <div className={`bar-end${tv.state === 'none' ? '' : ' with-tv'}`}>
          {also && turned === 0 && (
            <button className="dark-button" aria-label={`Read as a ${also.as}`} title={`Read this story as a ${also.as}`} onClick={also.open} disabled={closing}>
              <span className="as-a">As a </span>
              <span className="telling">{also.as}</span>
            </button>
          )}
          {/* A phone's bar has room for one of the two; the cover shows whole either way. */}
          {panels && !(also && turned === 0 && mode === 'single') && (
            <button className="dark-button panels-toggle" aria-pressed={byPanel} aria-label="Panels" title={byPanel ? 'Showing one panel at a time: tap for whole pages' : 'Show one panel at a time'} onClick={togglePanels} disabled={closing}>
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                <path d="M4 4h16v7H4zM4 14h7v6H4zM14 14h6v6h-6z" />
              </svg>
              <span className="panels-word">Panels</span>
            </button>
          )}
          {tv.state !== 'none' && (
            <button className="dark-button tv-button" aria-pressed={tv.state === 'on'} aria-label="Show on TV" title={tv.state === 'on' ? 'On the TV: tap to stop' : 'Show on TV'} onClick={tv.toggle} disabled={closing || tv.state === 'starting'}>
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                <path d="M3 8V5h18v14h-7M3 12a7 7 0 0 1 7 7M3 15.5a3.5 3.5 0 0 1 3.5 3.5M3 19h.01" />
              </svg>
              <span className="tv-words">Show on TV</span>
            </button>
          )}
          {canFullscreen && (
            <button className="dark-button fullscreen" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})}>
              Full screen
            </button>
          )}
        </div>
      </div>

      <div className={`stage${guiding && !moving ? ' guided' : ''}`} ref={stage} tabIndex={-1} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel}>
        <div className={`book ${mode}`} data-at={turned === 0 ? 'cover' : turned >= last ? 'back' : 'open'} style={{ '--page': `${P}px`, '--page-h': `${H}px`, '--cols': mode === 'spread' ? 2 : 1, '--shift': shift } as React.CSSProperties}>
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
                  {front === 0 && cover ? <img src={cover} alt={`Cover of ${book.title}`} draggable={false} decoding="async" /> : <PageImage key={book.edition?.version} book={book} n={front} near={isNear(front, turned, mode)} lit={lit(front)} />}
                  <div className="shade" />
                  {front === 0 && turned === 0 && onFavourite && (
                    <button
                      className={`heart-toggle${favourite ? ' on' : ''}`}
                      aria-pressed={!!favourite}
                      aria-label="Favourite"
                      title={favourite ? 'In Favourites: tap to take it out' : 'Add to Favourites'}
                      disabled={closing}
                      // A tap on the heart is not a tap on the cover, which opens the book.
                      onPointerDown={(e) => e.stopPropagation()}
                      onPointerUp={(e) => e.stopPropagation()}
                      onClick={onFavourite}
                    >
                      <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
                        <path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z" />
                      </svg>
                    </button>
                  )}
                </div>
                {mode === 'spread' && (
                  <div className={`face back${back === pages - 1 ? ' cover' : ''}`}>
                    <PageImage key={book.edition?.version} book={book} n={back} near={isNear(back, turned, mode)} lit={lit(back)} />
                  </div>
                )}
              </div>
            );
          })}
          {worm && turned >= last && <Bookworm />}
          <div className="book-shadow" />
        </div>
        {guiding && !moving && <Guided book={book} place={place} />}
      </div>

      <div className={`reading-foot${turned === 0 && resumeAt() > 1 ? ' choosing' : ''}`}>
        {/* On the cover of a book left part-way, Start over takes the place of a Back with nowhere to go. */}
        {turned === 0 && resumeAt() > 1 ? (
          <button key="start-over" className="dark-button" onClick={startOver} disabled={closing}>
            Start over
          </button>
        ) : (
          <button key="back" className="dark-button" onClick={() => move(-1)} disabled={turned <= 0 || closing} aria-label={guiding ? 'Previous panel' : 'Previous page'}>
            Back
          </button>
        )}
        <div className="page-label" aria-live="polite">
          {label}
        </div>
        {turned === 0 ? (
          <button key="open" className="dark-button open" onClick={() => go(1)} disabled={closing}>
            {resumeAt() > 1 ? 'Continue reading' : 'Open the book'}
          </button>
        ) : turned >= last && last > 0 ? (
          // Not until the turn to the back cover has finished, so a double tap on Next does not restart the book.
          <button key="read-again" className="dark-button open" onClick={startOver} disabled={closing || !!moving}>
            Read again
          </button>
        ) : (
          <button key="next" className="dark-button" onClick={() => move(1)} disabled={closing} aria-label={guiding ? 'Next panel' : 'Next page'}>
            Next
          </button>
        )}
      </div>

      {plate !== false && <Bookplate book={book} record={plate} onClose={closePlate} />}
      {lens && <Loupe lens={lens} />}
      {confetti && <Confetti onDone={confettiDone} />}
    </div>
  );
}
