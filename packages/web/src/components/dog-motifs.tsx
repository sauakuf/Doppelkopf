/** Wappenmotive der Dog-Erfolge, gezeichnet wie die Hundekarten: SVG als Text in einem Feld von 200 × 200. */
import { type ReactNode, useId } from 'react';
import { at, dot, line, shape } from '../games/dog/card-draw';

const INK = '#20140f';
const PAPER = '#fff6ea';
const GOLD = '#f2b632';
const DGOLD = '#b9780f';
const RED = '#d0312d';
const BLUE = '#3b82d6';
const GREEN = '#3f9d55';
const YELLOW = '#ffd84a';
const PURPLE = '#9a5bd0';
const DWOOD = '#7a4820';
const RAIN = '#6bbcf0';
/** Felle: Fell und Schatten. */
const BROWN = ['#c47a35', '#7a4319'] as const;
const GREY = ['#8b97a5', '#55616f'] as const;

const F = (d: string, c: string, o = 1) => `<path d='${d}' fill='${c}' opacity='${o}'/>`;
const both = (b: string) => b + `<g transform='scale(-1 1)'>${b}</g>`;
const ell = (x: number, y: number, rx: number, ry: number, c: string, w = 0) => `<ellipse cx='${x}' cy='${y}' rx='${rx}' ry='${ry}' fill='${c}'${w ? ` stroke='${INK}' stroke-width='${w}'` : ''}/>`;
const rect = (x: number, y: number, w: number, h: number, r: number, c: string, s = 4) => `<rect x='${x}' y='${y}' width='${w}' height='${h}' rx='${r}' fill='${c}'${s ? ` stroke='${INK}' stroke-width='${s}'` : ''}/>`;
const star = (n: number, r: number, q: number, c: string, w = 3) =>
  `<polygon fill='${c}' stroke='${INK}' stroke-width='${w}' stroke-linejoin='round' points='${Array.from({ length: n * 2 }, (_, i) => {
    const k = i % 2 ? q : r;
    return `${(k * Math.sin((i * Math.PI) / n)).toFixed(1)},${(-k * Math.cos((i * Math.PI) / n)).toFixed(1)}`;
  }).join(' ')}'/>`;
const boom = (x: number, y: number, s: number) => at(x, y, s, star(9, 34, 17, YELLOW) + star(9, 19, 9, '#fff', 0));
const spark = (x: number, y: number, s: number) => F(`M${x} ${y - s}Q${x} ${y} ${x + s} ${y}Q${x} ${y} ${x} ${y + s}Q${x} ${y} ${x - s} ${y}Q${x} ${y} ${x} ${y - s}`, '#fff');

/** Kennung der Ausschnitte; `Art` macht daraus je Bild eine eigene. */
const CLIP = 'CLIP';
const clipped = (form: string, body: string) => `<clipPath id='${CLIP}'>${form}</clipPath><g clip-path='url(#${CLIP})'>${body}</g>`;
/** Nur im Sechseck des Abzeichens sichtbar. */
const inHex = (body: string) => clipped(`<polygon points='100,-11.5 195.5,43.5 195.5,154 100,209 4.5,154 4.5,43.5'/>`, body);

interface Dog { fur: string; ear: string; muzzle: string; ears?: 'flop' | 'curl'; eyes?: 'brille' | 'traurig'; sad?: true; tongue?: true }
/** Hundekopf von vorn wie auf den Hundekarten, Mitte auf 0/0, gut 110 breit. */
function head({ fur, ear, muzzle, ears = 'flop', eyes, sad, tongue }: Dog): string {
  const curls = both(`<path d='M-50 -10L-54 10 -48 30' stroke='${INK}' stroke-width='38' stroke-linecap='round' stroke-linejoin='round' fill='none'/><path d='M-50 -10L-54 10 -48 30' stroke='${ear}' stroke-width='30' stroke-linecap='round' stroke-linejoin='round' fill='none'/>`);
  const flop = both(shape('M-22 -42C-46 -52 -60 -28 -62 -4 -64 20 -54 34 -46 30 -36 24 -40 -8 -22 -42z', ear));
  const shades = line('M-40 -14H40', INK, 5) + both(shape('M-36 -16H-5C-5 4 -12 8 -21 8 -31 8 -36 0 -36 -16z', INK)) + line('M-30 -11L-22 -1M12 -11L20 -1', '#8fb7dd', 4);
  const open = dot(-19, -9, 6, INK) + dot(19, -9, 6, INK) + dot(-17, -11, 2, '#fff') + dot(21, -11, 2, '#fff') + (eyes ? line('M-30 -18L-14 -25M30 -18L14 -25', INK, 4) : '');
  return (
    (ears === 'curl' ? curls : '') +
    shape(FACE, fur) +
    F('M0 -42C6 -42 6 -8 12 0 26 6 30 18 26 28 20 42 8 44 0 44 -8 44 -20 42 -26 28 -30 18 -26 6 -12 0 -6 -8 -6 -42 0 -42z', muzzle) +
    (ears === 'flop' ? flop : '') +
    (sad ? line('M0 16V24M-14 33C-8 24 8 24 14 33', INK, 3.5) : (tongue ? shape('M-7 28C-8 46 8 46 7 28z', '#e8707a', 3) : '') + MOUTH) +
    NOSE +
    (eyes === 'brille' ? shades : open)
  );
}
const FACE = 'M-40 -14C-40 -54 40 -54 40 -14 44 14 32 46 0 46 -32 46 -44 14 -40 -14z';
const MOUTH = line('M0 16V25C-3 32 -13 32 -16 26M0 25C3 32 13 32 16 26', INK, 3.5);
const NOSE = F('M-10 6C-10 2 10 2 10 6 10 13 4 17 0 17 -4 17 -10 13 -10 6z', INK);
/** Kopf von der Seite, schaut nach rechts, die Nase auf 62/0. */
const profile = ([c, d]: readonly [string, string]) =>
  shape('M-58 60C-60 20 -50 -34 -10 -42 14 -46 24 -30 28 -18L56 -12C66 -8 66 10 56 14L30 20C22 30 14 34 8 60z', c) + shape('M-14 -40C-38 -38 -48 -8 -40 18 -26 26 -10 4 -6 -24z', d) + dot(58, -8, 7, INK) + dot(12, -18, 5, INK) + line('M54 13C46 14 38 10 34 4', INK, 3.5);

/** Pfotenabdruck. */
const paw = (c: string) =>
  `<g fill='${c}'><path d='M0 -1C8 -1 15 8 15 15 15 22 8 22 0 19 -8 22 -15 22 -15 15 -15 8 -8 -1 0 -1z'/>${both(`<ellipse cx='-15' cy='-3' rx='5' ry='7.5' transform='rotate(-28 -15 -3)'/><ellipse cx='-6' cy='-14' rx='5.2' ry='8' transform='rotate(-8 -6 -14)'/>`)}</g>`;
/** Pfote am ausgestreckten Bein, kommt von unten. */
const arm = (c: string) => shape('M-20 170V24C-36 14 -38 -8 -30 -18 -26 -36 26 -36 30 -18 38 -8 36 14 20 24V170z', c) + line('M-10 -26V-13M10 -26V-13', INK, 4);

const PAWNS = { red: ['#d83a34', '#a5211d'], blue: ['#3b82d6', '#255fa3'], green: ['#3f9d55', '#2a7440'], purple: [PURPLE, '#6d3a9e'] } as const;
/** Spielfigur, Fuß auf x/y, 62 hoch, um `turn` Grad gekippt. */
const pawn = (who: keyof typeof PAWNS, x: number, y: number, s: number, turn = 0) => {
  const [c, d] = PAWNS[who];
  return at(x, y, s, shape('M-21 0C-21 -10 -10 -15 -8 -32H8C10 -15 21 -10 21 0A21 11 0 0 1 -21 0Z', c, 3.5) + F('M2 -31H7C10 -15 19 -10 19 0A20 10 0 0 1 4 9C9 2 3 -15 2 -31Z', d) + dot(0, -43, 18, c, 3.5) + F('M4 -59A17 17 0 0 1 4 -27C14 -34 14 -50 4 -59Z', d) + line('M-10 -46C-9 -50 -6 -53 -3 -54', '#fff', 4), turn);
};
const cell = (x: number, y: number, s: number) => at(x, y, s, ell(0, 3, 27, 18, DWOOD) + ell(0, 0, 27, 18, '#fffaf0', 3.5));

const FIRE = 'M-70 40C-92 6 -66 -14 -62 -44 -46 -34 -42 -20 -40 -8 -30 -28 -24 -56 4 -84 2 -58 22 -44 30 -20 38 -28 40 -40 40 -50 62 -30 88 6 70 40Q0 66 -70 40z';
const fire = F(FIRE, '#e2470f') + at(0, 9, 0.76, F(FIRE, '#ff8f1f')) + at(0, 19, 0.48, F(FIRE, YELLOW));
/** Brennendes Feld mit Pfotenabdruck. */
const hot = (x: number, y: number, s: number, turn: number) => at(x, y, s, at(0, -11, 0.38, fire) + ell(0, 3, 27, 18, '#7a1f08') + ell(0, 0, 27, 18, '#ffb02e', 3.5) + `<g transform='translate(0 -1) scale(1 .72)'>${at(0, 0, 0.92, paw(INK), turn)}</g>`);
/** Brennende Figur, vom Feld nach links (-1) oder rechts gekippt, mit dem Bogen ihres Falls. */
const tipped = (who: keyof typeof PAWNS, x: number, y: number, s: number, side: 1 | -1) => {
  const arc = (r: number, a: number, b: number) => {
    const [p, q] = [a, b].map((t) => `${(r * Math.sin((t * Math.PI) / 180)).toFixed(1)} ${(-r * Math.cos((t * Math.PI) / 180)).toFixed(1)}`);
    return `M${p}A${r} ${r} 0 0 1 ${q}`;
  };
  return at(x + side * 26 * s, y - 14 * s, s * 0.46, fire) + pawn(who, x, y, s * 0.95, side * 70) + `<g transform='translate(${x} ${y}) scale(${side * s} ${s})'>${line(arc(64, 0, 40) + arc(49, 0, 32), '#fff', 5)}</g>`;
};
const FALLEN = [tipped('red', 66, 162, 0.84, -1), tipped('blue', 139, 122, 0.82, 1), tipped('green', 63, 82, 0.72, -1), tipped('purple', 129, 52, 0.6, 1)];

const moon = (x: number, y: number, r: number) => dot(x, y, r, '#ffe9a0') + dot(x - r * 0.45, y - r * 0.35, r * 0.15, '#f0d27a') + dot(x + r * 0.5, y + r * 0.3, r * 0.19, '#f0d27a') + dot(x + r * 0.3, y - r * 0.6, r * 0.1, '#f0d27a');
const pine = (x: number, y: number, s: number) => at(x, y, s, F('M0 -64L-14 -40H-7L-20 -18H-10L-26 6H26L10 -18H20L7 -40H14z M-4 4H4V14H-4z', '#0e2119'));
/** Heulender Wolf, sitzend, Fuß auf 0/0. */
const howl =
  F('M-44 0C-50 -34 -34 -56 -16 -70 -8 -82 -8 -92 -4 -104L-22 -116 0 -122C10 -132 24 -146 38 -156L41 -148 34 -140 44 -138C36 -128 30 -120 28 -106 26 -92 28 -84 26 -72 26 -48 24 -26 28 -8L36 0H12L8 -34C4 -24 0 -14 2 -6L8 0zM-40 -4C-56 -2 -74 0 -88 -14 -72 -14 -58 -28 -44 -24z', '#2c3644') +
  F('M28 -106C26 -92 28 -84 26 -72 26 -58 25 -44 25 -32 16 -50 12 -78 18 -98z', '#4a586a');

const RAINBOW = [RED, '#f0822e', YELLOW, GREEN, BLUE, PURPLE];
/** Bunter Hund mit `n` farbigen Streifen, die übrigen sind noch grau. */
const striped = (n: number) => {
  const c = RAINBOW.map((x, i) => (i < n ? x : '#c3c8ce'));
  const ear = 'M-22 -42C-46 -52 -60 -28 -62 -4 -64 20 -54 34 -46 30 -36 24 -40 -8 -22 -42z';
  return (
    shape(ear, c[0]!) +
    `<g transform='scale(-1 1)'>${shape(ear, c[5]!)}</g>` +
    clipped(`<path d='${FACE}'/>`, c.map((x, i) => F(`M${-42 + i * 14} -60h15v120h-15z`, x)).join('')) +
    line(FACE, INK, 4) +
    ell(0, 22, 25, 20, PAPER) +
    MOUTH +
    NOSE +
    both(dot(-19, -12, 9, '#fff') + dot(-19, -11, 5.5, INK))
  );
};

const checkered = (x: number, y: number, rows: number) => Array.from({ length: rows * 2 }, (_, i) => `<rect x='${x + (i % 2) * 12}' y='${y + (i >> 1) * 12}' width='12.3' height='12.3' fill='${(i + (i >> 1)) % 2 ? '#fff' : INK}'/>`).join('');
const poodle = [[-22, -46, 18], [22, -46, 18], [0, -60, 21]].map(([x, y, r]) => dot(x!, y!, r!, '#f1dcc0', 4)).join('') + `<path d='M-22 -44L0 -56 22 -44z' stroke='#f1dcc0' stroke-width='22' stroke-linejoin='round' fill='#f1dcc0'/>` + head({ fur: '#f1dcc0', ear: '#dcbd93', muzzle: '#fffaf0', ears: 'curl', eyes: 'traurig', sad: true });
const cloud = shape('M-50 20C-74 20 -74 -12 -50 -12 -50 -40 -12 -48 0 -28 18 -48 52 -36 48 -10 72 -10 72 20 50 20z', '#7d8a9a');
const plaster = rect(-34, -13, 68, 26, 13, '#f0cfa6', 3.5) + rect(-12, -11, 24, 22, 3, '#dba877', 0) + [[-5, -4], [5, -4], [-5, 5], [5, 5]].map(([x, y]) => dot(x!, y!, 2, DWOOD)).join('');
const brown = { fur: BROWN[0], ear: BROWN[1], muzzle: '#fff3dc' };

/** Auto von oben, schaut nach oben. */
const car =
  both(rect(14, -22, 7, 14, 3, INK, 0) + rect(14, 10, 7, 14, 3, INK, 0)) + shape('M-17 -22C-16 -34 16 -34 17 -22V24C16 33 -16 33 -17 24z', RED) + shape('M-13 -10C-8 -16 8 -16 13 -10L11 -1H-11zM-11 15H11L12 23H-12z', '#bfe0f5', 3) + both(dot(-11, -27, 3.5, YELLOW, 2));
const arrow = (d: string, c: string, w: number) => line(d, INK, w + 6) + line(d, c, w);
/** Startfeld und Bahn mit den vier Zielfeldern. */
const lane =
  line('M26 134H174M137 134V30', '#cdbb9d', 8) +
  [63, 100, 172].map((x) => dot(x, 134, 13, '#fffaf0', 3.5)).join('') +
  dot(137, 134, 19, INK) + dot(137, 134, 17.3, RED) + dot(137, 134, 12.7, '#fffaf0') + F('M129.5 138.3L137 126.5 144.5 138.3z', RED) +
  [104, 78, 52, 26].map((y) => dot(137, y, 11.5, '#f08a84', 3.5) + dot(137, y, 5.2, '#a5211d')).join('');
/** Vier Sprünge zurück, von Feld zu Feld. */
const hops = [172, 137, 102, 67].map((x) => `M${x - 3} 160Q${x - 17.5} 186 ${x - 32} 160`).join('') + 'M29 173L34 160 47 163';

/** Sitzender Hund von vorn mit Rotkreuzweste, der Kopf auf 0/-48. */
const helper =
  arrow('M40 62C64 60 74 44 68 28', '#e0b36a', 9) +
  shape('M-40 78C-58 60 -46 14 -30 -12H30C46 14 58 60 40 78z', '#e0b36a') +
  F('M-16 -10C-24 20 -18 60 0 74 18 60 24 20 16 -10z', '#fff3dc') +
  shape('M-32 -10C-40 6 -46 26 -46 44 -20 56 20 56 46 44 46 26 40 6 32 -10 14 0 -14 0 -32 -10z', RED) +
  F('M-6 5H6V16H17V28H6V39H-6V28H-17V16H-6z', '#fff') +
  both(shape('M-34 80C-38 66 -34 40 -26 24L-10 28C-8 48 -8 66 -8 80z', '#cc9c50')) +
  at(0, -48, 0.92, head({ fur: '#e0b36a', ear: '#b98238', muzzle: '#fff3dc', tongue: true }));

/** Zeichnung als Bild; Kennungen darin gibt es je Seite nur einmal. */
function Art({ svg }: { svg: string }) {
  const id = useId();
  return <g dangerouslySetInnerHTML={{ __html: svg.replaceAll(CLIP, id) }} />;
}
const art = (svg: string) => (): ReactNode => <Art svg={svg} />;

export const DOG_MOTIFS: Readonly<Record<string, (level: number) => ReactNode>> = {
  // Eine Figur stößt eine andere vom Feld.
  koerbchen: art(at(-9, -14, 1.07, cell(80, 150, 1.45) + pawn('blue', 68, 150, 1.36, 10) + boom(107, 98, 0.85) + pawn('red', 122, 146, 1.18, 58) + line('M24 78H42M18 101H37M24 124H38', '#fff', 5))),

  // Spur über brennende Felder; mit jeder Stufe liegt eine Figur mehr daneben.
  'heisse-pfoten': (level) => <Art svg={hot(102, 46, 0.66, 6) + hot(96, 84, 0.78, -6) + hot(104, 126, 0.9, 6) + hot(100, 174, 1.02, -6) + FALLEN.slice(0, Math.max(1, level)).reverse().join('')} />,

  // Vier Pfoten treffen sich in der Mitte.
  rudeltier: art(inHex([BROWN[0], GREY[0], '#f1dcc0', '#4a4f5a'].map((c, i) => `<g transform='rotate(${i * 90} 100 100) translate(100 151)'>${at(0, 0, 1.08, arm(c))}</g>`).join(''))),

  'einsamer-wolf': art(moon(110, 82, 72) + spark(26, 50, 7) + spark(40, 92, 5) + spark(180, 34, 6) + pine(24, 170, 0.8) + pine(178, 172, 0.95) + pine(156, 178, 0.6) + F('M4 168C44 148 152 150 196 166L168 194H32z', '#141a22') + at(98, 160, 0.92, howl)),

  // Mit jeder Stufe ein Streifen mehr, am Ende alle sechs.
  'bunter-hund': (level) => <Art svg={at(100, 104, 1.45, striped(3 + level))} />,

  // Sonnenbrille und Goldkette.
  alphatier: art(at(100, 92, 1.3, head({ ...brown, eyes: 'brille' })) + line('M52 146C70 172 130 172 148 146', DGOLD, 14) + `<path d='M52 146C70 172 130 172 148 146' fill='none' stroke='${GOLD}' stroke-width='9' stroke-dasharray='10 5'/>` + at(100, 172, 0.62, star(5, 26, 11, GOLD))),

  // Heiligenschein.
  stubenrein: art(`<ellipse cx='100' cy='34' rx='44' ry='13' fill='none' stroke='${INK}' stroke-width='15'/><ellipse cx='100' cy='34' rx='44' ry='13' fill='none' stroke='${GOLD}' stroke-width='8'/>` + at(100, 116, 1.28, head({ fur: '#fff6e6', ear: '#efe3d2', muzzle: '#fffdf8' })) + spark(30, 70, 14) + spark(172, 76, 12) + spark(166, 164, 9)),

  // Vier Felder zurück über den Start, dann vorwärts ins Ziel.
  einparken: art(lane + at(38, 134, 1.02, car, 90) + arrow(hops, YELLOW, 5) + arrow('M56 104C90 106 104 92 106 58M93 70L106 54 118 71', '#7ee08a', 7)),

  // Weste mit Kreuz, daneben die Figur, um die er sich kümmert.
  assistenzhund: art(at(84, 110, 0.98, helper) + pawn('blue', 152, 178, 0.95)),

  // Zwei Hunde vor dem Zielband.
  schnauzenlaenge: art(checkered(154, 22, 13) + at(62, 78, 0.78, profile(GREY)) + at(94, 124, 0.9, profile(BROWN)) + line('M18 60H4M22 82H6M24 150H8', '#fff', 5)),

  // Regenwolke genau über dem Pudel.
  'begossener-pudel': art(at(100, 142, 0.92, poodle) + at(100, 46, 1.05, cloud) + line([[44, 78], [70, 74], [132, 74], [158, 78], [30, 112], [170, 112], [24, 146], [178, 146]].map(([x, y]) => `M${x} ${y}l-5 18`).join(''), RAIN, 6)),

  // Pflaster und Sternchen.
  'schwanz-gebissen': art(at(100, 104, 1.34, head({ ...brown, eyes: 'traurig', sad: true })) + at(134, 58, 0.95, plaster, 34) + at(36, 34, 0.55, star(5, 26, 11, YELLOW), -18) + at(66, 18, 0.55, star(5, 26, 11, YELLOW), 12)),
};
