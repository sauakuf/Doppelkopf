/** Wappen eines Stammtischs: helles Zeichen auf farbigem Feld. Bei hohem Kontrast weiß auf schwarz (styles.css). */
import type { CSSProperties, ReactNode } from 'react';
import { useAtTable } from '../at-table';
import { type CrestShape, type CrestSymbol, type TableLook, colorHex } from '../net/table-look';

/** Umrisse in einem Feld von 100 × 100, dazu Mitte und Größe des Zeichens. */
const SHAPES: Record<CrestShape, { d: string; y: number; s: number }> = {
  schild: { d: 'M10 8H90V48C90 72 72 87 50 96C28 87 10 72 10 48Z', y: 47, s: 0.62 },
  rund: { d: 'M50 5A45 45 0 0 1 50 95A45 45 0 0 1 50 5Z', y: 50, s: 0.62 },
  raute: { d: 'M50 3L97 50L50 97L3 50Z', y: 50, s: 0.5 },
  banner: { d: 'M14 6H86V94L50 76L14 94Z', y: 42, s: 0.6 },
};

const suit = (d: string) => <path d={d} transform="translate(50 50) scale(1.08) translate(-100 -101)" />;

/** Zeichen in einem Feld von 100 × 100. `cut`: Aussparungen in der Farbe des Feldes. */
const SYMBOLS: Record<Exclude<CrestSymbol, 'buchstabe'>, ReactNode> = {
  kreuz: suit('M100 56C80 56 74 78 86 90C66 82 52 98 60 114C68 130 90 128 96 116C96 132 92 142 84 148H116C108 142 104 132 104 116C110 128 132 130 140 114C148 98 134 82 114 90C126 78 120 56 100 56Z'),
  pik: suit('M100 54C86 78 56 90 60 114C64 134 88 132 96 120C96 134 92 142 84 148H116C108 142 104 134 104 120C112 132 136 134 140 114C144 90 114 78 100 54Z'),
  herz: <path d="M50 28C38 2 2 10 6 42C10 64 36 76 50 96C64 76 90 64 94 42C98 10 62 2 50 28Z" />,
  karo: <path d="M50 2L88 50L50 98L12 50Z" />,
  krone: <path d="M8 76L2 26L28 48L50 12L72 48L98 26L92 76ZM10 82H90V94H10Z" />,
  stern: <path d="M50 2L62 36L98 37L69 59L80 94L50 73L20 94L31 59L2 37L38 36Z" />,
  krug: (
    <>
      <path d="M14 34H68V88Q68 96 60 96H22Q14 96 14 88Z" />
      <path d="M68 44H80Q92 44 92 56V68Q92 82 68 82" fill="none" stroke="currentColor" strokeWidth="9" />
      <path d="M12 34Q2 30 6 20Q10 11 21 14Q27 2 41 6Q55 0 62 13Q76 12 76 24Q76 34 66 34Z" />
      <path className="cut" d="M26 46H32V84H26ZM38 46H44V84H38ZM50 46H56V84H50Z" />
    </>
  ),
  fuchs: (
    <>
      <path d="M8 4L38 28H62L92 4L96 48L72 72L50 98L28 72L4 48Z" />
      <path className="cut" d="M24 44L42 52L38 58L28 54ZM76 44L58 52L62 58L72 54ZM43 84H57L50 93Z" />
    </>
  ),
  schwein: (
    <>
      <path d="M12 6L40 14Q50 12 60 14L88 6L84 34Q94 46 94 58Q94 94 50 94Q6 94 6 58Q6 46 16 34Z" />
      <path className="cut" d="M28 40A5 5 0 1 1 28 50A5 5 0 1 1 28 40ZM72 40A5 5 0 1 1 72 50A5 5 0 1 1 72 40ZM50 54C70 54 74 62 74 68C74 76 66 82 50 82C34 82 26 76 26 68C26 62 30 54 50 54Z" />
      <path d="M41 62A5.5 6 0 1 1 41 74A5.5 6 0 1 1 41 62ZM59 62A5.5 6 0 1 1 59 74A5.5 6 0 1 1 59 62Z" />
    </>
  ),
  anker: (
    <>
      <circle cx="50" cy="14" r="9" fill="none" stroke="currentColor" strokeWidth="7" />
      <path d="M45 22H55V34H74V43H55V82C68 80 76 72 79 62L70 65L85 46L96 67L88 64C84 84 68 96 50 98C32 96 16 84 12 64L4 67L15 46L30 65L21 62C24 72 32 80 45 82V43H26V34H45Z" />
    </>
  ),
  tanne: <path d="M50 2L74 32H63L84 58H70L92 84H56V98H44V84H8L30 58H16L37 32H26Z" />,
};

/** Erster Buchstabe oder erste Ziffer des Namens. */
export const crestLetter = (name: string): string => (/[\p{L}\p{N}]/u.exec(name)?.[0] ?? '?').toLocaleUpperCase('de');

/** Nur Schmuck: Der Name des Stammtischs steht immer daneben, deshalb für Bildschirmleser unsichtbar. */
export function Crest({ look, name }: { look: Pick<TableLook, 'shape' | 'symbol' | 'color'>; name: string }) {
  const { d, y, s } = SHAPES[look.shape];
  return (
    <svg className="crest" viewBox="0 0 100 100" aria-hidden="true" style={{ '--c': colorHex(look.color) } as CSSProperties}>
      <path className="field" d={d} />
      <g className="sign" transform={`translate(50 ${y}) scale(${s}) translate(-50 -50)`}>
        {look.symbol === 'buchstabe' ? (
          <text x="50" y="84" textAnchor="middle">
            {crestLetter(name)}
          </text>
        ) : (
          SYMBOLS[look.symbol]
        )}
      </g>
    </svg>
  );
}

/** Schild „Online · Code“ in der Kopfzeile, am Stammtisch mit dessen Wappen, Namen und Farbe. */
export function OnlineChip({ children }: { children: ReactNode }) {
  const at = useAtTable();
  if (!at?.look) return <span className="online-chip">Online · {children}</span>;
  return (
    <span className="online-chip at-table" style={{ '--c': colorHex(at.look.color) } as CSSProperties}>
      <Crest look={at.look} name={at.name} />
      {at.name} · {children}
    </span>
  );
}
