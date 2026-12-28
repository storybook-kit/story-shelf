import { useEffect, useRef } from 'react';
import { isComic } from '../comics';
import type { Book } from '../library';
import { inkFor } from './color';
import type { Geometry } from './geometry';

export type Origin = 'spine' | 'cover';

interface Props {
  book: Book;
  /** Where the book stands on the shelf (its spine, or its face-out cover). */
  from: DOMRect;
  origin: Origin;
  cover: string | null;
  geometry: Geometry;
  direction: 'out' | 'back';
  onDone: () => void;
}

export const LIFT_MS = 1150;

/**
 * The book in flight: a box with a cover, a spine, page edges and a top, which leaves the shelf
 * spine first, turns to show its cover and settles where the reading room opens it (and the same
 * path backwards when it is put away).
 */
export function Lift({ book, from, origin, cover, geometry, direction, onDone }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const { page: P, height: H } = geometry;
  // The box's depth, so its spine is as wide as the spine on the shelf at the shelf's scale.
  const s = origin === 'spine' ? from.height / H : from.width / P;
  const depth = origin === 'spine' ? Math.max(8, from.width / s) : isComic(book) ? 4 : Math.max(8, P * 0.06);
  const dx = from.left + from.width / 2 - geometry.cx;
  const dy = from.top + from.height / 2 - geometry.cy;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const shelf =
      origin === 'spine'
        ? [`translate(${dx}px, ${dy}px) scale(${s}) translateZ(${-P / 2}px) rotateY(90deg)`, `translate(${dx}px, ${dy - from.height * 0.28}px) scale(${s * 1.06}) translateZ(${-P / 2}px) rotateY(78deg)`]
        : [`translate(${dx}px, ${dy}px) scale(${s}) translateZ(${-depth / 2}px) rotateY(0deg)`, `translate(${dx}px, ${dy - from.height * 0.12}px) scale(${s * 1.05}) translateZ(${-depth / 2}px) rotateY(-8deg)`];
    const hand = `translate(${dx * 0.35}px, ${dy * 0.35 - 30}px) scale(${(s + 1) / 2}) translateZ(${-(P / 2 + depth / 2) / 2}px) rotateY(${origin === 'spine' ? 32 : -14}deg)`;
    const reading = `translate(0px, 0px) scale(1) translateZ(${-depth / 2}px) rotateY(0deg)`;
    const frames: Keyframe[] = [
      { transform: shelf[0], offset: 0 },
      { transform: shelf[1], offset: 0.28 },
      { transform: hand, offset: 0.62 },
      { transform: reading, offset: 1 },
    ];
    if (direction === 'back') {
      frames.reverse();
      for (const f of frames) f.offset = 1 - (f.offset as number);
    }
    const anim = el.animate(frames, { duration: LIFT_MS, easing: 'cubic-bezier(0.45, 0.05, 0.25, 1)', fill: 'forwards' });
    let done = false;
    const finish = () => {
      if (!done) (done = true), onDone();
    };
    anim.onfinish = finish;
    return () => {
      anim.onfinish = null;
      anim.cancel();
    };
    // The flight is planned once, from where the book stood when it was taken.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const style = { '--cloth': book.cloth, '--spine-ink': inkFor(book.cloth) } as React.CSSProperties;
  return (
    <div className="lift-layer" aria-hidden="true">
      <div ref={ref} className="lift" style={{ ...style, width: P, height: H, left: geometry.cx - P / 2, top: geometry.cy - H / 2 }}>
        <div className="lift-cover" style={{ transform: `translateZ(${depth / 2}px)`, ...(cover ? { backgroundImage: `url(${cover})` } : {}) }} />
        <div className="lift-spine" style={{ width: depth, transform: `translateZ(${-depth / 2}px) rotateY(-90deg)` }}>
          <div className="spine-inner" style={{ position: 'absolute', inset: 0 }}>
            <span className="band top" />
            <span className="title" style={{ fontSize: Math.max(10, depth * 0.3) }}>
              {book.title}
            </span>
          </div>
        </div>
        <div className="lift-edge" style={{ width: depth, transform: `translateZ(${-depth / 2}px) rotateY(90deg)` }} />
        <div className="lift-top" style={{ height: depth, transform: `translateZ(${-depth / 2}px) rotateX(90deg)` }} />
      </div>
    </div>
  );
}
