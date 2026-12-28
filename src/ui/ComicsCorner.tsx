import { useEffect, useRef, useState } from 'react';
import { STORAGE_PREFIX } from '../config';
import type { ComicSeries } from '../comics';
import type { Book } from '../library';
import { ComicPage } from './ComicPage';
import type { OpenComic } from './Rack';
import { TurningRack, type Spinner } from './TurningRack';

/** The comics corner: a turning wire rack of comics, which can also lay every cover out as the panels of one comic page. */

type View = 'rack' | 'page';

const VIEW_KEY = `${STORAGE_PREFIX}comics-view`;
function lastView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === 'page' ? 'page' : 'rack';
  } catch {
    return 'rack';
  }
}

export function ComicsCorner({ comics, series, startWith, away, active, from, onOpen, onClose, storybooksOf, ref: root }: { comics: Book[]; /** The same comics, as they stand together. */ series: ComicSeries[]; /** The comic to open at, when the corner was entered from its series' box. */ startWith: string | null; away: string | null; /** Whether the corner is what is showing, with no comic open over it. */ active: boolean; from: { x: number; y: number }; onOpen: OpenComic; onClose: () => void; /** The way from a comic's series to its storybooks on the shelf, if they are there. */ storybooksOf: (comics: Book[]) => (() => void) | undefined; ref: React.RefObject<HTMLElement | null> }) {
  const [view, setView] = useState<View>(lastView);
  // Where the rack stands, kept while the covers are laid out instead.
  const [place, setPlace] = useState<number | null>(null);
  const rack = useRef<Spinner>(null);

  useEffect(() => root.current?.focus({ preventScroll: true }), [root]);
  useEffect(() => {
    if (!active) return;
    const on = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [active, onClose]);
  // The shelf underneath does not scroll.
  useEffect(() => {
    const el = document.documentElement;
    const before = el.style.overflow;
    el.style.overflow = 'hidden';
    return () => {
      el.style.overflow = before;
    };
  }, []);

  const change = (to: View) => {
    setView(to);
    try {
      localStorage.setItem(VIEW_KEY, to);
    } catch {
      // Not remembered; the corner opens on the rack next time.
    }
  };

  return (
    <section ref={root} className={`corner on-${view}`} role="dialog" aria-modal="true" aria-label="Comics" tabIndex={-1} inert={!active} style={{ '--from-x': `${from.x}px`, '--from-y': `${from.y}px` } as React.CSSProperties}>
      <div className="corner-dots" />
      <header className="corner-bar">
        <button className="ink-button" onClick={onClose} aria-label="Back to the shelf">
          <Arrow way="left" />
          <span className="back-long">Back to the shelf</span>
          <span className="back-short">Shelf</span>
        </button>
        <h2>
          {/* Drawn, for round corners on its thick outline. */}
          <svg viewBox="0 0 150 62" aria-hidden="true">
            <text x="142" y="48" textAnchor="end">
              Comics
            </text>
          </svg>
          <span className="visually-hidden">Comics</span>
        </h2>
      </header>
      {view === 'rack' ? <TurningRack comics={comics} away={away} active={active} startAt={place} startWith={startWith} onRest={setPlace} onOpen={onOpen} storybooksOf={(b) => storybooksOf(comics.filter((c) => c.series === b.series))} ref={rack} /> : <ComicPage series={series} startWith={startWith} away={away} onOpen={onOpen} toStorybooks={(s) => storybooksOf(s.volumes.flatMap((v) => v.books))} />}
      <footer className="corner-foot">
        {view === 'rack' && (
          <div className="spin" role="group" aria-label="Turn the rack">
            <button className="ink-button" aria-label="Spin left" onClick={() => rack.current?.turn(-1)}>
              <Arrow way="left" />
            </button>
            <button className="ink-button" aria-label="Spin right" onClick={() => rack.current?.turn(1)}>
              Spin <Arrow way="right" />
            </button>
          </div>
        )}
        <button className="ink-button other-view" onClick={() => change(view === 'rack' ? 'page' : 'rack')}>
          {view === 'page' ? 'Back on the rack' : comics.length === 1 ? 'Lay it out' : 'Lay them out'}
        </button>
      </footer>
    </section>
  );
}

const Arrow = ({ way }: { way: 'left' | 'right' }) => (
  <svg viewBox="0 0 12 14" width="13" height="15" aria-hidden="true">
    <path d={way === 'left' ? 'M11 1v12L1 7z' : 'M1 1v12l10-6z'} fill="currentColor" />
  </svg>
);
