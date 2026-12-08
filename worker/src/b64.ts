const enc = new TextEncoder();

export const utf8 = (s: string): Uint8Array<ArrayBuffer> => enc.encode(s) as Uint8Array<ArrayBuffer>;

// The runtime's own base64 when it has it (TC39's Uint8Array.fromBase64 and toBase64): a copy's
// pieces are tens of kilobytes, and a loop over each character in JavaScript costs a millisecond of
// CPU every 60 KB or so.
type Native = { fromBase64?: (s: string, o: { alphabet: 'base64url' }) => Uint8Array };
const nativeFrom = (Uint8Array as unknown as Native).fromBase64;
const nativeTo = (Uint8Array.prototype as unknown as { toBase64?: (o: { alphabet: 'base64url'; omitPadding: boolean }) => string }).toBase64;

export function b64url(bytes: ArrayBuffer | Uint8Array): string {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (nativeTo) return nativeTo.call(u, { alphabet: 'base64url', omitPadding: true });
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64(s: string): Uint8Array<ArrayBuffer> {
  if (nativeFrom) return nativeFrom.call(Uint8Array, s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), { alphabet: 'base64url' }) as Uint8Array<ArrayBuffer>;
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '='));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** SHA-256 as base64url. */
export async function sha256(text: string): Promise<string> {
  return b64url(await crypto.subtle.digest('SHA-256', utf8(text)));
}

/** A random secret: `bytes` random bytes, base64url. */
export const randomSecret = (bytes = 32): string => b64url(crypto.getRandomValues(new Uint8Array(bytes)));
