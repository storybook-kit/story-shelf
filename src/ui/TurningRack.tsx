import { useEffect, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { facing, FOOT, isFirstCopy, pocket, rackFor } from '../comics';
import type { Book } from '../library';
import { useSize } from './geometry';
import { ComicButton, ComicCopy, Frame, Pockets, type OpenComic } from './Rack';
import { SeriesSign, VolumeTab } from './SeriesSign';
import { useRackMotion } from './useRackMotion';

/** What the corner's Spin buttons ask of the rack. */
export interface Spinner {
  turn(by: 1 | -1): void;
}

/**
 * The big rack. It opens at `startAt`, or with the comic `startWith` in front, or with a turn, and
 * tells where it comes to rest. When it holds a series, a sign names the one in front.
 */
export function TurningRack({ comics, away, active, startAt, startWith, onRest, onOpen, storybooksOf, ref }: { comics: Book[]; away: string | null; active: boolean; startAt: number | null; startWith: string | null; onRest: (at: number) => void; onOpen: OpenComic; storybooksOf: (comic: Book) => (() => void) | undefined; ref: React.Ref<Spinner> }) {
  const area = useRef<HTMLDivElement>(null);
  const size = useSize(area);
  const n = comics.length;
  const first = comics.findIndex((b) => b.id === startWith);
  const rack = size && rackFor(n, size.w, size.h);
  const { turning, middle, resting, turn, pointer } = useRackMotion(rack, (r) => startAt ?? (first < 0 ? null : first % r.columns), onRest);
  useImperativeHandle(ref, () => ({ turn }), [turn]);

  useEffect(() => {
    if (!active) return;
    const on = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      turn(e.key === 'ArrowRight' ? 1 : -1);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [active, turn]);

  // A cover turned out of sight gives its focus to the rack.
  const held = useRef(false);
  useLayoutEffect(() => {
    if (held.current && document.activeElement === document.body) area.current?.focus({ preventScroll: true });
  }, [middle]);

  const inFront = rack ? facing(rack, resting).filter((c) => Math.abs(c - resting) <= 0.5).flatMap((c) => Array.from({ length: rack.tiers }, (_, t) => pocket(rack, t, c, n))).filter((i) => i !== null) : [];
  const front = comics[inFront[0] ?? -1];
  const signed = comics.some((b) => b.series);
  return (
    <div className="rack-view">
      {signed && (
        <div className="rack-sign">
          {front?.series && (
            <SeriesSign name={front.series} level="p" onStorybooks={storybooksOf(front)}>
              {front.volume && <VolumeTab volume={front.volume} />}
            </SeriesSign>
          )}
        </div>
      )}
      <div
        className="rack-area"
        ref={area}
        tabIndex={-1}
        role="group"
        aria-label="The rack. Left and right arrow keys turn it."
        {...pointer}
        onFocus={() => (held.current = true)}
        onBlur={(e) => (held.current = !e.relatedTarget)}
      >
        {rack && (
          <div className="rack" style={{ height: rack.tiers * (rack.h + rack.gap) + FOOT }}>
            <Frame rack={rack} />
            <div className="rack-turn" ref={turning}>
              <Pockets rack={rack} comics={comics} position={middle} render={(b, column) => (isFirstCopy(rack, column, resting) ? <ComicButton book={b} away={away === b.id} reachable={Math.abs(column - resting) <= 1} onOpen={onOpen} /> : <ComicCopy book={b} away={away === b.id} />)} />
            </div>
          </div>
        )}
        <p className="visually-hidden" role="status">
          In front: {inFront.map((i) => comics[i]?.title).join(', ')}
        </p>
      </div>
    </div>
  );
}
