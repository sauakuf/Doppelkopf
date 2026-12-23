import { useId } from 'react';
import { type Erfolg, RARITIES, type Rarity } from '../erfolge';
import { BACK, faceSrc } from '../table-info';

/** Farben je Seltenheit: Akzent, Rand, Fläche, dunkler Grund, Glanz. */
const COLORS: Record<Rarity | 'locked', readonly [accent: string, edge: string, plate: string, deep: string, shine: string]> = {
  locked: ['#8c8f94', '#5b5f66', '#3a3d42', '#1c1e21', '#a9acb1'],
  common: ['#a9b1ba', '#6f7984', '#3c444d', '#191d22', '#e3e8ed'],
  uncommon: ['#5fd083', '#2f8a52', '#1d5a36', '#0a2115', '#c4f5d2'],
  rare: ['#5fb0ff', '#2f78c4', '#1b4a86', '#081a33', '#cfe7ff'],
  epic: ['#c583ff', '#8a43cf', '#5a2492', '#1d0a35', '#efdcff'],
  legendary: ['#ffc94a', '#d98a16', '#8f4a08', '#2b1203', '#fff1c0'],
};

/** Fuchskopf aus Flächen, linke Hälfte in einem Feld von 200 × 200: Punkte und Farbe (Nummer in `FOX`). */
const FOX_HALF: readonly (readonly [points: string, color: number])[] = [
  ['22,4 34,86 72,56', 0], ['30,24 40,74 62,56', 3], ['72,56 100,66 100,112', 1], ['72,56 34,86 78,104', 2], ['72,56 78,104 100,112', 0],
  ['34,86 12,112 78,104', 0], ['12,112 46,140 78,104', 4], ['46,140 86,160 78,104', 5], ['78,104 100,112 100,170', 2], ['78,104 86,160 100,170', 1],
  ['86,160 100,186 100,166', 6], ['56,97 78,104 74,112', 6], ['66,100.5 73,103 70,107', 7],
];
const EYES = ['#20140f', '#ffd77a'];
const FOX = {
  red: [['#f0822e', '#ff9d45', '#d9651c', '#5a2413', '#fff6ea', '#e6d6c6', ...EYES], ['#d9651c', '#f0822e', '#b94e12', '#45190d', '#efe2d3', '#cdbbaa', ...EYES]],
  gold: [['#ffcf5a', '#fff0b0', '#e79a1c', '#6a2c05', '#fffdf0', '#f7dc98', ...EYES], ['#e79a1c', '#ffcf5a', '#b96a0b', '#4d1e03', '#fbe9bb', '#dfb75c', ...EYES]],
} as const;

function Fox({ gold }: { gold: boolean }) {
  const half = (colors: readonly string[]) => FOX_HALF.map(([points, c], i) => <polygon key={i} points={points} fill={colors[c]} stroke={colors[c]} strokeWidth="0.6" />);
  const [left, right] = gold ? FOX.gold : FOX.red;
  return (
    <g transform="translate(64 65) scale(0.86)">
      {half(left)}
      <g transform="translate(200 0) scale(-1 1)">{half(right)}</g>
    </g>
  );
}

const hexagon = (r: number) => [0, 1, 2, 3, 4, 5].map((i) => `${(150 + r * Math.sin((i * Math.PI) / 3)).toFixed(1)},${(150 - r * Math.cos((i * Math.PI) / 3)).toFixed(1)}`).join(' ');
const SPARKS: readonly (readonly [x: number, y: number, size: number])[] = [[34, 62, 9], [262, 44, 8], [272, 226, 10], [52, 246, 7], [18, 190, 5], [226, 22, 5], [284, 120, 5], [70, 24, 6], [240, 268, 6], [92, 278, 4]];
const spark = ([x, y, s]: readonly [number, number, number]) => `M${x} ${y - s}Q${x} ${y} ${x + s} ${y}Q${x} ${y} ${x} ${y + s}Q${x} ${y} ${x - s} ${y}Q${x} ${y} ${x} ${y - s}`;

/** Abzeichen einer Karte: Motiv im Sechseck, mit jeder Stufe prächtiger. `rarity` null: noch nicht erreicht. */
export function ErfolgEmblem({ e, rarity, secret = false }: { e: Erfolg; rarity: Rarity | null; /** Motiv nicht verraten. */ secret?: boolean }) {
  const id = useId();
  const [accent, edge, plate, deep, shine] = COLORS[rarity ?? 'locked'];
  const level = rarity ? RARITIES.indexOf(rarity) : -1;
  const metal = `url(#${id}m)`;
  const cards = typeof e.art === 'string' ? [] : e.art;
  const word = secret ? '?' : typeof e.art === 'string' ? e.art : null;
  return (
    <svg className="ek-emblem" viewBox="0 0 300 300" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}m`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={shine} />
          <stop offset="0.25" stopColor={edge} />
          <stop offset="0.5" stopColor={shine} />
          <stop offset="0.72" stopColor={plate} />
          <stop offset="1" stopColor={accent} />
        </linearGradient>
        <radialGradient id={`${id}g`}>
          <stop offset="0" stopColor={shine} stopOpacity="0.9" />
          <stop offset="1" stopColor={accent} stopOpacity="0" />
        </radialGradient>
        <clipPath id={`${id}c`}>
          <polygon points={hexagon(94)} />
        </clipPath>
      </defs>
      {level >= 2 && <circle cx="150" cy="150" r="150" fill={`url(#${id}g)`} opacity={0.2 + level * 0.12} />}
      {level >= 3 &&
        [1, -1].map((side) => (
          <g key={side} transform={`translate(150 150) scale(${side} 1)`} fill={metal} stroke={deep} strokeWidth="1.5">
            {Array.from({ length: level }, (_, j) => (
              <path key={j} d={`M${86 - j * 4} ${-30 + j * 26}L${140 - j * 8} ${-70 + j * 28}L${134 - j * 9} ${-32 + j * 27}L${84 - j * 5} ${j * 22}Z`} />
            ))}
          </g>
        ))}
      <polygon points={hexagon(112)} fill={metal} />
      <polygon points={hexagon(101)} fill={deep} />
      <polygon points={hexagon(95)} fill={plate} stroke={accent} strokeWidth="1.5" />
      <g className="ek-motif">
        {word !== null ? (
          <text x="150" y="150" dy="0.33em" textAnchor="middle" fontSize={secret ? 130 : [130, 130, 104, 78, 62][word.length] ?? 54} fill={shine}>
            {word}
          </text>
        ) : e.id === 'treibjagd' ? (
          <Fox gold={rarity === 'legendary'} />
        ) : (
          <g clipPath={`url(#${id}c)`}>
            {/* Ein voller Fächer etwas kleiner, damit er ins Sechseck passt. */}
            <g transform={cards.length > 4 ? 'translate(150 150) scale(0.76) translate(-150 -158)' : undefined}>
            {cards.map((c, i) => {
              const at = i - (cards.length - 1) / 2;
              return (
                <g key={i} transform={`rotate(${at * 11} 150 300) translate(${at * 6} 0)`}>
                  <image href={c === 'back' ? BACK : faceSrc(`${c}-1`)} x="111" y="95" width="78" height="111" />
                  <rect x="111" y="95" width="78" height="111" rx="5" fill="none" stroke={deep} strokeWidth="1.8" />
                </g>
              );
            })}
            </g>
          </g>
        )}
      </g>
      {level === 4 && <path d="M112 58l-6-30 22 15 22-26 22 26 22-15-6 30z" transform="translate(0 -6)" fill={metal} stroke={deep} strokeWidth="2" />}
      {level >= 3 && <path className="ek-sparks" d={SPARKS.slice(0, level === 4 ? 10 : 5).map(spark).join('')} fill={shine} />}
    </svg>
  );
}
