/**
 * Eigene Karten für Dog, gezeichnet als SVG. Die Farbe einer Karte hat bei Dog keine Bedeutung, deshalb steht sie nur klein in
 * der Ecke; groß sind der Wert und was man damit tun kann. Karten ohne Sonderregel zeigen so viele Pfoten, wie sie Felder ziehen,
 * die anderen einen Hund und unten einen farbigen Streifen mit ihrer Wirkung.
 */
import { type RCard, isJoker } from '../romme/melds';
import { GLYPHS } from './card-glyphs';

const W = 208;
const H = 296;
const INK = '#2a1c10';
const CREAM = '#fffaf0';
/** Farbe des Wertes, des Streifens und, stark aufgehellt, des Hintergrunds. */
const TONE: Record<string, readonly [strong: string, soft: string]> = {
  A: ['#0b6b5d', '#d5ebe2'],
  K: ['#0b6b5d', '#d5ebe2'],
  D: ['#7a4a1c', '#f3e3c6'],
  B: ['#9c2a63', '#f6dbe6'],
  '7': ['#b0440f', '#fbe0cb'],
  '4': ['#34558b', '#dbe5f4'],
  joker: ['#5b3a92', '#e8dff5'],
};
const PLAIN: readonly [string, string] = ['#5a3d1e', CREAM];

const at = (x: number, y: number, s: number, body: string, turn = 0) => `<g transform='translate(${x} ${y})${turn ? ` rotate(${turn})` : ''} scale(${s})'>${body}</g>`;
const line = (d: string, color = INK, w = 4) => `<path d='${d}' fill='none' stroke='${color}' stroke-width='${w}' stroke-linecap='round' stroke-linejoin='round'/>`;
const shape = (d: string, fill: string, w = 4) => `<path d='${d}' fill='${fill}' stroke='${INK}' stroke-width='${w}' stroke-linejoin='round'/>`;
const dot = (x: number, y: number, r: number, fill: string, w = 0) => `<circle cx='${x}' cy='${y}' r='${r}' fill='${fill}'${w ? ` stroke='${INK}' stroke-width='${w}'` : ''}/>`;

const textWidth = (t: string, size: number) => [...t].reduce((w, c) => w + GLYPHS[c]![0], 0) * (size / 100);
/** Schrift mit der Grundlinie auf `y`; `size` ist die Höhe der Großbuchstaben. */
function text(t: string, x: number, y: number, size: number, fill: string): string {
  let left = x;
  return [...t]
    .map((c) => {
      const [w, d] = GLYPHS[c]!;
      const out = `<path transform='translate(${left.toFixed(1)} ${y}) scale(${size / 100})' d='${d}' fill='${fill}'/>`;
      left += (w * size) / 100;
      return out;
    })
    .join('');
}

const PAW = (fill: string) =>
  `<g fill='${fill}'><path d='M0 -1C8 -1 15 8 15 15 15 22 8 22 0 19 -8 22 -15 22 -15 15 -15 8 -8 -1 0 -1z'/><ellipse cx='-15' cy='-3' rx='5' ry='7.5' transform='rotate(-28 -15 -3)'/><ellipse cx='15' cy='-3' rx='5' ry='7.5' transform='rotate(28 15 -3)'/><ellipse cx='-6' cy='-14' rx='5.2' ry='8' transform='rotate(-8 -6 -14)'/><ellipse cx='6' cy='-14' rx='5.2' ry='8' transform='rotate(8 6 -14)'/></g>`;

const SUIT: Record<string, string> = {
  herz: "<path d='M0 12C-16 0 -13 -12 -6 -12 -2 -12 0 -9 0 -6 0 -9 2 -12 6 -12 13 -12 16 0 0 12z' fill='#b3261e'/>",
  karo: "<path d='M0 -13L10 0 0 13 -10 0z' fill='#b3261e'/>",
  pik: `<path d='M0 -13C16 0 12 9 6 9 3 9 1.5 7 1 5L4 13H-4L-1 5C-1.5 7 -3 9 -6 9 -12 9 -16 0 0 -13z' fill='${INK}'/>`,
  kreuz: `<g fill='${INK}'><circle cy='-6.5' r='6'/><circle cx='-6.5' cy='3' r='6'/><circle cx='6.5' cy='3' r='6'/><path d='M-1.5 -2H1.500L4 13H-4z'/></g>`,
};

// --- Hunde -------------------------------------------------------------------

interface Fur {
  fur: string;
  ear: string;
  muzzle: string;
  ears?: 'flop' | 'up' | 'curl';
  /** Fleck um ein Auge. */
  patch?: string;
  tongue?: boolean;
}
/** Hundekopf von vorn, Mitte auf 0/0, gut 110 breit. */
function head({ fur, ear, muzzle, ears = 'flop', patch, tongue }: Fur): string {
  const both = (d: string) => shape(d, ear) + `<g transform='scale(-1 1)'>${shape(d, ear)}</g>`;
  const curls = [[-50, -10, 16], [-54, 10, 17], [-48, 30, 15]].map(([x, y, r]) => dot(x!, y!, r!, ear, 4) + dot(-x!, y!, r!, ear, 4)).join('') + `<path d='M-50 -10L-54 10 -48 30M50 -10L54 10 48 30' stroke='${ear}' stroke-width='20' stroke-linecap='round' fill='none'/>`;
  const back = ears === 'up' ? both('M-38 -18C-46 -44 -44 -62 -36 -72 -22 -64 -10 -50 -6 -38z') : ears === 'curl' ? curls : '';
  const front = ears === 'flop' ? both('M-22 -42C-46 -52 -60 -28 -62 -4 -64 20 -54 34 -46 30 -36 24 -40 -8 -22 -42z') : '';
  return (
    back +
    shape('M-40 -14C-40 -54 40 -54 40 -14 44 14 32 46 0 46 -32 46 -44 14 -40 -14z', fur) +
    (patch ? `<path d='M7 -42C32 -42 38 -26 38 -12 38 2 30 8 20 6 8 4 6 -20 7 -42z' fill='${patch}'/>` : '') +
    `<path d='M0 -42C6 -42 6 -8 12 0 26 6 30 18 26 28 20 42 8 44 0 44 -8 44 -20 42 -26 28 -30 18 -26 6 -12 0 -6 -8 -6 -42 0 -42z' fill='${muzzle}'/>` +
    front +
    (tongue ? shape('M-7 28C-8 46 8 46 7 28z', '#e8707a', 3) : '') +
    line('M0 16V25C-3 32 -13 32 -16 26M0 25C3 32 13 32 16 26', INK, 3.5) +
    `<path d='M-10 6C-10 2 10 2 10 6 10 13 4 17 0 17 -4 17 -10 13 -10 6z' fill='${INK}'/>` +
    dot(-19, -9, 6, INK) + dot(19, -9, 6, INK) + dot(-17, -11, 2, '#fff') + dot(21, -11, 2, '#fff')
  );
}
const BROWN: Fur = { fur: '#c47a35', ear: '#7a4319', muzzle: '#fff3dc' };
const GREY: Fur = { fur: '#8b97a5', ear: '#55616f', muzzle: '#f4f1ea', ears: 'up' };
const WHITE: Fur = { fur: '#fff6e6', ear: '#6b3d1c', muzzle: '#fffdf8', patch: '#a9632b' };

const ART: Record<string, () => string> = {
  // Der Hund schaut aus der Hütte.
  A: () =>
    at(110, 160, 1, shape('M-66 -10V70H66V-10L0 -62z', '#d99a55') + line('M-64 16H-44M44 16H64M-64 42H-44M44 42H64', '#a8692c', 3) + shape('M-42 70V16C-42 -34 42 -34 42 16V70z', '#3a2413') + shape('M0 -82L-84 -10 -72 4 0 -58 72 4 84 -10z', '#0b6b5d') + at(0, 20, 0.8, head(WHITE)) + shape('M-36 72C-36 54 -12 54 -12 72zM12 72C12 54 36 54 36 72z', '#fff6e6', 3.5)),
  K: () =>
    at(116, 165, 0.96, shape('M-62 72C-60 44 -40 34 0 34 40 34 60 44 62 72z', '#fffdf8') + [-42, -20, 0, 20, 42].map((x, i) => `<path d='M${x} ${i % 2 ? 50 : 56}l4 12h-8z' fill='${INK}'/>`).join('') + at(0, 6, 1, head(BROWN)) + shape('M-34 -34L-42 -76 -18 -56 0 -84 18 -56 42 -76 34 -34C14 -42 -14 -42 -34 -34z', '#f2bd2c') + dot(-42, -78, 5, '#f2bd2c', 3) + dot(0, -86, 6, '#c8312b', 3) + dot(42, -78, 5, '#f2bd2c', 3)),
  D: () =>
    at(112, 158, 1, shape('M-46 76C-44 48 -24 40 0 40 24 40 44 48 46 76z', '#f7e8f0') + [-26, -13, 0, 13, 26].map((x) => dot(x, 58 - Math.abs(x) / 4, 6.5, '#fff', 3)).join('') + [[-22, -46, 18], [22, -46, 18], [0, -60, 21]].map(([x, y, r]) => dot(x!, y!, r!, '#f1dcc0', 4)).join('') + `<path d='M-22 -44L0 -56 22 -44z' stroke='#f1dcc0' stroke-width='22' stroke-linejoin='round' fill='#f1dcc0'/>` + head({ fur: '#f1dcc0', ear: '#dcbd93', muzzle: '#fffaf0', ears: 'curl' }) + at(26, -48, 1, shape('M0 0L-20 -13V13zM0 0L20 -13V13z', '#c8312b', 3.5) + dot(0, 0, 6, '#c8312b', 3.5), 18)),
  // Zwei Hunde, die den Platz tauschen.
  B: () =>
    at(62, 184, 0.74, head(BROWN)) + at(150, 136, 0.74, head(GREY)) + line('M82 104C88 84 102 72 122 72M110 60L124 72 110 84M130 206C120 222 104 228 86 224M98 236L84 223 99 213', '#9c2a63', 8),
  // Der Dackel kann vor und zurück.
  '4': () =>
    at(101, 166, 0.95, line('M-76 -4C-90 -14 -92 -30 -86 -40', INK, 12) + line('M-76 -4C-90 -14 -92 -30 -86 -40', '#a8602a', 5) + shape('M-66 18V46H-48V22zM36 22V46H54V18z', '#7d431a') + shape('M-78 0C-78 -16 -66 -20 -50 -20H34C40 -34 44 -50 62 -52 74 -53 80 -44 84 -38L96 -34C100 -26 94 -18 84 -18H74C74 2 68 30 48 30H-54C-70 30 -78 18 -78 0z', '#a8602a') + shape('M-54 22V46H-36V26zM20 26V46H38V22z', '#a8602a') + `<path d='M-40 27H40C52 27 60 18 64 6 50 16 10 20 -40 20z' fill='#e0a566'/>` + shape('M54 -48C40 -48 34 -26 38 -10 46 -4 58 -14 60 -34z', '#7d431a') + dot(94, -31, 5, INK) + dot(72, -38, 3.6, INK) + line('M88 -21C84 -21 80 -23 78 -26', INK, 3) + line('M56 0C48 6 38 6 34 -4', '#34558b', 8)),
  // Sieben Pfoten auf zwei Wegen.
  '7': () => {
    const paws = (list: readonly number[][], fill: string) => list.map(([x, y, t]) => at(x!, y!, 0.88, PAW(fill), t)).join('');
    return paws([[104, 212, -8], [70, 192, -46], [48, 159, -26], [32, 121, -18]], '#b0440f') + paws([[138, 180, 40], [156, 142, 18], [176, 104, 30]], '#6b4a26');
  },
  joker: () =>
    at(104, 158, 1.08, shape('M-40 44L-54 66 -28 60 -14 74 0 60 14 74 28 60 54 66 40 44z', '#f2bd2c') + at(0, 8, 1, head({ ...WHITE, ears: 'flop', tongue: true })) + shape('M-38 -20C-44 -52 -62 -62 -78 -44 -76 -84 -34 -90 -14 -54z', '#c8312b') + shape('M38 -20C44 -52 62 -62 78 -44 76 -84 34 -90 14 -54z', '#2f6db5') + shape('M-22 -28C-20 -62 -12 -84 0 -98 12 -84 20 -62 22 -28z', '#f2bd2c') + shape('M-42 -14C-28 -32 28 -32 42 -14L40 -30C24 -46 -24 -46 -40 -30z', '#5b3a92') + dot(-78, -40, 7, '#fff3c4', 3.5) + dot(78, -40, 7, '#fff3c4', 3.5) + dot(0, -100, 7, '#fff3c4', 3.5)),
};

// --- Karten ohne Sonderregel: Pfoten zum Abzählen ------------------------------

/** Pfoten je Reihe, von oben nach unten. */
const ROWS: Record<string, readonly number[]> = { '2': [1, 1], '3': [1, 1, 1], '5': [2, 1, 2], '6': [2, 2, 2], '8': [3, 2, 3], '9': [3, 3, 3], '10': [3, 4, 3] };
function paws(rank: string): string {
  const rows = ROWS[rank]!;
  const s = rows.length === 2 ? 1.7 : Math.max(...rows) > 3 ? 1 : Math.max(...rows) > 2 ? 1.12 : 1.24;
  const gap = Math.max(...rows) > 3 ? 48 : Math.max(...rows) > 2 ? 58 : 76;
  return rows
    .flatMap((n, r) =>
      Array.from({ length: n }, (_, i) => {
        // Einzelne Pfoten stehen versetzt wie eine Spur.
        const x = W / 2 + (i - (n - 1) / 2) * gap + (n === 1 && rows.every((k) => k === 1) ? (r % 2 ? 26 : -26) : 0);
        return at(x, 138 + r * (rows.length === 2 ? 86 : 58), s, PAW(i % 2 === r % 2 ? '#8a5a26' : '#b9803f'), n === 1 ? (r % 2 ? 10 : -10) : 0);
      }),
    )
    .join('');
}

// --- Streifen mit der Wirkung --------------------------------------------------

const BAND = 238;
const right = 'M0 0H26M15 -11L27 0 15 11';
const ICON: Record<string, readonly [width: number, body: string]> = {
  /** Aus der Hütte aufs Startfeld. */
  out: [66, `<path d='M2 0V16H30V0L16 -14z' fill='#fff'/>` + line('M-3 1L16 -17 35 1', '#fff', 5) + at(37, 5, 1, line(right, '#fff', 6))],
  left: [28, line('M28 0H2M13 -11L1 0 13 11', '#fff', 6)],
  right: [28, line(right, '#fff', 6)],
  swap: [112, dot(13, 0, 13, '#fff') + line('M38 -9H72M62 -18L73 -9 62 0M74 10H40M50 1L39 10 50 19', '#fff', 5.5) + `<circle cx='99' cy='0' r='10.5' fill='none' stroke='#fff' stroke-width='5'/>`],
  split: [92, dot(8, 0, 8, '#fff') + line('M8 0H34C48 0 48 -14 62 -14H86M77 -23L87 -14 77 -5M34 0C48 0 48 14 62 14H86M77 5L87 14 77 23', '#fff', 5.5)],
  to: [16, line('M1 0H15', '#fff', 6)],
  or: [4, line('M2 -17V17', 'rgba(255,255,255,.55)', 3)],
};
const EFFECT: Record<string, readonly string[]> = { A: ['out', 'or', '1', 'or', '11'], K: ['out', 'or', '13'], D: ['12', 'right'], B: ['swap'], '4': ['left', '4', 'right'], '7': ['split'], joker: ['A', 'to', 'K'] };
function band(key: string, color: string): string {
  const parts = EFFECT[key]!.map((p) => ({ p, w: ICON[p]?.[0] ?? textWidth(p, 34) }));
  const gap = parts.length > 4 ? 10 : 13;
  let x = (W - parts.reduce((s, q) => s + q.w, (parts.length - 1) * gap)) / 2;
  const y = (BAND + H) / 2;
  const body = parts
    .map(({ p, w }) => {
      const out = ICON[p] ? at(x, y, 1, ICON[p]![1]) : text(p, x, y + 17, 34, '#fff');
      x += w + gap;
      return out;
    })
    .join('');
  return `<path d='M0 ${BAND}H${W}V${H}H0z' fill='${color}'/>${body}`;
}

function draw(suit: string, rank: string): string {
  const key = suit === 'joker' ? suit : rank;
  const [strong, soft] = TONE[key] ?? PLAIN;
  const special = key in ART;
  return (
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${W} ${H}' width='${W}' height='${H}'><clipPath id='k'><rect width='${W}' height='${H}' rx='14'/></clipPath><g clip-path='url(#k)'>` +
    `<path d='M0 0H${W}V${H}H0z' fill='${soft}'/>` +
    (special ? ART[key]!() + band(key, strong) : paws(rank)) +
    (suit === 'joker' ? '' : text(rank, 12, 80, 68, strong) + at(186, 24, 1, SUIT[suit]!)) +
    `</g><rect x='1.5' y='1.5' width='${W - 3}' height='${H - 3}' rx='13' fill='none' stroke='${special ? strong : '#8a6a3a'}' stroke-width='3'/></svg>`
  );
}

const cache = new Map<string, string>();
/** Bild einer Karte als `src`; jede wird nur einmal gezeichnet. */
export function dogCardSrc(card: RCard): string {
  const key = isJoker(card) ? 'joker-1' : `${card.suit}-${card.rank}`;
  let src = cache.get(key);
  if (!src) {
    const [suit, rank] = key.split('-') as [string, string];
    cache.set(key, (src = `data:image/svg+xml,${encodeURIComponent(draw(suit, rank))}`));
  }
  return src;
}
