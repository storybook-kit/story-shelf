import { useLayoutEffect, useRef } from 'react';
import '@fontsource/bangers/latin-400.css';
import '@fontsource/bangers/latin-ext-400.css';
import { firstRest, FOOT, standFor } from '../comics';
import type { Book } from '../library';
import { ComicCopy, Frame, Pockets, turnTo } from './Rack';
import './comics.css';

/** The small rack beside the shelf: the way into the corner, with the first few comics on it. */
export function ComicsStand({ comics, small, onEnter, ref }: { comics: Book[]; small: boolean; onEnter: (from: { x: number; y: number }) => void; ref: React.Ref<HTMLButtonElement> }) {
  const n = comics.length;
  const rack = standFor(n, small);
  const shown = comics.slice(0, rack.tiers * rack.columns);
  const position = firstRest(rack);
  const turning = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (turning.current) turnTo(turning.current, rack, position);
  });
  return (
    <button
      ref={ref}
      className={`comics-stand${small ? ' small' : ''}`}
      aria-label={`Comics: ${n} ${n === 1 ? 'comic' : 'comics'} on the rack`}
      onClick={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        onEnter({ x: box.left + (small ? 90 : box.width / 2), y: box.top + box.height / 2 });
      }}
    >
      <span className="stand" aria-hidden="true">
        <span className="stand-sign">Comics!</span>
        <span className="rack" style={{ height: rack.tiers * (rack.h + rack.gap) + FOOT, width: 2 * rack.ring + 12 }}>
          <Frame rack={rack} />
          <span className="rack-turn" ref={turning}>
            <Pockets rack={rack} comics={shown} position={position} render={(b) => <ComicCopy book={b} />} />
          </span>
        </span>
      </span>
      {small && (
        <span className="stand-note" aria-hidden="true">
          spin the rack
          <br />
          for {n === 1 ? 'a comic' : 'comics'}
        </span>
      )}
    </button>
  );
}
