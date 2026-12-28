import { useEffect, useLayoutEffect, useState } from 'react';
import type { Mode } from '../flip';

export const BAR_TOP = 56;
export const BAR_BOTTOM = 72;

export interface Geometry {
  mode: Mode;
  /** One page's width and height, in CSS pixels. */
  page: number;
  height: number;
  /** Where a closed book's cover is centred in the reading room. */
  cx: number;
  cy: number;
}

/** Two pages side by side where they come out large enough, one at a time otherwise. `aspect` is a page's width over its height. */
export function readerGeometry(vw: number, vh: number, aspect = 1): Geometry {
  const stage = vh - BAR_TOP - BAR_BOTTOM;
  const spread = vw >= 640 && vw / stage > Math.max(1, 1.25 * aspect);
  const fit = Math.floor(spread ? Math.min((vw - 96) / 2, (stage - 40) * aspect) : Math.min(vw - 32, (stage - 32) * aspect));
  const page = Math.max(120, fit);
  return { mode: spread ? 'spread' : 'single', page, height: Math.round(page / aspect), cx: vw / 2, cy: BAR_TOP + stage / 2 };
}

export function useViewport(): { vw: number; vh: number } {
  const read = () => ({ vw: window.innerWidth, vh: window.innerHeight });
  const [size, setSize] = useState(read);
  useEffect(() => {
    const on = () => setSize(read());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return size;
}

/** An element's inside width and height, followed as it changes; null until it has been measured. */
export function useSize(ref: React.RefObject<HTMLElement | null>): { w: number; h: number } | null {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, [ref]);
  return size;
}

export const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
