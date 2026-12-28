import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { firstRest, rest, swing, thrown, type Rack } from '../comics';
import { prefersReducedMotion } from './geometry';
import { turnTo } from './Rack';

/** How far a finger moves to turn the rack by one column. */
const perColumn = (rack: Rack) => Math.max(40, (rack.r * rack.step * Math.PI) / 180);

/**
 * How the rack turns: a spring towards a resting place, or under a finger until it is let go. The
 * turning is set on the element itself (`turning`), frame by frame; only a change of the column in
 * front (`middle`) renders the rack again.
 */
export function useRackMotion(rack: Rack | null, startAt: (rack: Rack) => number | null, onRest: (at: number) => void) {
  const turning = useRef<HTMLDivElement>(null);
  const rackRef = useRef(rack);
  rackRef.current = rack;
  const told = useRef(onRest);
  told.current = onRest;
  const start = useRef(startAt);
  const opened = useRef(false);
  const position = useRef(0);
  const speed = useRef(0);
  const target = useRef(0);
  const frame = useRef(0);
  const [middle, setMiddle] = useState(0);
  const [resting, setResting] = useState(0);

  const show = useCallback((at: number) => {
    position.current = at;
    if (turning.current && rackRef.current) turnTo(turning.current, rackRef.current, at);
    setMiddle(Math.round(at));
  }, []);

  const run = useCallback(
    (to: number) => {
      target.current = to;
      cancelAnimationFrame(frame.current);
      setResting(to);
      told.current(to);
      if (prefersReducedMotion()) {
        speed.current = 0;
        return show(to);
      }
      let last = performance.now();
      const tick = (now: number) => {
        const next = swing(position.current, speed.current, to, (now - last) / 1000);
        last = now;
        speed.current = next.speed;
        if (Math.abs(next.speed) < 0.02 && Math.abs(next.position - to) < 0.002) {
          speed.current = 0;
          return show(to);
        }
        show(next.position);
        frame.current = requestAnimationFrame(tick);
      };
      frame.current = requestAnimationFrame(tick);
    },
    [show],
  );
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  // It opens with a turn, or where it was left. A screen turned on its side may need another rack,
  // which rests elsewhere.
  const shape = rack ? `${rack.tiers} ${rack.columns}` : null;
  useLayoutEffect(() => {
    const now = rackRef.current;
    if (!shape || !now) return;
    const from = opened.current ? position.current : start.current(now);
    opened.current = true;
    const to = from === null ? firstRest(now) : rest(now, from);
    show(from === null && !prefersReducedMotion() ? to - 2.5 : to);
    run(to);
  }, [shape, run, show]);
  // Pockets just drawn take the rack's present turn.
  useLayoutEffect(() => {
    if (turning.current && rackRef.current) turnTo(turning.current, rackRef.current, position.current);
  });

  const turn = useCallback(
    (by: 1 | -1) => {
      if (rackRef.current) run(rest(rackRef.current, target.current, by));
    },
    [run],
  );

  const drag = useRef<{ x: number; from: number; moved: boolean; track: { x: number; t: number }[] } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    drag.current = { x: e.clientX, from: position.current, moved: false, track: [{ x: e.clientX, t: e.timeStamp }] };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !rack) return;
    if (!d.moved) {
      if (Math.abs(e.clientX - d.x) < 8) return;
      d.moved = true;
      d.x = e.clientX;
      d.from = position.current;
      cancelAnimationFrame(frame.current);
      // From here the pointer is the rack's, so letting go opens no comic.
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    d.track = [...d.track.filter((p) => e.timeStamp - p.t < 90), { x: e.clientX, t: e.timeStamp }];
    // With reduced motion the rack does not follow the finger; it steps when let go.
    if (!prefersReducedMotion()) show(d.from - (e.clientX - d.x) / perColumn(rack));
  };
  const onPointerEnd = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved || !rack) return;
    if (prefersReducedMotion()) return void turn(e.clientX < d.x ? 1 : -1);
    const first = d.track[0]!;
    const seconds = (e.timeStamp - first.t) / 1000;
    speed.current = seconds > 0 && e.type === 'pointerup' ? Math.max(-40, Math.min(40, -(e.clientX - first.x) / perColumn(rack) / seconds)) : 0;
    run(thrown(rack, position.current, speed.current));
  };

  return { turning, middle, resting, turn, pointer: { onPointerDown, onPointerMove, onPointerUp: onPointerEnd, onPointerCancel: onPointerEnd } };
}
