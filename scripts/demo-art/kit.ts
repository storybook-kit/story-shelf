/**
 * The drawing kit for the demo's invented books (scripts/demo-books.ts): flat shapes as SVG.
 * A page is 1600 units square and a spread 3200 by 1600. A figure stands on its own 0,0 (its feet,
 * or the point it hangs from) and `at` places it. Text goes in the top 480 units, figures below.
 */
export type Art = { w: 1600 | 3200; svg: string };

const el = (x: number, y: number, rx: number, ry: number, f: string, e = '') => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${f}" ${e}/>`;
const p = (d: string, f: string, e = '') => `<path d="${d}" fill="${f}" ${e}/>`;
const box = (x: number, y: number, w: number, h: number, f: string, r = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}"/>`;
const line = (d: string, c: string, w: number) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
export const at = (x: number, y: number, s: number, g: string, flip = false) => `<g transform="translate(${x} ${y}) scale(${flip ? -s : s} ${s})">${g}</g>`;
export const turned = (deg: number, g: string) => `<g transform="rotate(${deg})">${g}</g>`;
/** The same figure at several places: [x, y, scale]. */
export const many = (g: string, spots: [number, number, number][]) => spots.map(([x, y, s]) => at(x, y, s, g)).join('');

// ---- Figures. Animals stand about 560 tall.
type Pose = { arm?: 'up' | 'down' | 'bell'; sleepy?: boolean };
const arms = (c: string, arm: Pose['arm']) =>
  (arm === 'up' ? p('M110 -220 C190 -260 220 -330 210 -380 C200 -410 160 -410 158 -378 C152 -330 130 -290 80 -260 Z', c) : p('M120 -220 C180 -180 180 -110 150 -80 C128 -66 108 -84 116 -108 C122 -140 108 -170 84 -190 Z', c)) +
  (arm === 'bell' ? p('M-120 -220 C-200 -230 -250 -280 -262 -330 C-266 -360 -230 -372 -216 -344 C-200 -310 -160 -290 -90 -270 Z', c) : p('M-120 -220 C-180 -180 -180 -110 -150 -80 C-128 -66 -108 -84 -116 -108 C-122 -140 -108 -170 -84 -190 Z', c));
const scarf = (c: string) => p('M-120 -296 C-60 -256 60 -256 120 -296 C130 -270 124 -250 112 -240 C50 -206 -50 -206 -112 -240 C-124 -250 -130 -270 -120 -296 Z', c) + p('M54 -236 l58 -14 l14 118 l-58 10 Z', c) + line('M66 -160 l54 -10', '#f0c987', 10);
const eyes = (sleepy: boolean | undefined, lid: string) => (sleepy ? line('M-88 -396 q18 16 36 0 M52 -396 q18 16 36 0', lid, 7) : el(-70, -398, 15, 17, '#fff') + el(70, -398, 15, 17, '#fff') + el(-67, -396, 8, 10, '#1b1a1e') + el(73, -396, 8, 10, '#1b1a1e'));
const smile = line('M0 -314 v14 M-26 -300 q13 14 26 0 q13 14 26 0', '#3a373d', 6);

export const badger = (o: Pose = {}) =>
  p('M-150 -60 C-240 -70 -250 -150 -190 -170 C-170 -130 -150 -120 -120 -110 Z', '#5c5a60') + el(-70, -12, 62, 26, '#2f2d33') + el(70, -12, 62, 26, '#2f2d33') + el(0, -150, 152, 150, '#6d6a72') + el(0, -130, 100, 112, '#d9d2c6') + arms('#4a474f', o.arm) +
  el(-98, -478, 38, 38, '#2f2d33') + el(98, -478, 38, 38, '#2f2d33') + el(-98, -474, 18, 18, '#e9e2d6') + el(98, -474, 18, 18, '#e9e2d6') + el(0, -390, 142, 122, '#f6f1e6') +
  p('M-44 -506 C-100 -490 -128 -420 -106 -330 C-92 -300 -60 -306 -50 -336 C-34 -390 -30 -450 -44 -506 Z', '#2f2d33') + p('M44 -506 C100 -490 128 -420 106 -330 C92 -300 60 -306 50 -336 C34 -390 30 -450 44 -506 Z', '#2f2d33') +
  eyes(o.sleepy, '#f6f1e6') + el(0, -334, 28, 20, '#1b1a1e') + smile + scarf('#c8553d');

/** Any other standing animal: its fur, belly, ears, and what it wears. */
export const animal = (a: { fur: string; dark: string; belly: string; ears: 'long' | 'point' | 'round'; scarf?: string; tail?: 'puff' | 'brush' }, o: Pose = {}) =>
  (a.tail === 'brush' ? p('M-120 -60 C-300 -40 -330 -220 -230 -270 C-240 -180 -180 -150 -110 -130 Z', a.fur) + p('M-262 -205 C-262 -240 -250 -262 -230 -270 C-236 -230 -226 -200 -205 -180 Z', a.belly) : a.tail === 'puff' ? el(-150, -70, 46, 46, a.belly) : '') +
  el(-70, -12, 62, 26, a.dark) + el(70, -12, 62, 26, a.dark) + el(0, -150, 146, 150, a.fur) + el(0, -130, 94, 110, a.belly) + arms(a.dark, o.arm) +
  (a.ears === 'long'
    ? el(-62, -590, 36, 130, a.fur, 'transform="rotate(-8 -62 -500)"') + el(62, -590, 36, 130, a.fur, 'transform="rotate(8 62 -500)"') + el(-62, -586, 17, 96, '#eab9a6', 'transform="rotate(-8 -62 -500)"') + el(62, -586, 17, 96, '#eab9a6', 'transform="rotate(8 62 -500)"')
    : a.ears === 'point'
      ? p('M-134 -420 L-118 -570 L-24 -490 Z', a.fur) + p('M134 -420 L118 -570 L24 -490 Z', a.fur) + p('M-110 -460 L-106 -534 L-60 -492 Z', a.dark) + p('M110 -460 L106 -534 L60 -492 Z', a.dark)
      : el(-98, -478, 44, 44, a.fur) + el(98, -478, 44, 44, a.fur) + el(-98, -474, 22, 22, a.belly) + el(98, -474, 22, 22, a.belly)) +
  el(0, -390, 142, 120, a.fur) + el(0, -330, 78, 54, a.belly) + (o.sleepy ? eyes(true, '#33281f') : el(-64, -398, 14, 18, '#1b1a1e') + el(64, -398, 14, 18, '#1b1a1e') + el(-60, -404, 5, 6, '#fff') + el(68, -404, 5, 6, '#fff')) +
  el(0, -346, 22, 16, '#1b1a1e') + smile + (a.scarf ? scarf(a.scarf) : '');
export const rabbit = (o?: Pose) => animal({ fur: '#c9a27c', dark: '#b08a66', belly: '#f4e6d2', ears: 'long', tail: 'puff', scarf: '#5d7a4a' }, o);
export const fox = (o?: Pose) => animal({ fur: '#d9793f', dark: '#8a4a2c', belly: '#fbeedd', ears: 'point', tail: 'brush', scarf: '#3f6f7a' }, o);
export const bear = (o?: Pose) => animal({ fur: '#8a6243', dark: '#6d4b32', belly: '#d9b98f', ears: 'round' }, o);
export const cat = (o?: Pose) => animal({ fur: '#8e93a3', dark: '#6b7082', belly: '#eceaf0', ears: 'point' }, o);

/** Captain Puddle: a frog in a yellow rain hat. */
export const frog = (o: Pose = {}) =>
  el(-80, -12, 78, 26, '#4f7d4a') + el(80, -12, 78, 26, '#4f7d4a') + el(0, -150, 150, 150, '#6fa05a') + el(0, -130, 100, 112, '#dfe9b8') + arms('#4f7d4a', o.arm) + el(0, -360, 168, 116, '#6fa05a') + el(-88, -456, 48, 48, '#6fa05a') + el(88, -456, 48, 48, '#6fa05a') +
  (o.sleepy ? line('M-112 -452 q24 18 48 0 M64 -452 q24 18 48 0', '#33281f', 8) : el(-88, -456, 30, 30, '#fff') + el(88, -456, 30, 30, '#fff') + el(-84, -452, 15, 18, '#1b1a1e') + el(92, -452, 15, 18, '#1b1a1e')) +
  line('M-84 -336 q84 56 168 0', '#33502f', 8) + p('M-190 -470 C-120 -520 120 -520 190 -470 C130 -492 -130 -492 -190 -470 Z', '#d99a2b') + p('M-120 -496 C-110 -620 110 -620 120 -496 Z', '#f2c14e');
export const mouse = line('M44 -20 C110 -10 120 -70 160 -60', '#b98a6a', 9) + el(0, -56, 50, 56, '#b98a6a') + el(0, -44, 30, 38, '#f0dcc4') + el(-40, -164, 32, 32, '#b98a6a') + el(40, -164, 32, 32, '#b98a6a') + el(-40, -162, 18, 18, '#e9b7a4') + el(40, -162, 18, 18, '#e9b7a4') + el(0, -126, 50, 44, '#b98a6a') + el(-18, -130, 6, 8, '#1b1a1e') + el(18, -130, 6, 8, '#1b1a1e') + el(0, -110, 8, 6, '#1b1a1e') + line('M-12 -100 q12 10 24 0', '#5c3f2e', 4);
export const owl = (awake = false) =>
  el(0, -210, 190, 230, '#8d6a4c') + el(0, -160, 120, 160, '#d9bd96') + p('M-170 -380 L-120 -500 L-60 -400 Z', '#8d6a4c') + p('M170 -380 L120 -500 L60 -400 Z', '#8d6a4c') + el(-70, -330, 74, 74, '#fbf3e4') + el(70, -330, 74, 74, '#fbf3e4') +
  (awake ? el(-64, -328, 32, 34, '#33281f') + el(64, -328, 32, 34, '#33281f') + el(-54, -340, 10, 11, '#fff') + el(74, -340, 10, 11, '#fff') : line('M-104 -326 q34 30 68 0 M36 -326 q34 30 68 0', '#33281f', 11)) +
  p('M-20 -290 h40 l-20 40 Z', '#e2a83b') + p('M-180 -260 C-250 -160 -210 -50 -130 -30 C-150 -110 -150 -190 -140 -260 Z', '#75563c') + p('M180 -260 C250 -160 210 -50 130 -30 C150 -110 150 -190 140 -260 Z', '#75563c');
export const duck = p('M-150 -130 C-190 -190 -160 -200 -110 -170 C-60 -200 60 -200 110 -110 C130 -30 -100 -10 -130 -60 Z', '#f2c14e') + el(84, -216, 66, 62, '#f2c14e') + p('M140 -226 C200 -226 206 -196 140 -190 Z', '#e07b39') + el(98, -228, 8, 10, '#1b1a1e') + p('M-70 -130 C-20 -160 40 -140 50 -100 C10 -70 -50 -80 -70 -130 Z', '#d99a2b') + line('M-20 -34 v34 h22 M34 -36 v36 h22', '#e07b39', 10);
export const snail = (asleep = false) => (asleep ? '' : p('M-170 0 C-60 -50 90 -40 150 -60 C170 -130 230 -120 226 -60 C220 0 150 0 -170 0 Z', '#d9b98f') + line('M196 -104 l14 -60 M214 -98 l34 -46', '#d9b98f', 10) + el(210, -166, 10, 10, '#33281f') + el(250, -146, 10, 10, '#33281f') + line('M196 -46 q12 10 24 0', '#6b4a2f', 5)) + el(0, -118, 122, 118, '#b0703f') + line('M86 -110 C80 -200 -90 -200 -84 -100 C-80 -30 50 -40 46 -112 C42 -160 -40 -160 -38 -108 C-36 -80 4 -80 4 -106', '#e3b27a', 16);
export const bird = p('M-110 -70 C-190 -90 -200 -60 -230 -50 C-190 -20 -140 -20 -100 -40 Z', '#3f7590') + el(-20, -80, 104, 76, '#5f93a8') + el(10, -58, 66, 48, '#f3e0c8') + el(66, -138, 54, 50, '#5f93a8') + p('M112 -150 L156 -136 L112 -122 Z', '#e2a83b') + el(80, -146, 7, 9, '#1b1a1e') + p('M-70 -110 C-30 -130 30 -110 20 -70 C-20 -40 -70 -60 -70 -110 Z', '#3f7590') + line('M-10 -8 v30 M20 -10 v32', '#8a5a24', 7);
export const bee = el(-24, -64, 44, 58, '#e9f2f5', 'opacity=".85" transform="rotate(-24 -24 -64)"') + el(30, -64, 44, 58, '#e9f2f5', 'opacity=".85" transform="rotate(20 30 -64)"') + el(0, 0, 78, 54, '#f2c14e') + p('M-30 -50 C-38 -20 -38 20 -30 50 L-6 54 C-12 20 -12 -20 -6 -54 Z', '#33281f') + p('M22 -52 C16 -20 16 20 22 52 L44 44 C42 20 42 -20 44 -44 Z', '#33281f') + el(-56, -8, 7, 8, '#33281f') + line('M-58 12 q8 8 16 2', '#33281f', 4);

// ---- Things.
export const bell = line('M0 -30 v30', '#6b4a2f', 14) + el(0, 178, 24, 24, '#8a5a24') + p('M-110 150 C-76 110 -84 0 0 0 C84 0 76 110 110 150 Z', '#e2a83b') + p('M-60 130 C-44 90 -50 30 -14 18 C-34 50 -28 100 -34 134 Z', '#f4cf78') + box(-124, 142, 248, 26, '#c98a24', 13);
export const post = line('M0 0 V-600 H-185', '#8a5a3a', 34);
export const tree = (c = '#87a85c', d = '#9dbb6e') => box(-26, -240, 52, 250, '#7a5237', 16) + el(0, -400, 190, 200, c) + el(-60, -450, 90, 90, d);
export const appleTree = tree() + [[-100, -340], [10, -310], [110, -380], [60, -490], [-30, -420], [-130, -450]].map(([x, y]) => el(x!, y!, 22, 22, '#c8553d')).join('');
export const pine = (c = '#6f9160', d = '#5f8152') => box(-18, -60, 36, 70, '#6a4630') + p('M0 -560 L120 -330 L-120 -330 Z', d) + p('M0 -440 L160 -190 L-160 -190 Z', c) + p('M0 -300 L195 -50 L-195 -50 Z', d);
export const snowyPine = pine('#6f9aa0', '#5d8890') + p('M0 -560 L62 -440 C30 -420 -30 -460 -62 -440 Z', '#fff') + p('M0 -440 L60 -346 C30 -330 -30 -366 -60 -346 Z', '#fff');
export const mushroom = (c = '#c8553d') => p('M-34 0 C-24 -50 -24 -90 -30 -120 h60 C24 -90 24 -50 34 0 Z', '#f3e6d0') + p('M-110 -110 C-100 -220 100 -220 110 -110 Z', c) + el(-44, -146, 15, 13, '#fbf3e4') + el(16, -168, 17, 14, '#fbf3e4') + el(60, -134, 12, 11, '#fbf3e4');
export const flower = (c = '#e58f7b') => line('M0 0 v-60', '#5f7f45', 8) + [0, 72, 144, 216, 288].map((a) => el(0, -88, 13, 20, c, `transform="rotate(${a} 0 -66)"`)).join('') + el(0, -66, 11, 11, '#f2c14e');
export const pumpkin = el(-70, -88, 74, 86, '#d9793f') + el(70, -88, 74, 86, '#d9793f') + el(0, -90, 70, 92, '#e88f4f') + line('M0 -176 C0 -210 16 -220 34 -226', '#5f7f45', 18);
export const cloud = (c = '#fff') => el(0, 0, 150, 62, c) + el(-70, -40, 74, 64, c) + el(34, -62, 92, 82, c) + el(108, -18, 62, 50, c);
export const feather = p('M0 -230 C90 -150 90 60 0 170 C-90 60 -90 -150 0 -230 Z', '#5f93a8') + line('M0 -200 V230', '#f6f1e6', 10);
export const kite = p('M0 -210 L140 0 L0 240 L-140 0 Z', '#c98a24') + p('M0 -210 L140 0 H0 Z', '#f0c45c') + p('M0 240 L-140 0 H0 Z', '#e2a83b') + line('M0 -210 V240 M-140 0 H140', '#8a5a24', 8) + line('M0 240 C70 320 -50 380 20 470 C60 520 10 560 30 600', '#8a5a24', 7) + p('M-6 330 l50 -24 v50 Z M20 440 l-50 -24 v50 Z', '#c8553d');
export const string = (x1: number, y1: number, x2: number, y2: number) => line(`M${x1} ${y1} Q${(x1 + x2) / 2} ${Math.max(y1, y2) - 40} ${x2} ${y2}`, '#8a6a4a', 6);
export const wagon = box(-220, -230, 440, 150, '#c8442f', 18) + box(-236, -246, 472, 32, '#a83524', 14) + [-130, 130].map((x) => el(x, -62, 62, 62, '#33281f') + el(x, -62, 26, 26, '#f2c14e')).join('') + line('M220 -130 L350 -230', '#33281f', 16) + line('M326 -246 l48 34', '#33281f', 18);
export const boat = p('M-300 -120 H300 C270 -20 200 0 -200 0 C-260 -10 -290 -60 -300 -120 Z', '#a8583a') + box(-310, -140, 620, 30, '#c97b59', 12) + box(-12, -620, 24, 490, '#7a5237', 8) + p('M24 -610 C200 -500 240 -330 230 -190 H24 Z', '#fbf3e4') + p('M-24 -560 C-140 -470 -170 -330 -166 -190 H-24 Z', '#f0d9a8');
export const digger = box(-240, -110, 440, 110, '#3a373d', 55) + [-170, -60, 50, 140].map((x) => el(x, -54, 34, 34, '#8e8a92')).join('') + box(-220, -290, 400, 180, '#f2b632', 24) + box(-190, -480, 210, 210, '#f2b632', 20) + box(-164, -452, 158, 130, '#bfe0ea', 12) + line('M150 -230 L390 -520 L560 -300', '#d99a2b', 44) + p('M500 -310 L640 -330 C650 -220 590 -170 510 -190 Z', '#6b6870') + line('M520 -186 l-8 30 M560 -184 l0 30 M600 -206 l12 28', '#6b6870', 14);
export const train = [0, 1].map((i) => box(-620 + i * 320, -300, 290, 210, i ? '#75608a' : '#3f6f7a', 22) + [0, 1].map((j) => box(-590 + i * 320 + j * 124, -260, 96, 86, '#fbe9b7', 12)).join('')).join('') + box(20, -240, 400, 150, '#a8423a', 40) + box(20, -420, 180, 330, '#a8423a', 20) + box(52, -380, 110, 100, '#fbe9b7', 12) + box(300, -350, 60, 120, '#3a373d', 10) + box(286, -370, 88, 30, '#3a373d', 10) + [-560, -400, -240, -80, 90, 230, 360].map((x) => el(x, -50, 48, 48, '#33281f') + el(x, -50, 18, 18, '#d99a2b')).join('') + el(420, -165, 22, 26, '#fbe9b7');
export const barn = p('M-300 0 V-330 L-190 -480 H190 L300 -330 V0 Z', '#a8423a') + p('M-330 -320 L-200 -510 H200 L330 -320 L300 -306 L188 -474 H-188 L-300 -306 Z', '#f3e6d0') + box(-100, -220, 200, 220, '#f3e6d0', 6) + box(-84, -204, 168, 204, '#8a3129') + line('M-84 -204 L84 0 M84 -204 L-84 0', '#f3e6d0', 12) + el(0, -370, 44, 44, '#fbe9b7');
export const house = (wall = '#f0d9a8', roof = '#a8583a') => box(-210, -330, 420, 330, wall, 8) + p('M-260 -320 L0 -560 L260 -320 Z', roof) + box(-60, -190, 120, 190, '#8a5a3a', 10) + box(-170, -270, 80, 80, '#fbe9b7', 8) + box(90, -270, 80, 80, '#fbe9b7', 8) + el(38, -96, 9, 9, '#f2c14e');
export const burrow = p('M-330 0 C-330 -420 330 -420 330 0 Z', '#7f9a55') + el(0, -150, 122, 130, '#8a5a3a') + box(-122, -150, 244, 150, '#8a5a3a') + el(0, -150, 100, 106, '#b5743f') + box(-100, -150, 200, 150, '#b5743f') + el(66, -120, 11, 11, '#f2c14e') + el(0, -180, 34, 34, '#fbe9b7') + line('M0 -214 v68 M-34 -180 h68', '#8a5a3a', 8);
export const bed = (n: number) => box(-420, -420, 50, 420, '#8a5a3a', 16) + box(390, -300, 50, 300, '#8a5a3a', 16) + box(-390, -180, 800, 90, '#a8714a', 12) + el(-260, -230, 120, 56, '#fbf3e4') + Array.from({ length: n }, (_, i) => box(-160 - i * 4, -226 - i * 34, 560 + i * 8, 44, ['#c8553d', '#e2a83b', '#6f9160', '#5f93a8', '#75608a'][i % 5]!, 20)).join('');
export const lantern = line('M-30 -120 q30 -50 60 0', '#33281f', 9) + box(-44, -122, 88, 18, '#33281f', 6) + box(-36, -104, 72, 86, '#fbd977', 10) + box(-44, -20, 88, 20, '#33281f', 6);
export const snowman = el(0, -110, 130, 116, '#fff') + el(0, -290, 94, 90, '#fff') + el(-30, -306, 9, 10, '#33281f') + el(30, -306, 9, 10, '#33281f') + p('M0 -290 l70 16 l-70 10 Z', '#e07b39') + el(0, -150, 9, 9, '#33281f') + el(0, -100, 9, 9, '#33281f') + p('M-84 -226 C-40 -196 40 -196 84 -226 L88 -190 C40 -162 -40 -162 -88 -190 Z', '#5f93a8');
export const puddle = el(0, 0, 330, 56, '#6ba3b5') + el(-40, -10, 220, 28, '#93c1cf');
/** A seed at 0,0 under the ground; `stage` 0 asleep, 1 a root, 2 a shoot, 3 a seedling with leaves. */
export const seed = (stage: 0 | 1 | 2 | 3) => (stage > 0 ? line('M0 50 C10 140 -20 190 6 280', '#f3e6d0', 16) : '') + (stage > 1 ? line('M0 170 C-50 200 -60 230 -110 250 M4 200 C50 220 70 250 110 280', '#f3e6d0', 9) + line(stage === 2 ? 'M0 -50 C-14 -130 14 -190 0 -300' : 'M0 -50 C-14 -170 14 -330 0 -520', '#7fa052', 20) : '') + (stage === 2 ? el(0, -316, 30, 40, '#9dbb6e') : '') + (stage === 3 ? p('M0 -500 C-60 -640 -220 -620 -240 -560 C-180 -480 -60 -470 0 -500 Z', '#87a85c') + p('M0 -500 C60 -640 220 -620 240 -560 C180 -480 60 -470 0 -500 Z', '#9dbb6e') : '') + el(0, 0, 62, 78, '#a8714a') + el(-18, -22, 16, 24, '#c99468');
export const moon = (c = '#fbe9b7') => el(0, 0, 140, 140, c);
export const crescent = (sky: string) => el(0, 0, 150, 150, '#fbe9b7') + el(60, -40, 130, 130, sky);
export const sun = el(0, 0, 130, 130, '#f4b860');
export const star = p('M0 -60 L17 -20 L60 -16 L27 12 L38 56 L0 32 L-38 56 L-27 12 L-60 -16 L-17 -20 Z', '#f8d777');
export const branch = (w: number, y: number) => line(`M-40 ${y} C${w * 0.3} ${y - 70} ${w * 0.6} ${y + 70} ${w + 40} ${y - 30}`, '#7a5237', 60);
export const track = (w: number, y: number) => Array.from({ length: Math.ceil(w / 120) }, (_, i) => box(i * 120 + 20, y, 70, 30, '#6b4a2f', 6)).join('') + box(0, y - 14, w, 16, '#8e8a92');
export const river = p('M1250 1600 C1400 1350 1000 1250 1300 1120 C1500 1040 1530 1000 1600 950 C1660 1000 1760 1060 1620 1140 C1500 1230 2100 1330 2100 1600 Z', '#7db4c6') + line('M1500 1420 q60 -24 120 0 M1560 1250 q50 -20 100 0', '#b5d8e2', 10);
/** `n` points spread evenly with no visible pattern, the same each time: [0..1, 0..1]. */
const scatter = (n: number) => Array.from({ length: n }, (_, i): [number, number] => [(0.5 + i * 0.7548777) % 1, (0.5 + i * 0.5698403) % 1]);
export const rain = (w: number, n = 46) => scatter(n).map(([x, y]) => line(`M${x * w} ${500 + y * 800} l-16 60`, '#8fb7c9', 8)).join('');
export const snowfall = (w: number, n = 60) => scatter(n).map(([x, y]) => el(x * w, 480 + y * 900, 10, 10, '#fff')).join('');
export const word = (x: number, y: number, s: string, c: string, size = 120) => `<text x="${x}" y="${y}" text-anchor="middle" font-family="Fraunces" font-style="italic" font-size="${size}" font-weight="700" fill="${c}">${s}</text>`;

// ---- Places: a sky and what lies under it, for a page (1600) or a spread (3200).
const hills = (w: number, a: string, b: string, c: string) =>
  p(`M0 1030 C${w * 0.2} 860 ${w * 0.35} 900 ${w * 0.5} 1010 S${w * 0.85} 900 ${w} 980 V1600 H0 Z`, a) + p(`M0 1180 C${w * 0.25} 1080 ${w * 0.4} 1230 ${w * 0.62} 1150 S${w * 0.9} 1110 ${w} 1180 V1600 H0 Z`, b) + p(`M0 1370 C${w * 0.3} 1290 ${w * 0.6} 1410 ${w} 1320 V1600 H0 Z`, c);
/** Stars, the same each time, clear of the words at the top of each page. */
const stars = (w: number) => {
  let s = 7;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: w / 32 }, () => {
    const x = r() * w;
    const y = r() * 760;
    const d = 5 + r() * 5;
    const onPage = x % 1600;
    return onPage > 130 && onPage < 1470 && y > 110 && y < 480 ? '' : el(x, y, d, d, '#fbe9b7');
  }).join('');
};
const PLACES = {
  morning: { sky: '#fbe8bf', ink: '#33281f', land: (w: number) => hills(w, '#b9cf8e', '#9dbb6e', '#7f9f55') },
  day: { sky: '#cfe3ea', ink: '#33281f', land: (w: number) => hills(w, '#b9cf8e', '#9dbb6e', '#7f9f55') },
  grey: { sky: '#cfd6d4', ink: '#33281f', land: (w: number) => hills(w, '#a9bd8e', '#8fa871', '#75905a') },
  peach: { sky: '#f5d9c4', ink: '#33281f', land: (w: number) => hills(w, '#b9cf8e', '#9dbb6e', '#7f9f55') },
  forest: { sky: '#cfe3cf', ink: '#33281f', land: (w: number) => hills(w, '#9cc0a0', '#7faa86', '#5f8d6a') },
  night: { sky: '#24394b', ink: '#fbe9b7', land: (w: number) => stars(w) + hills(w, '#4b6a78', '#3b5866', '#2c4653') },
  snow: { sky: '#d3e2ea', ink: '#33281f', land: (w: number) => hills(w, '#e3edf2', '#eff5f8', '#ffffff') },
  sea: { sky: '#d5e8ea', ink: '#33281f', land: (w: number) => p(`M0 1130 Q${w / 8} 1080 ${w / 4} 1130 T${w / 2} 1130 T${(w * 3) / 4} 1130 T${w} 1130 V1600 H0 Z`, '#7db4c6') + p(`M0 1320 Q${w / 8} 1270 ${w / 4} 1320 T${w / 2} 1320 T${(w * 3) / 4} 1320 T${w} 1320 V1600 H0 Z`, '#5f9bb0') },
  storm: { sky: '#5d7182', ink: '#fbf3e4', land: (w: number) => hills(w, '#6f8a78', '#5d7a68', '#4b6756') },
  room: { sky: '#e9d3bd', ink: '#33281f', land: (w: number) => box(0, 1240, w, 360, '#b5835a') + box(0, 1216, w, 28, '#9a6b46') },
  nightroom: { sky: '#3a4562', ink: '#fbe9b7', land: (w: number) => box(0, 1240, w, 360, '#6b5048') + box(0, 1216, w, 28, '#58403a') },
  earth: { sky: '#cfe3ea', ink: '#33281f', land: (w: number) => box(0, 900, w, 700, '#7a5540') + box(0, 880, w, 44, '#7f9f55') + scatter(w / 50).map(([x, y]) => el(x * w, 980 + y * 580, 16, 11, '#94694f')).join('') },
} satisfies Record<string, { sky: string; ink: string; land: (w: number) => string }>;
export type Place = keyof typeof PLACES;
export const skyOf = (place: Place) => PLACES[place].sky;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const lines = (x: number, y: number, text: string, c: string, size: number, weight: number, lead: number) =>
  `<text x="${x}" y="${y}" text-anchor="middle" font-family="Fraunces" font-size="${size}" font-weight="${weight}" fill="${c}">${text.split('\n').map((l, i) => `<tspan x="${x}" dy="${i ? size * lead : 0}">${esc(l)}</tspan>`).join('')}</text>`;

const scene = (w: 1600 | 3200, place: Place, figures: string) => box(0, 0, w, 1600, PLACES[place].sky) + PLACES[place].land(w) + figures;
export const cover = (title: string, place: Place, figures: string): Art => ({ w: 1600, svg: scene(1600, place, figures) + lines(800, 250, title, place === 'night' || place === 'nightroom' || place === 'storm' ? '#fbe9b7' : '#4a3527', Math.min(170, 2300 / Math.max(...title.split('\n').map((l) => l.length))), 700, 1.08) });
/** A spread: the words of its left page, of its right page, then the picture across both. */
export const spread = (left: string, right: string, place: Place, figures: string): Art => ({ w: 3200, svg: scene(3200, place, figures) + lines(800, 250, left, PLACES[place].ink, 78, 500, 1.36) + lines(2400, 250, right, PLACES[place].ink, 78, 500, 1.36) });
export const back = (cloth: string, figure: string): Art => ({ w: 1600, svg: box(0, 0, 1600, 1600, cloth) + el(800, 900, 430, 430, '#fbf3e4', 'opacity=".16"') + lines(800, 360, 'The end', '#fbf3e4', 120, 500, 1) + figure });
