/** Width and height of a PNG, JPEG or WebP, from its header; null for anything else. */
export function imageSize(buf: Uint8Array): { w: number; h: number } | null {
  if (buf.length < 30) return null;
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (buf[0] === 0x89 && buf[1] === 0x50) return { w: dv.getUint32(16), h: dv.getUint32(20) };
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 <= buf.length) {
      if (buf[i] !== 0xff) break;
      const marker = buf[i + 1]!;
      const len = dv.getUint16(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { h: dv.getUint16(i + 5), w: dv.getUint16(i + 7) };
      i += 2 + len;
    }
  }
  if (String.fromCharCode(...buf.slice(8, 12)) === 'WEBP') {
    const kind = String.fromCharCode(...buf.slice(12, 16));
    if (kind === 'VP8X') return { w: 1 + (buf[24]! | (buf[25]! << 8) | (buf[26]! << 16)), h: 1 + (buf[27]! | (buf[28]! << 8) | (buf[29]! << 16)) };
    if (kind === 'VP8 ') return { w: dv.getUint16(26, true) & 0x3fff, h: dv.getUint16(28, true) & 0x3fff };
    if (kind === 'VP8L') {
      const b = dv.getUint32(21, true);
      return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1 };
    }
  }
  return null;
}
