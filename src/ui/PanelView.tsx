import { useEffect, useRef, useState } from 'react';
import type { Box } from '../shape';
import { originOf } from '../images';
import { placePage } from '../views';
import { useSize } from './geometry';

/**
 * One view of a page, as large as its space allows, with the rest of the page hidden. The next view
 * of the same page is reached by moving over it; another page fades in.
 */
export function PanelView({ src, box, aspect, alt }: { src: string | null; box: Box; aspect: number; alt: string }) {
  const space = useRef<HTMLDivElement>(null);
  const size = useSize(space);

  // Only a step from one view to the next moves: a new page, or a screen turned on its side, is laid
  // out at its view without coming from somewhere else.
  const layout = `${src} ${size?.w} ${size?.h}`;
  const [settled, setSettled] = useState<string | null>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setSettled(layout));
    return () => cancelAnimationFrame(frame);
  }, [layout]);

  const at = size && placePage(box, aspect, size.w, size.h);
  // The image keeps the whole page's size, and a view is reached by moving and scaling it.
  const whole = size ? Math.min(size.w, size.h * aspect) : 0;
  const [x, y, w, h] = box;
  return (
    <div className="panel-view" ref={space}>
      {src && at ? (
        <img
          key={src}
          className={settled === layout ? 'settled' : undefined}
          src={src}
          crossOrigin={originOf(src)}
          alt={alt}
          draggable={false}
          onContextMenu={(e) => e.preventDefault()}
          style={{
            width: whole,
            height: whole / aspect,
            transform: `translate(${at.x}px, ${at.y}px) scale(${at.width / whole})`,
            clipPath: `inset(${y * 100}% ${Math.max(0, 1 - x - w) * 100}% ${Math.max(0, 1 - y - h) * 100}% ${x * 100}%)`,
          }}
        />
      ) : (
        <div className="panel-wait" />
      )}
    </div>
  );
}
