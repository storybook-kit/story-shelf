import { useLayoutEffect, useRef } from 'react';
import { GUTTER, pageFor, ROW_GUTTER, type ComicSeries } from '../comics';
import type { Book } from '../library';
import { useSize } from './geometry';
import { ComicButton, type OpenComic } from './Rack';
import { SeriesSign, VolumeTab } from './SeriesSign';

const INKS = ['yellow', 'pink', 'teal'] as const;
const Fill = ({ n }: { n: number }) => <span className={`panel fill ${INKS[n % INKS.length]}`} aria-hidden="true" />;

/** The room a series' sign and a volume's tab take above their covers. */
const SIGN = 64;
const TAB = 44;

/** Covers as the panels of one comic page, in a space this large. */
function Covers({ comics, label, room, away, onOpen }: { comics: Book[]; label: string; room: { w: number; h: number }; away: string | null; onOpen: OpenComic }) {
  const n = comics.length;
  // Inside the page's border, padding and shadow, and the room around it.
  const plan = pageFor(n, room.w - 72, room.h - 66);
  const panels = comics.map((b) => (
    <li key={b.id} className="panel">
      <ComicButton book={b} away={away === b.id} onOpen={onOpen} />
    </li>
  ));
  const tall = room.w < room.h;
  return n <= 2 ? (
    <ul className={`comic-page few of-${n} ${tall ? 'tall' : 'wide'}`} aria-label={label} style={{ '--room': `${room.h}px` } as React.CSSProperties}>
      {panels[0]}
      <li className="fills" aria-hidden="true">
        <Fill n={0} />
        <Fill n={1} />
      </li>
      {n === 2 ? (
        <>
          {tall && (
            <li className="fills" aria-hidden="true">
              <Fill n={2} />
            </li>
          )}
          {panels[1]}
        </>
      ) : null}
    </ul>
  ) : (
    <ul className="comic-page" aria-label={label} style={{ gridTemplateColumns: `repeat(${plan.columns}, ${plan.cell}px)`, gap: `${ROW_GUTTER}px ${GUTTER}px` }}>
      {panels}
      {Array.from({ length: plan.spare }, (_, i) => (
        <li key={`fill-${i}`} className="fills" aria-hidden="true">
          <Fill n={i} />
        </li>
      ))}
    </ul>
  );
}

/** Every cover, laid out. A series has its name above it, and each of its volumes a page of its own. */
export function ComicPage({ series, startWith, away, onOpen, toStorybooks }: { series: ComicSeries[]; /** The comic to scroll to. */ startWith: string | null; away: string | null; onOpen: OpenComic; toStorybooks: (s: ComicSeries) => (() => void) | undefined }) {
  const ref = useRef<HTMLDivElement>(null);
  const size = useSize(ref) ?? { w: 360, h: 600 };
  const start = useRef(startWith);
  useLayoutEffect(() => {
    if (start.current) ref.current?.querySelector(`[data-book-cover="${CSS.escape(start.current)}"]`)?.closest('.comic-series')?.scrollIntoView({ block: 'start' });
  }, []);
  const pages = series.reduce((n, s) => n + s.volumes.length, 0);
  return (
    <div className="comic-page-scroll" ref={ref}>
      {series.map((s) => (
        <section className="comic-series" key={s.name ?? ''} aria-label={s.name}>
          {s.name && <SeriesSign name={s.name} onStorybooks={toStorybooks(s)} />}
          {s.volumes.map(({ volume, books }) => {
            const above = (s.name ? SIGN : 0) + (volume ? TAB : 0);
            // One page has the whole screen; of several, the next one shows below.
            const room = { w: size.w, h: Math.max(260, (size.h - above) * (pages > 1 ? 0.86 : 1)) };
            return (
              <div className="comic-volume" key={volume?.number ?? ''}>
                {volume && (
                  <h4>
                    <VolumeTab volume={volume} />
                  </h4>
                )}
                <Covers comics={books} label={pages === 1 ? 'All comics' : (volume?.name ?? s.name ?? 'Other comics')} room={room} away={away} onOpen={onOpen} />
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}
