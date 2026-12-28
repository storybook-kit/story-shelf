import type { User } from 'firebase/auth';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { signOut, verifiedEmail } from '../auth';
import { APP_NAME, DEMO_ONLY, SOURCE_URL, STORAGE_PREFIX } from '../config';
import { agesOf, boxed, boxesFor, favouritesBox, filterByAge, readable as readableOf, showsAges } from '../boxes';
import { comicSeries, counterpart, otherSide } from '../comics';
import { loadDemoShelf } from '../demo';
import { findEgg, keySequence, OLD_CODE, tapCounter } from '../eggs';
import { loadFavourites, toggleFavourite } from '../favourites';
import { loadShelf, type Book, type Shelf as ShelfData } from '../library';
import { bookPageUrl, forgetPages } from '../pages';
import { pageAspect } from '../shape';
import { prefersReducedMotion, readerGeometry, useViewport } from './geometry';
import { ComicsCorner } from './ComicsCorner';
import { ComicsStand } from './ComicsStand';
import { Curiosities } from './Curiosities';
import { Lift, type Origin } from './Lift';
import { DemoManage } from './DemoManage';
import { Manage } from './Manage';
import { Reader } from './Reader';
import { Shelf } from './Shelf';

type Phase =
  | { kind: 'shelf' }
  | { kind: 'lifting' | 'reading' | 'returning'; book: Book; from: DOMRect; origin: Origin; cover: string | null; flew: boolean };

const LAST_KEY = `${STORAGE_PREFIX}last`;
const PREFETCH_COVERS = 8;
const HOP_MS = 1600;

function greeting(user: User): string {
  const h = new Date().getHours();
  const part = h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  const first = user.displayName?.split(/\s+/)[0];
  return first ? `${part}, ${first}` : part;
}

/** The cover, fetched and decoded; null when it cannot be had. */
async function coverOf(book: Book): Promise<string | null> {
  if (!book.edition) return null;
  const u = await bookPageUrl(book, 0);
  const img = new Image();
  img.src = u;
  await img.decode().catch(() => {});
  return u;
}

/** The library of a signed-in person, or the sample library (`demo`: no user, no Firestore, no Worker). */
export function Library({ user, demo, onLeave }: { user: User | null; demo?: boolean; onLeave?: () => void }) {
  const email = demo ? null : verifiedEmail(user);
  const [shelf, setShelf] = useState<ShelfData | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'shelf' });
  const [managing, setManaging] = useState(false);
  const [lastId, setLastId] = useState(() => localStorage.getItem(LAST_KEY));
  // A large library's box sets (src/boxes.ts): the open box, the age chosen, this device's favourites.
  const [openBox, setOpenBox] = useState<string | null>(null);
  const [age, setAge] = useState<string | null>(null);
  const [favourites, setFavourites] = useState(loadFavourites);
  const { vw, vh } = useViewport();
  const geometry = readerGeometry(vw, vh, phase.kind === 'shelf' ? 1 : pageAspect(phase.book.edition));
  // The comics corner, and where on the screen it was entered.
  const [corner, setCorner] = useState<{ x: number; y: number; /** A comic to open it at. */ at?: string } | null>(null);
  const cornerRef = useRef<HTMLElement>(null);
  const standRef = useRef<HTMLButtonElement>(null);
  const leaveCorner = useCallback(() => {
    setCorner(null);
    // Back at the rack, also when the corner was entered from a storybook further up.
    requestAnimationFrame(() => {
      standRef.current?.focus({ preventScroll: true });
      standRef.current?.scrollIntoView({ block: 'nearest' });
    });
  }, []);
  // The comics stand on the rack; every other book is on the shelf.
  const series = useMemo(() => comicSeries(shelf?.books ?? []), [shelf]);
  const comics = useMemo(() => series.flatMap((s) => s.volumes.flatMap((v) => v.books)), [series]);
  const rackIds = useMemo(() => new Set(comics.map((b) => b.id)), [comics]);
  const onRack = (b: Book) => rackIds.has(b.id);
  // Curiosities (src/eggs.ts): evening on the shelf, and the books hopping.
  const [evening, setEvening] = useState(false);
  const knock = useRef(tapCounter(3));
  const [hopping, setHopping] = useState(false);
  const hop = useCallback(() => {
    setHopping(true);
    findEgg('hop');
  }, []);

  useEffect(() => {
    if (!hopping) return;
    const t = setTimeout(() => setHopping(false), HOP_MS);
    return () => clearTimeout(t);
  }, [hopping]);

  // The old code on a keyboard, while the shelf is what is showing.
  useEffect(() => {
    if (phase.kind !== 'shelf' || managing || corner) return;
    const watch = keySequence(OLD_CODE);
    const on = (e: KeyboardEvent) => {
      if ((e.target as Element | null)?.closest?.('input, select, textarea, [contenteditable]')) return;
      if (watch(e.key)) hop();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [phase.kind, managing, corner, hop]);

  const reload = useCallback(async () => {
    if (!email && !demo) return;
    try {
      setShelf(demo ? await loadDemoShelf() : await loadShelf(email!));
      setProblem(null);
    } catch {
      setProblem('The shelf could not be reached. Check the connection and try again.');
    }
  }, [email, demo]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // The first covers, fetched once the shelf is up, so a book leaves the shelf with its cover on.
  // Capped: the page cache holds 48 images, shared with the reader. A boxed shelf fetches none
  // here: only the face-out book's cover and, when a box opens, the covers in its tray.
  useEffect(() => {
    const onShelf = shelf ? shelf.books.filter((b) => !rackIds.has(b.id)) : [];
    if (boxed(onShelf)) return;
    const later = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 300));
    later(() => {
      for (const b of onShelf.slice(0, PREFETCH_COVERS)) if (b.edition) void bookPageUrl(b, 0).catch(() => {});
    });
  }, [shelf, rackIds]);

  const open = (book: Book, from: DOMRect, origin: Origin) => {
    if (phase.kind !== 'shelf') return;
    // The face-out place is a storybook's.
    if (!onRack(book)) localStorage.setItem(LAST_KEY, book.id);
    const flew = !prefersReducedMotion();
    // It leaves at once; a cover still on its way is put on in flight.
    setPhase({ kind: flew ? 'lifting' : 'reading', book, from, origin, cover: null, flew });
    void coverOf(book)
      .catch(() => null)
      .then((cover) => cover && setPhase((p) => (p.kind !== 'shelf' && p.book.id === book.id && !p.cover ? { ...p, cover } : p)));
  };

  /** From a book's cover to the same story told the other way, and to where that one stands. */
  const swap = (book: Book) => {
    if (phase.kind !== 'reading') return;
    if (onRack(book)) setCorner({ x: vw / 2, y: vh / 2 });
    else {
      localStorage.setItem(LAST_KEY, book.id);
      setCorner(null);
    }
    setPhase({ ...phase, book, cover: null });
  };

  /** From a comic's series to the box of its storybooks, open, or to the storybook on a plain shelf. */
  const storybooksOf = (of: Book[]) => {
    const story = otherSide(of, shelf?.books ?? []);
    if (!story) return undefined;
    return () => {
      setCorner(null);
      setAge(null);
      const box = isBoxed ? boxesFor(books).find((b) => b.books.includes(story)) : undefined;
      if (box) setOpenBox(box.id);
      const id = CSS.escape(story.id);
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`${box ? '#box-tray ' : ''}[data-book-cover="${id}"], [data-book="${id}"]`)?.focus());
    };
  };

  /** Puts the open box back, and gives focus back to it. */
  const openBoxRef = useRef(openBox);
  openBoxRef.current = openBox;
  const closeBox = useCallback(() => {
    const id = openBoxRef.current;
    setOpenBox(null);
    if (id) requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-box="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }));
  }, []);

  // Escape puts an open box back, while the shelf is what is showing.
  useEffect(() => {
    if (!openBox || phase.kind !== 'shelf' || managing || corner) return;
    const on = (e: KeyboardEvent) => e.key === 'Escape' && closeBox();
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [openBox, phase.kind, managing, corner, closeBox]);

  // Back on the shelf, focus returns to the closed book, as it does to a closed box: the reader
  // held it while open. Looked up by id, since the book may now stand face-out.
  const closedBook = useRef<string | null>(null);
  useEffect(() => {
    const id = closedBook.current;
    if (phase.kind !== 'shelf' || !id) return;
    closedBook.current = null;
    requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      const sel = CSS.escape(id);
      const target =
        cornerRef.current?.querySelector<HTMLElement>(`[data-book-cover="${sel}"]`) ??
        document.querySelector<HTMLElement>(`.faceout[data-book-cover="${sel}"]`) ??
        document.querySelector<HTMLElement>(`[data-book-cover="${sel}"]`) ??
        document.querySelector<HTMLElement>(`[data-book="${sel}"]`);
      target?.focus({ preventScroll: true });
    });
  }, [phase.kind]);

  const closed = () => {
    if (phase.kind !== 'reading') return;
    closedBook.current = phase.book.id;
    if (!onRack(phase.book)) setLastId(phase.book.id);
    if (!phase.flew) return setPhase({ kind: 'shelf' });
    // Back to where it stands now: a spine, or the face-out place if it is the featured book.
    const spot = cornerRef.current?.querySelector(`[data-book-cover="${phase.book.id}"] .cover`) ?? document.querySelector(`[data-book-cover="${phase.book.id}"] .cover`) ?? document.querySelector(`[data-book="${phase.book.id}"]`);
    const origin: Origin = spot?.classList.contains('cover') ? 'cover' : 'spine';
    setPhase({ ...phase, kind: 'returning', from: spot?.getBoundingClientRect() ?? phase.from, origin });
  };

  if (!email && !demo) {
    return (
      <div className="room">
        <div className="welcome">
          <div className="welcome-card">
            <p>This account's email address is not verified, so no books can be shown.</p>
            <button className="quiet-button" onClick={() => void signOut()}>
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const books = (shelf?.books ?? []).filter((b) => !onRack(b));
  const readable = readableOf(books);
  const inCorner = corner !== null && comics.length > 0;
  const other = phase.kind === 'reading' ? counterpart(phase.book, shelf?.books ?? []) : undefined;
  const reading = readable.find((b) => b.id === lastId);
  const publishedAt = (b: Book) => {
    const p = b.edition?.published;
    return p ? ('toMillis' in p ? p.toMillis() : p.getTime()) : 0;
  };
  const newest = [...readable].sort((a, b) => publishedAt(b) - publishedAt(a))[0];
  const featured = reading ? { book: reading, label: 'reading now' } : newest ? { book: newest, label: 'new on the shelf' } : null;
  const away = phase.kind === 'shelf' ? null : phase.book.id;
  // More than a dozen books stand in box sets; age chips filter them when there are ages to choose.
  const isBoxed = boxed(books);
  const ages = showsAges(books) ? agesOf(readable) : [];
  const chosenAge = age && ages.includes(age) ? age : null;
  const boxes = isBoxed ? filterByAge(boxesFor(books), chosenAge) : null;
  const favouriteBox = isBoxed ? (filterByAge([favouritesBox([...readable, ...comics], favourites)], chosenAge).find((b) => b.books.length) ?? null) : null;
  // A box that went (its last favourite taken out, or the shelf shrank) is no longer open.
  const shownBox = openBox && [...(boxes ?? []), ...(favouriteBox ? [favouriteBox] : [])].some((b) => b.id === openBox) ? openBox : null;

  return (
    <div className={`room${evening ? ' evening' : ''}`}>
      <header className="topbar" inert={inCorner}>
        <div className="brand">
          <h1
            onClick={() => {
              if (!knock.current()) return;
              setEvening(!evening);
              if (!evening) findEgg('evening');
            }}
          >
            {APP_NAME}
          </h1>
          <span className="greeting">{demo ? 'sample books' : user && greeting(user)}</span>
        </div>
        <div className="top-actions">
          {demo && (
            <>
              <button className="quiet-button" onClick={() => setManaging(true)}>
                Manage
              </button>
              {onLeave && (
                <button className="quiet-button" onClick={onLeave}>
                  Sign in
                </button>
              )}
            </>
          )}
          {!demo && shelf?.owner && (
            <button className="quiet-button" onClick={() => setManaging(true)}>
              Manage
            </button>
          )}
          {!demo && (
            <button
              className="quiet-button"
              onClick={() => {
                forgetPages();
                void signOut();
              }}
            >
              Sign out
            </button>
          )}
        </div>
      </header>

      {demo && (
        <p className="demo-note">
          Every book here is made up, to show how the library works. A family's own books open only for the people they are shared with.
          {DEMO_ONLY && (
            <>
              {' '}
              Story Shelf is open source: <a href={SOURCE_URL}>storybook-kit/story-shelf</a>.
            </>
          )}
        </p>
      )}

      <main inert={inCorner}>
        {problem && (
          <p className="error-line" style={{ textAlign: 'center' }}>
            {problem}{' '}
            <button className="link-button" onClick={() => void reload()}>
              Try again
            </button>
          </p>
        )}
        {boxes && (
          <div className="shelf-tools">
            {ages.length > 0 && (
              <div className="ages" role="group" aria-label="For ages">
                <span className="ages-label" aria-hidden="true">
                  For ages
                </span>
                {[null, ...ages].map((a) => (
                  <button
                    key={a ?? 'all'}
                    className="chip"
                    aria-pressed={chosenAge === a}
                    onClick={() => {
                      setAge(a);
                      setOpenBox(null);
                    }}
                  >
                    {a ?? 'All'}
                  </button>
                ))}
              </div>
            )}
            <span className="shelf-count" role="status">
              {chosenAge ? boxes.reduce((n, b) => n + b.books.length, 0) : books.length} books in {boxes.length} {boxes.length === 1 ? 'box' : 'boxes'}
            </span>
          </div>
        )}
        {shelf ? (
          <div className={comics.length ? `shelf-and-comics${isBoxed ? ' boxed' : ''}` : undefined}>
            <Shelf
              books={books}
              featured={featured}
              away={away}
              owner={shelf.owner}
              comics={comics.length > 0}
              onOpen={open}
              hopping={hopping}
              onDrum={hop}
              boxes={boxes}
              favourites={favouriteBox}
              openBox={shownBox}
              onToggleBox={(id) => (shownBox === id ? closeBox() : setOpenBox(id))}
              onCloseBox={closeBox}
              comicOf={(box) => (box.type === 'series' ? otherSide(box.books, shelf.books) : undefined)}
              onComics={(comic, from) => setCorner({ ...from, at: comic.id })}
            />
            {comics.length > 0 && <ComicsStand comics={comics} small={vw < 900} onEnter={setCorner} ref={standRef} />}
          </div>
        ) : (
          !problem && <div className="bookcase" style={{ minHeight: 280 }} aria-busy="true" />
        )}
      </main>
      <div inert={inCorner}>
        <Curiosities />
      </div>

      {inCorner && <ComicsCorner comics={comics} series={series} startWith={corner.at ?? null} storybooksOf={storybooksOf} away={away} active={phase.kind === 'shelf'} from={corner} onOpen={open} onClose={leaveCorner} ref={cornerRef} />}

      {(phase.kind === 'lifting' || phase.kind === 'returning') && (
        <Lift
          key={phase.kind}
          book={phase.book}
          from={phase.from}
          origin={phase.origin}
          cover={phase.cover}
          geometry={geometry}
          direction={phase.kind === 'lifting' ? 'out' : 'back'}
          onDone={() => setPhase((p) => (p.kind === 'lifting' ? { ...p, kind: 'reading' } : { kind: 'shelf' }))}
        />
      )}
      {phase.kind === 'reading' && (
        <Reader
          key={phase.book.id}
          book={phase.book}
          geometry={geometry}
          cover={phase.cover}
          onClosed={closed}
          comic={onRack(phase.book)}
          backTo={inCorner ? { long: 'Back to the comics', short: 'Comics' } : undefined}
          also={other && { as: onRack(other) ? 'comic' : 'storybook', open: () => swap(other) }}
          reader={demo ? 'sample' : (user?.uid ?? 'signed-out')}
          favourite={favourites.includes(phase.book.id)}
          onFavourite={() => {
            const next = toggleFavourite(favourites, phase.book.id);
            setFavourites(next);
            // The favourites box goes with its last book, and does not come back open.
            if (openBox === 'favourites' && !next.some((id) => [...readable, ...comics].some((b) => b.id === id))) setOpenBox(null);
          }}
        />
      )}

      {managing && demo && shelf && (
        <DemoManage
          books={shelf.books}
          onClose={() => setManaging(false)}
          onAdd={(book) => setShelf((s) => (s ? { ...s, books: [...s.books.filter((b) => b.id !== book.id), book] } : s))}
          onRemove={(id) => setShelf((s) => (s ? { ...s, books: s.books.filter((b) => b.id !== id) } : s))}
        />
      )}
      {managing && !demo && email && shelf?.owner && (
        <Manage
          me={email}
          books={shelf.books}
          onClose={() => setManaging(false)}
          onChanged={reload}
        />
      )}
    </div>
  );
}
