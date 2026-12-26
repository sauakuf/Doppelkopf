/**
 * Die Aktionskarten für Dog: groß, was man mit der Karte tun kann, ohne Kreuz, Pik, Herz und Karo. Karten ohne Sonderregel zeigen
 * ihre Zahl und so viele Felder, wie sie ziehen. Ass, König, Dame und Bube tragen ihren Buchstaben klein in der Ecke, weil Regeln
 * und Tisch sie so nennen.
 */
import { CREAM, type Face, W, at, cardSet, dot, fire, frame, line, plusMinus, text, textWidth } from './card-draw';

const GREEN = '#0b6b5d';
const BLUE = '#28508f';
const PLUM = '#93275d';
const VIOLET = '#43297a';
const NIGHT = '#4a0f08';
const NUMBER = '#1f3d4d';
const GOLD = '#ffd24a';

const middle = (t: string, y: number, size: number, fill: string, x = W / 2) => text(t, x - textWidth(t, size) / 2, y, size, fill);
const corner = (t: string, fill: string) => text(t, 13, 42, 30, fill);

/** Felder wie auf dem Brett, in Reihen zu höchstens fünf; das letzte ist das Ziel des Zugs. */
function cells(n: number, y: number): string {
  const rows = n > 5 ? [Math.ceil(n / 2), Math.floor(n / 2)] : [n];
  const step = Math.min(38, 176 / Math.max(...rows));
  const r = step * 0.38;
  return rows
    .map((k, row) => {
      const x = (i: number) => W / 2 + (i - (k - 1) / 2) * step;
      const cy = y + (rows.length > 1 ? row * 38 - 19 : 0);
      const last = row === rows.length - 1;
      return line(`M${x(0)} ${cy}H${x(k - 1)}`, '#c9a66b', 5) + Array.from({ length: k }, (_, i) => `<circle cx='${x(i)}' cy='${cy}' r='${r.toFixed(1)}' fill='${last && i === k - 1 ? '#e2470f' : '#fff'}' stroke='#8a6a3a' stroke-width='4'/>`).join('');
    })
    .join('');
}

/** Eine Figur kommt aus dem Zwinger aufs Startfeld. */
const start = (y: number) =>
  at(W / 2, y, 1, `<circle cx='-46' cy='0' r='34' fill='none' stroke='#fff' stroke-width='7' stroke-dasharray='150 64' stroke-dashoffset='-32'/>` + dot(-46, 0, 14, '#fff') + line('M-20 0H28M12 -17L30 0 12 17', GOLD, 9) + `<circle cx='58' cy='0' r='20' fill='${GOLD}' stroke='#fff' stroke-width='7'/>`);
const rule = (y: number) => line(`M34 ${y}H174`, 'rgba(255,255,255,.4)', 3);

const SPECIAL: Partial<Record<Face, () => string>> = {
  A: () => frame(GREEN, GREEN, corner('A', '#bfe3d8') + start(108) + rule(168) + text('1', 28, 254, 62, '#fff') + line('M82 262L100 188', 'rgba(255,255,255,.55)', 5) + text('11', 110, 254, 62, '#fff')),
  K: () => frame(GREEN, GREEN, corner('K', '#bfe3d8') + start(108) + rule(168) + middle('13', 254, 62, '#fff')),
  D: () => frame(CREAM, '#8a6a3a', corner('D', '#8a6a3a') + middle('12', 178, 104, NUMBER) + cells(12, 236)),
  B: () =>
    frame(PLUM, PLUM, corner('B', '#f3c6da') + dot(60, 206, 30, '#fff') + `<circle cx='148' cy='106' r='27' fill='none' stroke='${GOLD}' stroke-width='9'/>` + line('M44 158C40 122 62 96 98 96M80 76L100 96 80 116', '#fff', 11) + line('M164 154C168 190 146 216 110 216M128 196L108 216 128 236', GOLD, 11)),
  '4': () => frame(BLUE, BLUE, plusMinus(58, 126, 64, GOLD, 13) + text('4', 98, 172, 112, '#fff') + line('M96 236H34M56 214L32 236 56 258M112 236H174M152 214L176 236 152 258', '#fff', 11)),
  // Die 7 brennt: Wer überholt wird, muss heim.
  '7': () => frame(NIGHT, NIGHT, fire(1.02) + `<g stroke='${NIGHT}' stroke-width='16' stroke-linejoin='round'>${middle('7', 206, 128, NIGHT)}</g>` + middle('7', 206, 128, '#fff') + at(W / 2, 256, 1, line('M-62 0H-26C-6 0 -4 -16 16 -16H58M44 -29L59 -16 44 -3M-26 0C-6 0 -4 16 16 16H58M44 3L59 16 44 29', NIGHT, 8) + dot(-62, 0, 11, NIGHT))),
  joker: () => {
    const colors = ['#c8312b', GOLD, '#2b8a5b', '#2f6db5', '#e2470f', '#b04a9a'];
    const spoke = (i: number, r: number) => `${(Math.sin((i * Math.PI) / 3) * r).toFixed(1)} ${(-Math.cos((i * Math.PI) / 3) * r).toFixed(1)}`;
    const star = Array.from({ length: 10 }, (_, i) => `${(Math.sin((i * Math.PI) / 5) * (i % 2 ? 7 : 16)).toFixed(1)} ${(-Math.cos((i * Math.PI) / 5) * (i % 2 ? 7 : 16)).toFixed(1)}`).join('L');
    const stars = [[28, 30], [180, 30], [28, 266], [180, 266]].map(([x, y]) => `<path transform='translate(${x} ${y})' d='M${star}z' fill='${GOLD}'/>`).join('');
    return frame(VIOLET, VIOLET, stars + at(W / 2, 148, 1, dot(0, 0, 86, '#fff') + colors.map((c, i) => `<path d='M0 0L${spoke(i, 78)}A78 78 0 0 1 ${spoke(i + 1, 78)}z' fill='${c}'/>`).join('') + dot(0, 0, 50, '#fff')) + middle('?', 180, 66, VIOLET));
  },
};

const draw = (face: Face): string => SPECIAL[face]?.() ?? frame(CREAM, '#8a6a3a', middle(face, 164, 124, NUMBER) + cells(Number(face), 232));
export const actionCard = cardSet(draw);
