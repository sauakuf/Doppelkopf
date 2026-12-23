/** Kartenrückseiten zur Auswahl: das Foto der echten Karten und gezeichnete Muster (SVG, im Format der Kartenbilder). */
export interface CardBack {
  id: string;
  name: string;
  src: string;
}

const W = 208;
const H = 296;

/** Karte mit hellem Rand; das Musterfeld ist 176×264 groß und beginnt bei (16, 16). */
function draw(field: string, tile: { size: [number, number]; body: string; rotate?: number } | null, over = ''): string {
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${W} ${H}' width='${W}' height='${H}'><defs>` +
    (tile ? `<pattern id='p' width='${tile.size[0]}' height='${tile.size[1]}' patternUnits='userSpaceOnUse' patternTransform='translate(104 148)${tile.rotate ? ` rotate(${tile.rotate})` : ''}'>${tile.body}</pattern>` : '') +
    `<clipPath id='c'><rect x='16' y='16' width='176' height='264' rx='7'/></clipPath></defs>` +
    `<rect x='1' y='1' width='206' height='294' rx='12' fill='#fbf7ec' stroke='#9a8f78' stroke-width='2'/>` +
    `<g clip-path='url(#c)'><rect x='16' y='16' width='176' height='264' fill='${field}'/>${tile ? "<rect x='16' y='16' width='176' height='264' fill='url(#p)'/>" : ''}${over}</g></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const frame = (color: string, inset = 24, width = 2) => `<rect x='${inset}' y='${inset}' width='${W - 2 * inset}' height='${H - 2 * inset}' rx='5' fill='none' stroke='${color}' stroke-width='${width}'/>`;

/** Klassisches Rautengitter mit Punkt in jeder Raute. */
const lattice = (field: string, line: string) =>
  draw(
    field,
    { size: [22, 22], rotate: 45, body: `<path d='M0 0H22M0 0V22' stroke='${line}' stroke-width='5'/><circle cx='11' cy='11' r='3.2' fill='${line}'/>` },
    `<rect x='16' y='16' width='176' height='264' rx='7' fill='none' stroke='${field}' stroke-width='14'/>${frame(line, 23, 2)}`,
  );

/** Sterne der Nacht: fest verteilt, unten wie oben gleich viele. */
const STARS: readonly [number, number, number][] = [[40, 44, 2], [66, 82, 1.3], [150, 38, 1.6], [172, 78, 2.2], [36, 118, 1.5], [178, 128, 1.3], [52, 158, 2.1], [160, 178, 1.7], [30, 206, 1.4], [84, 214, 1.8], [128, 236, 2.2], [174, 226, 1.3], [54, 252, 1.6], [100, 40, 1.2], [104, 262, 1.2]];
const NIGHT =
  STARS.map(([x, y, r]) => `<circle cx='${x}' cy='${y}' r='${r}' fill='#f3e3b0'/>`).join('') +
  "<circle cx='104' cy='140' r='44' fill='#f0d98f'/><circle cx='122' cy='128' r='38' fill='#16213f'/>" +
  frame('#c9ab5e');

/** Strahlen aus der Mitte, dazu Bögen in den Ecken. */
const RAYS =
  Array.from({ length: 24 }, (_, i) => `<path d='M104 148 L104 -30' stroke='#c9a24a' stroke-width='${i % 2 ? 1.2 : 3}' transform='rotate(${i * 15} 104 148)'/>`).join('') +
  [44, 34, 24].map((r, i) => `<circle cx='104' cy='148' r='${r}' fill='#1b1b1f' stroke='#c9a24a' stroke-width='${i === 1 ? 1.2 : 3}'/>`).join('') +
  "<path d='M104 132 114 148 104 164 94 148z' fill='#c9a24a'/>" +
  [[16, 16], [192, 16], [16, 280], [192, 280]].flatMap(([x, y]) => [46, 36, 26].map((r) => `<circle cx='${x}' cy='${y}' r='${r}' fill='#1b1b1f' stroke='#c9a24a' stroke-width='2.4'/>`)).join('') +
  frame('#c9a24a', 20, 2.4);

export const CARD_BACKS: readonly CardBack[] = [
  { id: 'ornament', name: 'Ornament', src: `${import.meta.env.BASE_URL}cards/back.webp` },
  { id: 'rauten-rot', name: 'Rauten rot', src: lattice('#a62a2a', '#f7e9dc') },
  { id: 'rauten-blau', name: 'Rauten blau', src: lattice('#24508c', '#e8eff8') },
  {
    id: 'schuppen',
    name: 'Schuppen',
    src: draw('#1f5c3d', { size: [32, 32], body: [[16, 32], [0, 16], [32, 16], [16, 0]].map(([x, y]) => [16, 11, 6].map((r, i) => `<circle cx='${x}' cy='${y}' r='${r}' fill='${i === 1 ? '#2d7a53' : '#1f5c3d'}' stroke='#cfe3c4' stroke-width='1.6'/>`).join('')).join('') }, frame('#cfe3c4', 20, 3)),
  },
  {
    id: 'karo',
    name: 'Schottenkaro',
    src: draw('#7d2430', { size: [44, 44], body: "<path d='M0 11H44M11 0V44' stroke='#1c3a34' stroke-width='16' opacity='.75'/><path d='M0 33H44M33 0V44' stroke='#e9c36a' stroke-width='2'/><path d='M0 11H44M11 0V44' stroke='#f3e9d6' stroke-width='1.4'/>" }),
  },
  { id: 'nacht', name: 'Mondnacht', src: draw('#16213f', null, NIGHT) },
  { id: 'strahlen', name: 'Goldstrahlen', src: draw('#1b1b1f', null, RAYS) },
  { id: 'schlicht', name: 'Schlicht', src: draw('#5b6b7a', null, frame('#dfe5ea', 28, 3)) },
];

export const backOf = (id: string): CardBack => CARD_BACKS.find((b) => b.id === id) ?? CARD_BACKS[0]!;
