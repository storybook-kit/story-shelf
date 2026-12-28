import { useEffect, useRef, useState } from 'react';
import { bookShift, clampTurned, faces, isNear, lastTurn, leafCount, stackOrder, turnedForPage } from '../flip';
import { PanelView } from '../ui/PanelView';
import { tvPage, type At, type TvBook as Shape } from './messages';
import type { TvPages } from './pages';

const TURN_MS = 900;
/** A page that did not come is asked for again after this long. */
const AGAIN_MS = 4000;

/** Page `n`, once it is near; nothing is said about one that cannot be had. */
function useTvPage(pages: TvPages, n: number | null, near: boolean): string | null {
  const [src, setSrc] = useState<{ n: number; url: string } | null>(null);
  useEffect(() => {
    if (n === null || !near) return setSrc(null);
    let live = true;
    let again: ReturnType<typeof setTimeout> | undefined;
    const ask = () =>
      pages
        .get(n)
        .then((url) => live && setSrc({ n, url }))
        .catch(() => {
          if (live) again = setTimeout(ask, AGAIN_MS);
        });
    void ask();
    return () => {
      live = false;
      clearTimeout(again);
    };
  }, [pages, n, near]);
  return src && src.n === n ? src.url : null;
}

function Page({ pages, n, near }: { pages: TvPages; n: number | null; near: boolean }) {
  const src = useTvPage(pages, n, near);
  return src ? <img src={src} alt="" /> : n === null ? null : <div className="page-loading" />;
}

function Panel({ pages, at, aspect }: { pages: TvPages; at: At; aspect: number }) {
  const src = useTvPage(pages, at.page, true);
  return <PanelView src={src} box={at.box!} aspect={aspect} alt="" />;
}

/** The open book on the TV: two facing pages that turn, or one panel of a comic. */
export function TvBook({ book, pages, at }: { book: Shape; pages: TvPages; at: At }) {
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  const page = tvPage(book.aspect, size.w, size.h);
  const count = leafCount(book.pages, 'spread');
  const last = lastTurn(book.pages, 'spread');
  const turned = clampTurned(turnedForPage(at.page, 'spread'), last);

  // The leaves between the last place and this one are turning.
  const [from, setFrom] = useState(turned);
  useEffect(() => {
    if (from === turned) return;
    const t = setTimeout(() => setFrom(turned), TURN_MS + 50);
    return () => clearTimeout(t);
  }, [from, turned]);
  const lo = Math.min(from, turned);
  const hi = Math.max(from, turned);

  // The next pages are fetched ahead, so a turn on the phone shows at once.
  const ahead = useRef(at.page);
  useEffect(() => {
    const back = at.page < ahead.current;
    ahead.current = at.page;
    const next = back ? [at.page - 1, at.page - 2] : [at.page + 1, at.page + 2, at.page + 3];
    for (const n of next) if (n >= 0 && n < book.pages) pages.get(n).catch(() => {});
  }, [pages, at.page, book.pages]);

  // A long jump turns only its first and last leaves: a TV has little memory.
  const shown = Array.from({ length: count }, (_, i) => i).filter((i) => (i >= turned - 2 && i <= turned + 1) || i === lo || i === hi - 1);
  return (
    <div className={`tv-room${book.comic ? ' comic-room' : ''}`}>
      <div className={`stage${at.box ? ' guided' : ''}`}>
        <div className="book spread" data-at={turned === 0 ? 'cover' : turned >= last ? 'back' : 'open'} style={{ '--page': `${page.width}px`, '--page-h': `${page.height}px`, '--cols': 2, '--shift': bookShift(turned, count, 'spread') } as React.CSSProperties}>
          {shown.map((i) => {
            const { front, back } = faces(i, book.pages, 'spread');
            return (
              <div key={i} className={`leaf${i < turned ? ' turned' : ''}${i >= lo && i < hi ? ' moving' : ''}`} style={{ zIndex: stackOrder(i, turned, count) }}>
                <div className={`face front${front === 0 ? ' cover' : ''}`}>
                  <Page pages={pages} n={front} near={isNear(front, turned, 'spread', 2)} />
                  <div className="shade" />
                </div>
                <div className={`face back${back === book.pages - 1 ? ' cover' : ''}`}>
                  <Page pages={pages} n={back} near={isNear(back, turned, 'spread', 2)} />
                </div>
              </div>
            );
          })}
          <div className="book-shadow" />
        </div>
        {at.box && <Panel pages={pages} at={at} aspect={book.aspect} />}
      </div>
    </div>
  );
}
