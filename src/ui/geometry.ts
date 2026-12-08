import { useEffect, useState } from 'react';
import type { Mode } from '../flip';

export const BAR_TOP = 56;
export const BAR_BOTTOM = 72;

export interface Geometry {
  mode: Mode;
  /** One page's side, in CSS pixels (the pages are square). */
  page: number;
  /** Where a closed book's cover is centred in the reading room. */
  cx: number;
  cy: number;
}

export function readerGeometry(vw: number, vh: number): Geometry {
  const stage = vh - BAR_TOP - BAR_BOTTOM;
  const spread = vw >= 640 && vw / stage > 1.25;
  const page = Math.floor(spread ? Math.min((vw - 96) / 2, stage - 40) : Math.min(vw - 32, stage - 32));
  return { mode: spread ? 'spread' : 'single', page: Math.max(120, page), cx: vw / 2, cy: BAR_TOP + stage / 2 };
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

export const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
