import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Book } from '../src/library';

/**
 * A rack of invented comics for the comics corner's tests: made-up heroes, drawn here as SVG. They
 * are answered in the browser in place of the sample library's files, so nothing is written to disk.
 */

const lettering = readFileSync(createRequire(import.meta.url).resolve('@fontsource/bangers/files/bangers-latin-400-normal.woff2')).toString('base64');
const FONT = `<style>@font-face{font-family:Bangers;src:url(data:font/woff2;base64,${lettering}) format('woff2')}</style>`;

const INK = '#17131f';
const P: Record<string, string> = { red: '#f0433a', blue: '#2b8fe0', yellow: '#ffd12e', teal: '#17b6a4', pink: '#ff7fb0', purple: '#7a4fd0', orange: '#ff8a26', green: '#5cc24a', cream: '#fff6dc', night: '#24306e' };
const s = `stroke="${INK}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"`;
const eyes = (x: number, y: number, d = 26, r = 12) => `<g><circle cx="${x - d / 2}" cy="${y}" r="${r}" fill="#fff" ${s}/><circle cx="${x + d / 2}" cy="${y}" r="${r}" fill="#fff" ${s}/><circle cx="${x - d / 2 + 2}" cy="${y + 1}" r="4.5" fill="${INK}"/><circle cx="${x + d / 2 + 2}" cy="${y + 1}" r="4.5" fill="${INK}"/></g>`;
const smile = (x: number, y: number, w = 24) => `<path d="M${x - w / 2} ${y}q${w / 2} ${w * 0.7} ${w} 0" fill="none" ${s}/>`;
const cape = (c: string) => `<path d="M70 170Q30 240 22 285H178Q172 235 130 170Z" fill="${c}" ${s}/>`;
const HERO: Record<string, (c: string, k: string) => string> = {
  robot: (c, k) => `${cape(k)}<rect x="62" y="190" width="76" height="72" rx="10" fill="${c}" ${s}/><rect x="56" y="118" width="88" height="66" rx="14" fill="${c}" ${s}/><path d="M100 118V98" ${s}/><circle cx="100" cy="92" r="8" fill="${k}" ${s}/>${eyes(100, 146, 36, 14)}<path d="M80 170H120" ${s}/><circle cx="100" cy="222" r="13" fill="${P.yellow}" ${s}/>`,
  cat: (c, k) => `${cape(k)}<ellipse cx="100" cy="232" rx="42" ry="46" fill="${c}" ${s}/><path d="M56 150L58 96L84 116Q100 110 116 116L142 96L144 150Q142 188 100 188T56 150Z" fill="${c}" ${s}/><path d="M58 134H142V156H58Z" fill="${k}" ${s}/>${eyes(100, 145, 36, 10)}<path d="M94 164H106L100 171Z" fill="${INK}"/>${smile(100, 172, 18)}`,
  rocket: (c, k) => `<path d="M74 262L100 296L126 262Z" fill="${P.orange}" ${s}/><path d="M66 222L36 262L70 258ZM134 222L164 262L130 258Z" fill="${k}" ${s}/><path d="M100 92Q146 140 134 262H66Q54 140 100 92Z" fill="${c}" ${s}/><circle cx="100" cy="172" r="26" fill="#cfeeff" ${s}/>${eyes(100, 170, 20, 7)}${smile(100, 182, 12)}`,
  monster: (c, k) => `<path d="M44 290Q34 130 100 120T156 290Z" fill="${c}" ${s}/><path d="M66 134L52 100L84 122ZM134 134L148 100L116 122Z" fill="${k}" ${s}/><circle cx="100" cy="168" r="24" fill="#fff" ${s}/><circle cx="104" cy="170" r="9" fill="${INK}"/><path d="M70 212Q100 244 130 212Z" fill="${INK}"/><path d="M80 216l7 11 7-9zM106 219l7 9 7-12z" fill="#fff"/>`,
  octo: (c, k) => `<path d="M52 230Q22 250 30 290M74 240Q56 262 62 296M126 240Q144 262 138 296M148 230Q178 250 170 290" fill="none" stroke="${INK}" stroke-width="26" stroke-linecap="round"/><path d="M52 230Q22 250 30 290M74 240Q56 262 62 296M126 240Q144 262 138 296M148 230Q178 250 170 290" fill="none" stroke="${c}" stroke-width="16" stroke-linecap="round"/><path d="M46 232Q36 112 100 110T154 232Q100 262 46 232Z" fill="${c}" ${s}/><path d="M62 128Q100 92 138 128L132 140Q100 122 68 140Z" fill="${k}" ${s}/>${eyes(100, 178, 42, 15)}${smile(100, 204, 30)}`,
  moon: (c, k) => `<circle cx="100" cy="192" r="66" fill="${c}" ${s}/><circle cx="66" cy="222" r="9" fill="${k}" ${s}/><circle cx="138" cy="164" r="7" fill="${k}" ${s}/>${eyes(100, 184, 40, 14)}${smile(100, 210, 34)}<path d="M52 146Q100 96 148 146" fill="none" stroke="${INK}" stroke-width="16"/><path d="M52 146Q100 96 148 146" fill="none" stroke="${k}" stroke-width="7"/>`,
  mushroom: (c, k) => `<path d="M72 206H128L136 284H64Z" fill="${P.cream}" ${s}/><path d="M34 206Q36 116 100 112T166 206Q100 224 34 206Z" fill="${c}" ${s}/><circle cx="76" cy="152" r="12" fill="${k}" ${s}/><circle cx="122" cy="142" r="9" fill="${k}" ${s}/><circle cx="136" cy="182" r="10" fill="${k}" ${s}/>${eyes(100, 238, 28, 11)}${smile(100, 258, 18)}`,
};
const BACK: Record<string, (a: string, b: string) => string> = {
  rays: (a, b) => `<rect width="200" height="300" fill="${a}"/>${Array.from({ length: 12 }, (_, i) => { const t = (i * 30 * Math.PI) / 180, u = ((i * 30 + 14) * Math.PI) / 180; return `<path d="M100 180L${100 + 320 * Math.cos(t)} ${180 + 320 * Math.sin(t)}L${100 + 320 * Math.cos(u)} ${180 + 320 * Math.sin(u)}Z" fill="${b}"/>`; }).join('')}`,
  dots: (a, b) => `<rect width="200" height="300" fill="${a}"/>${Array.from({ length: 150 }, (_, i) => { const y = 120 + Math.floor(i / 11) * 14, x = (i % 11) * 20 + (Math.floor(i / 11) % 2) * 10; return `<circle cx="${x}" cy="${y}" r="${Math.min(8, (y - 100) / 24)}" fill="${b}"/>`; }).join('')}`,
  city: (a, b) => `<rect width="200" height="300" fill="${a}"/><path d="M0 300V190H28V160H58V205H84V140H112V198H138V170H170V210H200V300Z" fill="${b}"/>${[12, 40, 96, 150, 182].map((x, i) => `<rect x="${x}" y="${200 + (i % 2) * 14}" width="8" height="11" fill="${P.yellow}"/>`).join('')}`,
};
const COMICS: [title: string, hero: string, skin: string, trim: string, back: string, a: string, b: string][] = [
  ['CAPTAIN|CABBAGE', 'cat', 'green', 'red', 'rays', 'yellow', 'orange'], ['BOLT &|BEEP', 'robot', 'blue', 'red', 'dots', 'pink', 'purple'], ['MOON|PATROL', 'moon', 'yellow', 'red', 'city', 'night', 'purple'],
  ['THE INK|SQUID', 'octo', 'purple', 'yellow', 'rays', 'teal', 'blue'], ['SPROUT|SQUAD', 'mushroom', 'red', 'cream', 'dots', 'green', 'teal'], ['ROCKET|RADISH', 'rocket', 'red', 'yellow', 'rays', 'blue', 'night'],
  ['GRUMBLE|TOWN', 'monster', 'orange', 'purple', 'city', 'teal', 'night'], ['NINE|LIVES', 'cat', 'orange', 'blue', 'dots', 'cream', 'yellow'], ['TIN|HEART', 'robot', 'pink', 'teal', 'city', 'orange', 'red'],
  ['DEEP|BLUE', 'octo', 'orange', 'pink', 'dots', 'blue', 'night'], ['STAR|BISCUIT', 'rocket', 'cream', 'pink', 'city', 'purple', 'night'], ['BIG|FUZZ', 'monster', 'pink', 'yellow', 'rays', 'green', 'teal'],
  ['LUNAR|LUNCH', 'moon', 'cream', 'orange', 'rays', 'pink', 'red'], ['SPORE|WARS', 'mushroom', 'purple', 'yellow', 'rays', 'orange', 'yellow'], ['COPPER|CLUB', 'robot', 'orange', 'blue', 'rays', 'cream', 'teal'],
  ['THE CAPED|CLAW', 'cat', 'purple', 'yellow', 'city', 'red', 'night'], ['TENTACLE|TIME', 'octo', 'green', 'red', 'city', 'yellow', 'orange'], ['BLAST|OFF!', 'rocket', 'teal', 'orange', 'dots', 'yellow', 'orange'],
  ['ONE-EYED|WILL', 'monster', 'teal', 'red', 'dots', 'purple', 'night'], ['FULL|MOON FIVE', 'moon', 'teal', 'yellow', 'dots', 'red', 'night'],
];

const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1200" viewBox="0 0 200 300">${FONT}${body}</svg>`;
const words = (text: string, x: number, y: number, size: number, fill = '#fff', turn = 0) =>
  `<text x="${x}" y="${y}" font-family="Bangers" font-size="${size}" text-anchor="middle" fill="${fill}" stroke="${INK}" stroke-width="${size / 5}" paint-order="stroke" stroke-linejoin="round" letter-spacing="1" transform="rotate(${turn} 100 50)">${text}</text>`;

function coverArt(i: number): string {
  const [title, hero, skin, trim, back, a, b] = COMICS[i % COMICS.length]!;
  const light = ['yellow', 'cream', 'pink', 'orange'].includes(a);
  const lines = title.replace(/&/g, '&amp;').split('|');
  const size = (l: string) => Math.min(52, 330 / Math.max(4, l.replace('&amp;', '&').length));
  return svg(`${BACK[back]!(P[a]!, P[b]!)}${HERO[hero]!(P[skin]!, P[trim]!)}${lines.map((l, n) => words(l, 100, 44 + n * 42, size(l), light ? '#fff' : P.yellow, n ? 2 : -3)).join('')}`);
}

/** Three panels: a wide one over two. */
const PANELS = [[0.04, 0.03, 0.92, 0.45], [0.04, 0.51, 0.45, 0.46], [0.51, 0.51, 0.45, 0.46]];
function pageArt(i: number, n: number): string {
  const [, hero, skin, trim, , a, b] = COMICS[i % COMICS.length]!;
  const panel = ([x, y, w, h]: number[], k: number) => {
    const [px, py, pw, ph] = [x! * 200, y! * 300, w! * 200, h! * 300];
    const scale = Math.min(pw / 200, ph / 300) * 1.1;
    return `<svg x="${px}" y="${py}" width="${pw}" height="${ph}"><rect width="100%" height="100%" fill="${P[k === 1 ? b : a]}"/><g transform="translate(${pw / 2 - 100 * scale} ${ph - 292 * scale}) scale(${scale})">${HERO[hero]!(P[skin]!, P[trim]!)}</g></svg><rect x="${px}" y="${py}" width="${pw}" height="${ph}" fill="none" ${s}/>`;
  };
  return svg(`<rect width="200" height="300" fill="#fff"/>${PANELS.map(panel).join('')}${words(['ZOOM!', 'BONK!', 'WHAT?', 'HA!'][n % 4]!, 60, 40, 24, P.yellow)}`);
}

const FORMAT = 'story-shelf-demo/1';
const PAGES = ['p000.webp', 'p001.webp', 'p002.webp', 'p003.webp', 'p004.webp', 'p005.webp'];
export const comicTitle = (i: number) => {
  const plain = COMICS[i % COMICS.length]![0].replaceAll('|', ' ').toLowerCase();
  return plain.replace(/(^|[ -])[a-z]/g, (c) => c.toUpperCase());
};

/** More of a book's fields (src/library.ts), as the shelf would give them. */
type Extra = Partial<Pick<Book, 'alsoAs' | 'status' | 'series' | 'seriesShort' | 'seriesOrder' | 'volume' | 'boxArt'>>;

/** Puts `n` invented comics (at most twenty) in the sample library, beside its own books, and `stories` invented storybooks; `first` adds to the first comic's fields, or to each one's by its number; `tale` to each storybook's. */
export async function stockRack(page: Page, n: number, first: Extra | ((i: number) => Extra) = {}, stories = 0, tale: (i: number) => Extra = () => ({})): Promise<void> {
  const comics = Array.from({ length: n }, (_, i) => ({ id: `rack-${i}`, title: comicTitle(i), cloth: '#24306e', order: 100 + i, kind: 'Comic', ...(typeof first === 'function' ? first(i) : i === 0 ? first : {}), editions: [{ id: 'ink', label: 'Comic', pages: PAGES.length, bytes: 1, version: 'v1' }] }));
  const tales = Array.from({ length: stories }, (_, i) => ({ id: `story-${i}`, title: `Invented Story ${i + 1}`, cloth: ['#6f8a5a', '#9a6b78', '#577091'][i % 3]!, order: 10 + i, kind: ['Bedtime verse', 'Counting', 'Adventure', 'Seasons', 'Animals', 'Machines', 'Cooking', 'Weather', 'Songs', 'Riddles'][i % 10]!, ...tale(i), editions: [{ id: 'ink', label: 'Ink', pages: PAGES.length, bytes: 1, version: 'v1' }] }));
  const books = [...comics, ...tales];
  const headers = { 'Access-Control-Allow-Origin': '*' };
  await page.context().route(/127\.0\.0\.1:8788\/shelf\.json/, async (route) => {
    const shelf = (await (await route.fetch()).json()) as { books: unknown[] };
    await route.fulfill({ json: { ...shelf, books: [...shelf.books, ...books] }, headers });
  });
  await page.context().route(/127\.0\.0\.1:8788\/(rack|story)-\d+\//, async (route) => {
    const [, id, n, file] = /((?:rack|story)-(\d+))\/ink\/([^?]+)/.exec(route.request().url())!;
    const i = Number(n);
    if (file === 'manifest.json') {
      const { editions: _, ...book } = books.find((b) => b.id === id)!;
      return route.fulfill({ json: { format: FORMAT, book: book.id, ...book, edition: 'ink', label: 'Comic', pages: PAGES, size: 1600, trim: [6, 9], panels: Object.fromEntries(PAGES.slice(1, 5).map((p) => [p, PANELS])), bytes: 1 }, headers });
    }
    const at = PAGES.indexOf(file!);
    const body = at === 0 ? coverArt(i) : at === PAGES.length - 1 ? svg(`<rect width="200" height="300" fill="${P.night}"/>${words('THE END', 100, 150, 40, P.yellow)}`) : pageArt(i, at);
    return route.fulfill({ body, contentType: 'image/svg+xml', headers });
  });
}
