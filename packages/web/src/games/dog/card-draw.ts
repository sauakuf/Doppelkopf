/** Gemeinsames Handwerkszeug für die gezeichneten Dog-Karten: SVG als Text, daraus ein Bild für `<img>`. */
import { type Rank, type RCard, isJoker } from '../romme/melds';
import { GLYPHS } from './card-glyphs';

export const W = 208;
export const H = 296;
export const INK = '#2a1c10';
export const CREAM = '#fffaf0';

export const at = (x: number, y: number, s: number, body: string, turn = 0) => `<g transform='translate(${x} ${y})${turn ? ` rotate(${turn})` : ''} scale(${s})'>${body}</g>`;
export const line = (d: string, color = INK, w = 4) => `<path d='${d}' fill='none' stroke='${color}' stroke-width='${w}' stroke-linecap='round' stroke-linejoin='round'/>`;
export const shape = (d: string, fill: string, w = 4) => `<path d='${d}' fill='${fill}' stroke='${INK}' stroke-width='${w}' stroke-linejoin='round'/>`;
export const dot = (x: number, y: number, r: number, fill: string, w = 0) => `<circle cx='${x}' cy='${y}' r='${r}' fill='${fill}'${w ? ` stroke='${INK}' stroke-width='${w}'` : ''}/>`;

export const textWidth = (t: string, size: number) => [...t].reduce((w, c) => w + GLYPHS[c]![0], 0) * (size / 100);
/** Schrift mit der Grundlinie auf `y`; `size` ist die Höhe der Großbuchstaben. */
export function text(t: string, x: number, y: number, size: number, fill: string): string {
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

/** ± als Zeichen, Mitte auf `x`/`y`, `s` breit. */
export const plusMinus = (x: number, y: number, s: number, color: string, w: number) => at(x, y, 1, line(`M${-s / 2} ${-s * 0.22}H${s / 2}M0 ${-s * 0.72}V${s * 0.28}M${-s / 2} ${s * 0.62}H${s / 2}`, color, w));

/** Flammen über die ganze Breite, unten bei 296, die höchste Spitze bei etwa 40. */
const FLAMES = 'M-4 300V168C6 184 18 180 22 164 28 142 14 124 34 92 38 120 58 128 64 108 72 82 78 66 104 38 98 72 116 84 126 100 138 118 146 96 146 74 168 98 166 124 176 138 186 150 192 136 196 116 206 134 212 150 212 168V300z';
/** Feuer in drei Schichten; `lift` streckt es nach oben (1: fast bis zum Rand). */
export const fire = (lift: number) =>
  ([['#e2470f', 1, 0], ['#ff8f1f', 0.8, 1], ['#ffd24a', 0.56, 0]] as const).map(([fill, k, flip]) => `<path transform='translate(${flip ? W : 0} ${H}) scale(${flip ? -1 : 1} ${(k * lift).toFixed(2)}) translate(0 ${-H})' d='${FLAMES}' fill='${fill}'/>`).join('');

/** Startfeld mit dem Dreieck zum Herauskommen, wie auf dem Brett. */
export const startField = (x: number, y: number, r: number, ring: string, fill: string, triangle: string) =>
  at(x, y, r / 44, `<circle r='44' fill='${fill}' stroke='${ring}' stroke-width='9'/><path d='M-15 -25L28 0 -15 25z' fill='${triangle}' stroke='${triangle}' stroke-width='6' stroke-linejoin='round'/>`);

/** Karte mit runden Ecken und Rand. */
export const frame = (background: string, border: string, body: string) =>
  `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${W} ${H}' width='${W}' height='${H}'><clipPath id='k'><rect width='${W}' height='${H}' rx='14'/></clipPath><g clip-path='url(#k)'><path d='M0 0H${W}V${H}H0z' fill='${background}'/>${body}</g><rect x='1.5' y='1.5' width='${W - 3}' height='${H - 3}' rx='13' fill='none' stroke='${border}' stroke-width='3'/></svg>`;

/** Was eine Karte zeigt: ihr Wert oder der Joker. Kreuz, Pik, Herz und Karo zählen bei Dog nicht, und statt A, B, D und K
 * stehen 1/11, das Tauschzeichen, 12 und 13 darauf. */
export type Face = Rank | 'joker';

/** Macht aus einer Zeichnung je Wert ein `src`; jede entsteht nur einmal. */
export function cardSet(draw: (face: Face) => string): (card: RCard) => string {
  const cache = new Map<Face, string>();
  return (card) => {
    const face = isJoker(card) ? 'joker' : card.rank;
    let src = cache.get(face);
    if (!src) cache.set(face, (src = `data:image/svg+xml,${encodeURIComponent(draw(face))}`));
    return src;
  };
}
