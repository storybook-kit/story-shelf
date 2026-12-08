/** Cream lettering on a dark cloth, dark lettering on a light one. */
export function inkFor(cloth: string): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(cloth);
  if (!m) return '#fbf3e2';
  const [r, g, b] = m.slice(1).map((h) => {
    const c = parseInt(h, 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.35 ? '#2e2016' : '#fbf3e2';
}

/** Cloth colours offered for a new book. */
export const CLOTHS = ['#5f7a6e', '#b5835a', '#56708f', '#9a6b78', '#7d5a44', '#6f7f4f', '#8c4f4a', '#4f5d75'];
