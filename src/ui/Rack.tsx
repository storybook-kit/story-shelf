import { useEffect, useRef, useState } from 'react';
import { facing, FOOT, pocket, type Rack } from '../comics';
import type { Book } from '../library';
import { coverThumb } from '../thumbs';
import type { Origin } from './Lift';
import { Mark, openLabel } from './Mark';

/** The parts of the comics corner that its two views and the small rack share: a comic's cover, and the wire rack. */

export type OpenComic = (book: Book, from: DOMRect, origin: Origin) => void;

function Cover({ book }: { book: Book }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    coverThumb(book)
      .then((u) => live && setSrc(u))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [book]);
  return (
    <span className="cover">
      {src ? <img src={src} alt="" draggable={false} /> : <span className="cover-title">{book.title}</span>}
      <Mark book={book} />
    </span>
  );
}

const clothOf = (book: Book) => ({ '--cloth': book.cloth }) as React.CSSProperties;

/** A cover to look at: the comic's other copies on the rack, and those on the small rack. */
export const ComicCopy = ({ book, away = false }: { book: Book; away?: boolean }) => (
  <span className={`comic${away ? ' away' : ''}`} style={clothOf(book)} aria-hidden="true">
    <Cover book={book} />
  </span>
);

export function ComicButton({ book, away, reachable = true, onOpen }: { book: Book; away: boolean; reachable?: boolean; onOpen: OpenComic }) {
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <button
      ref={ref}
      className={`comic${away ? ' away' : ''}`}
      data-book-cover={book.id}
      style={clothOf(book)}
      aria-label={openLabel(book)}
      tabIndex={reachable ? undefined : -1}
      onClick={() => ref.current && onOpen(book, ref.current.getBoundingClientRect(), 'cover')}
    >
      <Cover book={book} />
    </button>
  );
}

/** The rack's pole, rings and foot, behind its pockets. */
export function Frame({ rack }: { rack: Rack }) {
  const H = rack.tiers * (rack.h + rack.gap);
  const rx = rack.ring;
  const W = 2 * rx + 12;
  const foot = Math.min(W * 0.7, 230);
  return (
    <svg className="rack-frame" width={W} height={H + FOOT} viewBox={`${-W / 2} 0 ${W} ${H + FOOT}`} aria-hidden="true">
      <rect className="pole" x="-6" y="4" width="12" height={H + 8} />
      {Array.from({ length: rack.tiers + 1 }, (_, t) => {
        const y = t === 0 ? rx * 0.13 + 4 : t * (rack.h + rack.gap) - 8;
        return (
          <g key={t}>
            <ellipse className="ring-ink" cx="0" cy={y} rx={rx} ry={rx * 0.13} />
            <ellipse className="ring" cx="0" cy={y} rx={rx} ry={rx * 0.13} />
          </g>
        );
      })}
      <path className="pole" d={`M-8 ${H + 6}H8V${H + 18}L${foot / 2} ${H + 34}V${H + 42}H${-foot / 2}V${H + 34}L-8 ${H + 18}Z`} />
    </svg>
  );
}

export function Pockets({ rack, comics, position, render }: { rack: Rack; comics: Book[]; position: number; render: (book: Book, column: number) => React.ReactNode }) {
  return facing(rack, position).flatMap((column) =>
    Array.from({ length: rack.tiers }, (_, tier) => {
      const i = pocket(rack, tier, column, comics.length);
      return (
        <div
          key={`${column}:${tier}`}
          className="pocket"
          data-column={column}
          style={{ width: rack.w, height: rack.h, left: -rack.w / 2, top: tier * (rack.h + rack.gap), transform: `rotateY(${column * rack.step}deg) translateZ(${rack.r}px)` }}
        >
          {i !== null && render(comics[i]!, column)}
          <span className="wire" />
          {i !== null && <span className="pocket-shade" />}
        </div>
      );
    }),
  );
}

/** Turns the rack to `position` and darkens the covers that face away. */
export function turnTo(el: HTMLElement, rack: Rack, position: number) {
  el.style.transform = `translateZ(${-rack.r}px) rotateY(${-position * rack.step}deg)`;
  for (const p of el.children as unknown as Iterable<HTMLElement>) {
    const away = Math.abs(Number(p.dataset.column) - position) * rack.step;
    const shade = p.querySelector<HTMLElement>('.pocket-shade');
    // The covers in front keep their full colour.
    if (shade) shade.style.opacity = String(Math.max(0, Math.min(0.5, (away - 32) / 130)));
  }
}
