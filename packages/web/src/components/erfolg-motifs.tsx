import type { SchweinLevel } from '@doppelkopf/engine';
import { type ReactNode, useId } from 'react';
import { DOG_MOTIFS } from './dog-motifs';
import { pigSrc } from './PigPicture';

/**
 * Wappenmotive der Erfolge, je in einem Feld von 200 × 200 (sichtbar ist etwa ein Kreis mit Radius 90 um die Mitte).
 * Alles sind einfache Flächen mit wenigen Farben; auf „legendär“ färbt `ErfolgEmblem` sie golden ein. `level` 0–4 ist
 * die Seltenheit: Manche Motive wachsen mit.
 */
export type Motif = (level: number) => ReactNode;

/** Fläche: Pfad und Füllfarbe. */
const F = ({ d, c, o }: { d: string; c: string; o?: number }) => <path d={d} fill={c} opacity={o} />;
/** Linie. */
const L = ({ d, c, w }: { d: string; c: string; w: number }) => <path d={d} fill="none" stroke={c} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />;
const O = ({ x, y, r, c, line, w, o }: { x: number; y: number; r: number; c?: string; line?: string; w?: number; o?: number }) => <circle cx={x} cy={y} r={r} opacity={o} fill={c ?? 'none'} stroke={line} strokeWidth={w} />;
/** Linke Hälfte zeichnen, die rechte entsteht gespiegelt und etwas dunkler: So wirkt das Motiv geschliffen. */
const Both = ({ children }: { children: ReactNode }) => (
  <>
    {children}
    <g transform="translate(200 0) scale(-1 1)" style={{ filter: 'brightness(0.84)' }}>
      {children}
    </g>
  </>
);
const At = ({ x, y, s = 1, r = 0, children }: { x: number; y: number; s?: number; r?: number; children: ReactNode }) => <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s}) translate(-100 -100)`}>{children}</g>;
/** Schweinebild, das das ganze Sechseck des Wappens füllt. */
function Pig({ level }: { level: SchweinLevel }) {
  const id = useId();
  return (
    <>
      <clipPath id={id}>
        <polygon points="100,-11.5 195.5,43.5 195.5,154 100,209 4.5,154 4.5,43.5" />
      </clipPath>
      <image href={pigSrc(level)} x={-10.5} y={-11.5} width={221} height={221} preserveAspectRatio="xMidYMid slice" clipPath={`url(#${id})`} />
    </>
  );
}
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

const INK = '#20140f';
const PAPER = '#fff6ea';
const GOLD = '#f2b632';
const DARK_GOLD = '#b9780f';

/** Fuchskopf, zugleich das Motiv von „Treibjagd“. */
const Fox = () => (
  <Both>
    <F d="M22 4L34 86 72 56zM72 56L78 104 100 112zM34 86L12 112 78 104z" c="#f0822e" />
    <F d="M30 24L40 74 62 56z" c="#5a2413" />
    <F d="M72 56L100 66 100 112zM78 104L86 160 100 170z" c="#ff9d45" />
    <F d="M72 56L34 86 78 104zM78 104L100 112 100 170z" c="#d9651c" />
    <F d="M12 112L46 140 78 104z" c={PAPER} />
    <F d="M46 140L86 160 78 104z" c="#e6d6c6" />
    <F d="M86 160L100 186 100 166zM56 97L78 104 74 112z" c={INK} />
    <F d="M66 100.5L73 103 70 107z" c="#ffd77a" />
  </Both>
);

const HEART = 'M100 84C84 58 50 74 60 104C66 122 88 132 100 148C112 132 134 122 140 104C150 74 116 58 100 84Z';
const DIAMOND = 'M100 56L138 102 100 148 62 102Z';
const SPADE = 'M100 54C86 78 56 90 60 114C64 134 88 132 96 120C96 134 92 142 84 148H116C108 142 104 134 104 120C112 132 136 134 140 114C144 90 114 78 100 54Z';
const CLUB = 'M100 56C80 56 74 78 86 90C66 82 52 98 60 114C68 130 90 128 96 116C96 132 92 142 84 148H116C108 142 104 132 104 116C110 128 132 130 140 114C148 98 134 82 114 90C126 78 120 56 100 56Z';

const Target = () => (
  <>
    {([[78, '#c0392b'], [62, PAPER], [46, '#c0392b'], [30, PAPER], [14, '#c0392b']] as const).map(([r, c]) => (
      <O key={r} x={100} y={104} r={r} c={c} />
    ))}
    <F d="M100 26A78 78 0 0 1 100 182Z" c="#000" o={0.13} />
  </>
);
/** Pfeil, dessen Spitze in (100|100) steckt. */
const Arrow = () => (
  <>
    <L d="M100 100L158 42" c={INK} w={9} />
    <L d="M100 100L158 42" c="#c98b4a" w={5} />
    <F d="M150 50L150 26 172 8 172 28zM150 50L174 50 192 28 172 28z" c="#3b82d6" />
    <F d="M150 50L174 50 192 28 172 28z" c="#255fa3" />
  </>
);

/** Lorbeerkranz, links und rechts sieben Blätter. */
const Laurel = () => (
  <Both>
    <L d="M94 178C40 168 14 122 30 54" c="#3f7d3a" w={5} />
    {([[34, 60, -10], [24, 84, -28], [24, 108, -45], [32, 132, -62], [47, 152, -80], [66, 167, -98]] as const).map(([x, y, r]) => (
      <g key={y} transform={`translate(${x} ${y}) rotate(${r})`}>
        <F d="M0 6C-16 0 -16 -18 -6 -28C2 -18 4 -6 0 6Z" c="#69b355" />
        <F d="M2 8C16 0 18 -14 12 -26C2 -18 -2 -6 2 8Z" c="#4c9340" />
      </g>
    ))}
  </Both>
);

const Star = ({ x, y, r, c = GOLD }: { x: number; y: number; r: number; c?: string }) => (
  <polygon fill={c} points={range(10).map((i) => { const a = (i * Math.PI) / 5; const q = i % 2 ? r * 0.42 : r; return `${(x + q * Math.sin(a)).toFixed(1)},${(y - q * Math.cos(a)).toFixed(1)}`; }).join(' ')} />
);

const FLAME = [0.5, 0.7, 0.92, 1.08, 1.2];
const Flame = () => (
  <>
    <F d="M100 8C112 44 154 60 154 118C154 160 130 186 100 186C68 186 44 160 46 120C48 94 64 84 66 58C78 66 84 76 86 88C98 66 104 40 100 8Z" c="#e2461f" />
    <F d="M100 8C112 44 154 60 154 118C154 160 130 186 100 186C116 150 112 80 100 8Z" c="#b8300f" />
    <F d="M102 72C108 96 134 106 134 138C134 166 120 184 100 184C78 184 66 166 66 144C66 126 78 118 80 102C88 108 92 114 92 122C100 108 104 92 102 72Z" c="#ff9a2e" />
    <F d="M102 122C104 136 118 142 118 160C118 176 110 184 100 184C88 184 82 174 82 162C82 150 90 146 92 136C98 140 98 144 98 148C102 140 103 132 102 122Z" c="#ffe27a" />
  </>
);

/** Feder ab (x|y), `r` Grad gegen oben gedreht. */
const Feather = ({ x, y, r, len, w, c }: { x: number; y: number; r: number; len: number; w: number; c: string }) => (
  <path d={`M0 0C${-w} ${-len * 0.35} ${-w * 0.8} ${-len * 0.8} 0 ${-len}C${w * 0.8} ${-len * 0.8} ${w} ${-len * 0.35} 0 0Z`} transform={`translate(${x} ${y}) rotate(${r})`} fill={c} />
);

const Steam = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => <path transform={`translate(${x} ${y}) scale(${s})`} d="M0 0C-12 -12 12 -22 0 -36C-8 -46 2 -54 6 -60" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" opacity="0.75" />;

/** Gefiederter Kragen, der den Kopf in den Hals übergehen lässt. */
const Collar = ({ c, d, y = 58 }: { c: string; d: string; y?: number }) => (
  <g transform={`translate(0 ${y})`}>
    <F d="M88 0L85 13 92 10 95 19 100 12V0Z" c={c} /><F d="M112 0L115 13 108 10 105 19 100 12V0Z" c={d} />
  </g>
);
/** Kopf des Phönix. Auf „legendär“ erhebt er ihn und schreit. */
const PhoenixHead = ({ scream }: { scream: boolean }) => (
  <g transform="translate(100 60) scale(1.15) translate(-100 -60)">
    {scream ? (
      <>
        <F d="M96 24L66 26 80 34 60 42 78 46 64 60 86 58Z" c="#c92f12" /><F d="M98 26L78 30 88 36 74 44 87 47 80 56 92 56Z" c="#ffa531" />
        <F d="M88 66C82 50 84 34 94 25C102 18 112 18 118 23L120 38C114 44 112 54 113 66Z" c="#ff7f2a" />
        <F d="M113 66C112 54 114 44 120 38L108 42C100 48 98 56 100 66Z" c="#d9500f" />
        <F d="M110 20C118 10 128 6 142 8C136 12 133 18 128 24L117 31Z" c="#ffd34d" />
        <F d="M112 30L128 23 122 31 128 38 114 43Z" c="#8f1d20" /><F d="M111 38L118 36C125 39 131 38 137 35C134 44 124 50 113 46Z" c="#d99a1a" />
        <F d="M97 32L111 23 113 27 107 32Z" c={INK} /><O x={107.5} y={28.5} r={1.9} c="#ffe27a" />
        <Collar c="#ff7f2a" d="#d9500f" y={65} />
      </>
    ) : (
      <>
        <F d="M104 20L70 12 84 24 62 26 80 35 60 42 82 46 70 58 92 58Z" c="#c92f12" />
        <F d="M106 21L82 18 92 27 76 31 90 38 78 46 94 50Z" c="#ffa531" />
        <F d="M88 62C84 50 84 34 94 26C102 18 116 20 122 30L120 44C114 48 112 54 112 62Z" c="#ff7f2a" />
        <F d="M88 62C94 56 104 54 120 44C114 48 112 54 112 62Z" c="#d9500f" />
        <F d="M117 27C130 26 140 34 138 50C134 44 128 43 120 45L113 40Z" c="#ffd34d" />
        <F d="M113 40L120 45C128 43 134 44 138 50C137 44 130 38 113 38Z" c="#c98a12" />
        <F d="M98 27L118 34 117 38 108 40 102 35Z" c={INK} /><O x={110} y={36.5} r={2.2} c="#ffe27a" />
        <F d="M94 24L120 30 119 34 98 29Z" c="#ffe27a" />
        <Collar c="#ff7f2a" d="#d9500f" y={61} />
      </>
    )}
  </g>
);

/** Stille Wasserfläche mit Wellenringen nach einem Einschlag. */
const Pool = () => (
  <>
    <ellipse cx="100" cy="142" rx="94" ry="40" fill="#0f3f73" />
    <ellipse cx="100" cy="140" rx="94" ry="38" fill="#2f7fc4" />
    <ellipse cx="100" cy="141" rx="80" ry="31" fill="#1c5f9f" />
    <ellipse cx="100" cy="139" rx="76" ry="28" fill="#4a9fdc" />
    <ellipse cx="100" cy="140" rx="58" ry="21" fill="#1c5f9f" />
    <ellipse cx="100" cy="138" rx="54" ry="18.5" fill="#6bbcf0" />
    <ellipse cx="100" cy="139" rx="36" ry="12.5" fill="#15508a" />
    <path d="M12 130C22 114 48 105 78 102M188 150C178 164 152 173 122 176M32 130C42 120 58 114 78 112M168 148C158 158 142 164 124 166" fill="none" stroke="#dff3ff" strokeWidth="3.5" strokeLinecap="round" />
  </>
);
/** Wassersäule, die nach dem Einschlag in der Mitte hochschießt. */
const Jet = ({ top }: { top: number }) => (
  <>
    <path d={`M66 142C86 138 91 124 92 ${top + 34}C92 ${top + 22} 88 ${top + 18} 88 ${top + 11}A12 12 0 0 1 112 ${top + 11}C112 ${top + 18} 108 ${top + 22} 108 ${top + 34}C109 124 114 138 134 142C122 150 78 150 66 142Z`} fill="#a9dcfa" />
    <path d={`M100 ${top - 1}A12 12 0 0 1 112 ${top + 11}C112 ${top + 18} 108 ${top + 22} 108 ${top + 34}C109 124 114 138 134 142C126 147 112 148 100 148Z`} fill="#3f97d8" />
    <L d={`M95 ${top + 8}C95 ${top + 14} 97 ${top + 24} 97 ${top + 42}`} c="#fff" w={3.5} />
  </>
);
const Drop = ({ x, y, r }: { x: number; y: number; r: number }) => (<><O x={x} y={y} r={r} c="#a9dcfa" /><path d={`M${x} ${y - r}A${r} ${r} 0 0 1 ${x} ${y + r}Z`} fill="#3f97d8" /><O x={x - r * 0.35} y={y - r * 0.35} r={r * 0.25} c="#fff" /></>);
const Ring = ({ x, y, r, c = GOLD }: { x: number; y: number; r: number; c?: string }) => (<><circle cx={x} cy={y} r={r} fill="none" stroke={DARK_GOLD} strokeWidth={r * 0.42} /><circle cx={x - 1} cy={y - 1} r={r} fill="none" stroke={c} strokeWidth={r * 0.26} /></>);

/** Aufgefächerte Karten: Farbzeichen, Farbe, Wert. */
const FanCards = ({ cards, x, y, s }: { cards: readonly (readonly [string, string, string])[]; x: number; y: number; s: number }) => (
  <At x={x} y={y} s={s}>
    {cards.map(([d, c, t], i) => {
      const a = (i - (cards.length - 1) / 2) * 17;
      return (
        <g key={i} transform={`rotate(${a} 100 190)`}>
          <rect x="70" y="34" width="60" height="88" rx="7" fill={i % 2 ? '#fff6ea' : '#efe3d2'} stroke={INK} strokeWidth="3" />
          <text x="80" y="55" textAnchor="middle" fontSize="20" fill={c}>{t}</text>
          <At x={102} y={86} s={0.42}><F d={d} c={c} /></At>
        </g>
      );
    })}
  </At>
);
const NULLCARDS = [[CLUB, INK, '7'], [HEART, '#d0312d', '8'], [SPADE, INK, '9'], [DIAMOND, '#d0312d', '7']] as const;

/** Kartenrücken. */
const Back = ({ x, y, r, s = 1 }: { x: number; y: number; r: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
    <rect x="-30" y="-43" width="60" height="86" rx="7" fill="#fff6ea" stroke={INK} strokeWidth="3" />
    <rect x="-23" y="-36" width="46" height="72" rx="4" fill="#a92b26" />
    <path d="M0 -30L18 0 0 30 -18 0ZM0 -16L9 0 0 16 -9 0Z" fill="#f2b632" fillRule="evenodd" />
  </g>
);

/** Einzelne Karte, offen. */
const FaceCard = ({ x, y, r, s = 1, d, c, t }: { x: number; y: number; r: number; s?: number; d: string; c: string; t: string }) => (
  <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
    <rect x="-36" y="-52" width="72" height="104" rx="8" fill={PAPER} stroke={INK} strokeWidth="3" />
    <text x="-23" y="-28" textAnchor="middle" fontSize="24" fontWeight="700" fill={c}>{t}</text>
    <At x={2} y={6} s={0.62}><F d={d} c={c} /></At>
  </g>
);
/** Zeichnet `children` nur innerhalb des Vielecks `points`. */
const Clip = ({ points, children }: { points: string; children: ReactNode }) => {
  const id = useId();
  return <><clipPath id={id}><polygon points={points} /></clipPath><g clipPath={`url(#${id})`}>{children}</g></>;
};
const Txt = ({ x, y, s, c = INK, children }: { x: number; y: number; s: number; c?: string; children: ReactNode }) => <text x={x} y={y} textAnchor="middle" fontSize={s} fontWeight="700" fill={c}>{children}</text>;
const Limb = ({ d, c = '#f3c9a0' }: { d: string; c?: string }) => <><L d={d} c={INK} w={9.5} /><L d={d} c={c} w={5.5} /></>;
const Hand = ({ x, y }: { x: number; y: number }) => <circle cx={x} cy={y} r="7.5" fill="#fff" stroke={INK} strokeWidth="3" />;
/** Besiegte Karte mit Kreuzen statt Augen. */
const Beaten = ({ x, y, r, d, c, t }: { x: number; y: number; r: number; d: string; c: string; t: string }) => (
  <g transform={`translate(${x} ${y}) rotate(${r}) scale(0.62)`}>
    <rect x="-36" y="-52" width="72" height="104" rx="8" fill="#eadbc6" stroke={INK} strokeWidth="5" />
    <Txt x={-20} y={-27} s={27} c={c}>{t}</Txt>
    <At x={0} y={10} s={0.76}><F d={d} c={c} /></At>
    <path d="M-17 -5L-7 5M-7 -5L-17 5M7 -5L17 5M17 -5L7 5M-9 20Q0 11 9 20" fill="none" stroke={PAPER} strokeWidth="4.5" strokeLinecap="round" />
  </g>
);
/** Schwert, der Griff liegt in (x|y), `r` Grad gegen oben gedreht. */
const Sword = ({ x, y, r, len }: { x: number; y: number; r: number; len: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${r})`}>
    <path d={`M-6.5 -14V${10 - len}L0 ${-len} 6.5 ${10 - len}V-14Z`} fill="#eef3f7" stroke={INK} strokeWidth="3" strokeLinejoin="round" /><path d={`M0 -14V${-len}L6.5 ${10 - len}V-14Z`} fill="#a9b7c4" />
    <rect x="-4" y="-12" width="8" height="26" rx="3" fill="#8a4f1a" stroke={INK} strokeWidth="3" /><rect x="-18" y="-17" width="36" height="8.5" rx="4" fill={GOLD} stroke={INK} strokeWidth="3" /><O x={0} y={16} r={6} c={INK} /><O x={0} y={16} r={3.5} c={GOLD} />
  </g>
);
const Schuh = ({ x, y, r = 0, left, c = '#8a4f1a' }: { x: number; y: number; r?: number; left?: boolean; c?: string }) => <path transform={`translate(${x} ${y}) rotate(${r}) scale(${left ? -1 : 1} 1)`} d="M-7 -6H4C6 0 17 -1 17 7H-7Z" fill={c} stroke={PAPER} strokeWidth="1.5" strokeLinejoin="round" />;
/** Gesichter der Figuren; `c` ist die Farbe des offenen Mundes. */
const LOOK = {
  froh: (c: string) => <><L d="M-17 4Q-10 -4 -4 4M17 4Q10 -4 4 4" c={PAPER} w={3.5} /><path d="M-11 12Q0 15 11 12Q8 24 0 24Q-8 24 -11 12Z" fill={c} stroke={PAPER} strokeWidth="2.5" strokeLinejoin="round" /></>,
  schreck: (c: string) => <><O x={-10} y={0} r={7} c="#fff" /><O x={10} y={0} r={7} c="#fff" /><O x={-10} y={0} r={2.6} c={INK} /><O x={10} y={0} r={2.6} c={INK} /><ellipse cx="0" cy="17" rx="6" ry="7.5" fill={c} stroke={PAPER} strokeWidth="2.5" /></>,
  streng: () => <><O x={-10} y={1} r={6} c="#fff" /><O x={10} y={1} r={6} c="#fff" /><O x={-8} y={2} r={2.8} c={INK} /><O x={12} y={2} r={2.8} c={INK} /><L d="M-19 -9L-4 -4M19 -9L4 -4" c={PAPER} w={3.5} /><L d="M-8 17Q0 12 8 17" c={PAPER} w={4} /></>,
  trist: () => <><O x={-10} y={0} r={6} c="#fff" /><O x={10} y={0} r={6} c="#fff" /><O x={-8} y={2} r={2.8} c={INK} /><O x={12} y={2} r={2.8} c={INK} /><L d="M-19 -6L-7 -10M19 -6L7 -10" c={PAPER} w={3} /><L d="M-7 20Q0 13 7 20" c={PAPER} w={4} /></>,
  frech: (c: string) => <><O x={-10} y={1} r={6} c="#fff" /><O x={10} y={1} r={6} c="#fff" /><O x={-7} y={2} r={2.8} c={INK} /><O x={13} y={2} r={2.8} c={INK} /><L d="M-19 -9L-4 -4M19 -9L4 -4" c={PAPER} w={3.5} /><path d="M-11 12Q2 17 14 9Q11 22 1 22Q-8 21 -11 12Z" fill={c} stroke={PAPER} strokeWidth="2.5" strokeLinejoin="round" /></>,
  cool: () => <><path d="M-21 -5H21V1H17Q15 11 7 10Q2 9 1 1H-1Q-2 9 -7 10Q-15 11 -17 1H-21Z" fill={PAPER} /><L d="M-7 18Q2 21 9 15" c={PAPER} w={4} /></>,
} as const;
/** Karte als Figur: Pik Dame mit Krone, Herz 10 oder eine andere (`als`). */
const Figur = ({ x, y, r = 0, s, dame, als, look }: { x: number; y: number; r?: number; s: number; dame?: boolean; als?: readonly [t: string, d: string, c: string]; look: keyof typeof LOOK }) => {
  const [t, d, c] = als ?? (dame ? ['D', SPADE, INK] : ['10', HEART, '#d0312d']);
  return (
    <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
      <rect x="-36" y="-50" width="72" height="100" rx="8" fill={PAPER} stroke={INK} strokeWidth="4" />
      <Txt x={-21} y={-27} s={23} c={c}>{t}</Txt>
      <At x={0} y={6} s={0.82}><F d={d} c={c} /></At>
      {LOOK[look](c === INK ? '#ff5a5f' : INK)}
      {dame && <Krone />}
    </g>
  );
};
const Krone = () => <path d="M-27 -48L-32 -76 -14 -62 0 -82 14 -62 32 -76 27 -48Z" fill={GOLD} stroke={INK} strokeWidth="4" strokeLinejoin="round" />;
/** Kreuz Dame als Braut mit Schleier und Blumen im Haar. */
const Braut = ({ x, y, r = 0, s, look }: { x: number; y: number; r?: number; s: number; look: keyof typeof LOOK }) => (
  <>
    <path transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`} d="M0 -66C-34 -66 -48 -40 -50 0C-51 30 -60 52 -66 66C-40 74 -28 60 -20 50H20C28 60 40 74 66 66C60 52 51 30 50 0C48 -40 34 -66 0 -66Z" fill="#dfe9f2" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
    <Figur x={x} y={y} r={r} s={s} als={['D', CLUB, INK]} look={look} />
    <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>{[-24, -8, 8, 24].map((k) => <g key={k}><O x={k} y={-55} r={8.5} c="#ff9fb5" line={INK} w={3} /><O x={k} y={-55} r={3} c="#ffd21f" /></g>)}</g>
  </>
);
/** Rose mit Stiel, Blüte in (0|0), Stiel nach unten. */
const Rose = ({ x, y, r = 0, s = 1, len }: { x: number; y: number; r?: number; s?: number; len: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
    <L d={`M0 6V${len}`} c={INK} w={8} /><L d={`M0 6V${len}`} c="#3f9a55" w={4.5} /><path d={`M1 ${len * 0.45}Q14 ${len * 0.45 - 14} 21 ${len * 0.45 - 6}Q14 ${len * 0.45 + 6} 1 ${len * 0.45}Z`} fill="#3f9a55" stroke={INK} strokeWidth="2.5" />
    <path d="M-15 -5Q-17 -20 -5 -17Q0 -26 7 -17Q18 -19 15 -5Q14 11 0 12Q-14 11 -15 -5Z" fill="#d0312d" stroke={INK} strokeWidth="3" strokeLinejoin="round" /><path d="M-7 -4Q0 -13 7 -5Q4 4 -3 1M-14 -4Q-7 8 5 7" fill="none" stroke="#7d1512" strokeWidth="2.5" strokeLinecap="round" />
  </g>
);
/** Arme Karte: geflickt, mit leerem Blick. */
const Arm = ({ x, y, r = 0, s, look }: { x: number; y: number; r?: number; s: number; look: 'froh' | 'trist' }) => (
  <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
    <path d="M-28 -50H18L24 -40 36 -44V42Q36 50 28 50H4L-4 42 -12 50H-28Q-36 50 -36 42V-42Q-36 -50 -28 -50Z" fill="#eadbc6" stroke={INK} strokeWidth="4.5" strokeLinejoin="round" />
    <Txt x={-21} y={-26} s={25} c="#d0312d">9</Txt>
    <path d="M0 -36L30 6 0 48 -30 6Z" fill="#d0312d" />
    <O x={-9} y={-2} r={6} c="#fff" /><O x={9} y={-2} r={6} c="#fff" />
    {look === 'froh' ? <><O x={-7} y={-4} r={2.8} c={INK} /><O x={11} y={-4} r={2.8} c={INK} /><path d="M-9 11Q0 14 9 11Q6 22 0 22Q-6 22 -9 11Z" fill={INK} stroke="#fff" strokeWidth="2" /></>
      : <><O x={-8} y={0} r={2.8} c={INK} /><O x={10} y={0} r={2.8} c={INK} /><L d="M-18 -9L-6 -13M18 -9L6 -13" c={INK} w={3} /><L d="M-7 20Q0 13 7 20" c="#fff" w={4} /></>}
    <rect x="13" y="25" width="19" height="17" rx="2" transform="rotate(8 22 33)" fill="#7fa36a" stroke={INK} strokeWidth="2.5" strokeDasharray="4 3" />
  </g>
);
const Schild = ({ x, y }: { x: number; y: number }) => <><L d={`M${x} ${y + 10}V178`} c={INK} w={9} /><L d={`M${x} ${y + 10}V178`} c="#9aa6b2" w={5} /><rect x={x - 34} y={y - 15} width="68" height="31" rx="5" fill="#ffd21f" stroke={INK} strokeWidth="4" /><Txt x={x} y={y + 7} s={20}>BONN</Txt></>;
/** Angewinkelter, muskulöser Arm von links mit Ärmel; für rechts gespiegelt. */
const Muskelarm = ({ skin, dark, sleeve, shade, d, c }: { skin: string; dark: string; sleeve: string; shade: string; d: string; c: string }) => (
  <>
    <path d="M40 88C60 80 78 92 82 110C88 100 88 82 90 58L114 60C118 96 118 128 106 150C96 170 72 176 54 164C40 156 30 150 24 142Z" fill={skin} stroke={INK} strokeWidth="4" strokeLinejoin="round" />
    <path d="M106 66C109 98 108 126 98 144C88 160 70 164 52 156C68 168 92 164 102 148C112 128 113 98 110 64Z" fill={dark} />
    <L d="M82 110C82 120 76 128 66 130M56 98C64 98 70 102 73 108" c={dark} w={4} />
    <path d="M-8 62C14 50 40 58 54 78L42 156C24 164 6 164 -8 158Z" fill={sleeve} stroke={INK} strokeWidth="4" strokeLinejoin="round" /><path d="M46 82L36 152C26 158 10 160 -4 156C16 150 32 122 46 82Z" fill={shade} />
    <At x={20} y={104} s={0.4}><F d={d} c={c} /></At>
  </>
);
const Coin = ({ x, y, r }: { x: number; y: number; r: number }) => (<><O x={x} y={y} r={r} c={DARK_GOLD} /><O x={x - r * 0.06} y={y - r * 0.08} r={r * 0.88} c={GOLD} /><O x={x - r * 0.06} y={y - r * 0.08} r={r * 0.62} line={DARK_GOLD} w={r * 0.12} /><Star x={x - r * 0.06} y={y - r * 0.06} r={r * 0.45} c="#ffe9a0" /></>);
/** Karlchen, der gefangene Kreuz Bube. */
const Karl = () => (
  <>
    <F d="M138 62C150 28 172 14 186 16C186 40 170 62 144 74Z" c="#e4573d" />
    <Both>
      <F d="M58 82C44 104 44 140 56 160L76 150V84Z" c="#c98127" /><F d="M64 82H100V170C80 168 66 148 64 124Z" c="#f3c9a0" />
      <F d="M36 78C40 48 70 34 100 34V84C76 80 54 80 36 78Z" c="#2f5fa8" /><F d="M30 76C52 82 78 84 100 84V94C74 94 44 92 30 76Z" c={GOLD} />
      <L d="M74 108L90 102" c="#6b3d16" w={4} /><O x={82} y={116} r={4.5} c={INK} /><F d="M60 160L100 172V190C80 190 62 180 60 160Z" c="#a5321f" />
    </Both>
    <L d="M100 112L95 130H102" c="#c98f63" w={3.5} /><L d="M84 152C94 142 106 142 116 152" c="#8a4f1a" w={5} /><At x={100} y={60} s={0.38}><F d={CLUB} c={PAPER} /></At>
  </>
);
const Bubble = ({ x, y, w, h, c, tail }: { x: number; y: number; w: number; h: number; c: string; tail: string }) => (<><rect x={x} y={y} width={w} height={h} rx={20} fill={c} stroke={INK} strokeWidth="4" /><path d={tail} fill={c} stroke={INK} strokeWidth="4" strokeLinejoin="round" /><rect x={x + 3} y={y + 3} width={w - 6} height={h - 6} rx={17} fill={c} /></>);
const SAY = ['Kontra', 'Keine 90', 'Keine 60', 'Keine 30', 'Schwarz'];
const PUNKTE = [4, 6, 7, 8, 9];

/** Abrissbirne an der Kette, die bei (tx|ty) hängt. */
const Ball = ({ x, y, r, tx, ty }: { x: number; y: number; r: number; tx: number; ty: number }) => (<><L d={`M${tx} ${ty}L${x} ${y}`} c={INK} w={9} /><path d={`M${tx} ${ty}L${x} ${y}`} stroke="#c9d2db" strokeWidth="5" strokeDasharray="9 5" /><O x={x} y={y} r={r + 2.5} c={INK} /><O x={x} y={y} r={r} c="#4a5563" /><path d={`M${x} ${y - r}A${r} ${r} 0 0 1 ${x} ${y + r}A${r * 1.5} ${r * 1.5} 0 0 0 ${x} ${y - r}Z`} fill="#2b3440" /><O x={x - r * 0.38} y={y - r * 0.38} r={r * 0.2} c="#c9d2db" /></>);
const Boom = ({ x, y, r, n = 10 }: { x: number; y: number; r: number; n?: number }) => (<>{([[r, '#f0641e'], [r * 0.7, '#ffd84a'], [r * 0.38, '#fff']] as const).map(([q, c]) => <polygon key={c} fill={c} points={range(n * 2).map((i) => { const a = (i * Math.PI) / n; const k = i % 2 ? q * 0.55 : q; return `${(x + k * Math.sin(a)).toFixed(1)},${(y - k * Math.cos(a)).toFixed(1)}`; }).join(' ')} />)}</>);
/** Splitter. */
const Rock = ({ x, y, s, r = 0, c = '#c8643c' }: { x: number; y: number; s: number; r?: number; c?: string }) => <path transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`} d="M-10 -6L4 -10 12 0 4 10 -8 8Z" fill={c} stroke={INK} strokeWidth="2" />;

const ABSAGEN = ['Keine 90', 'Keine 60', 'Keine 30', 'Schwarz!', 'Schwarz-Solo'];

const Mug = () => (
  <>
    <path d="M140 84H158C176 84 178 100 178 116C178 138 164 150 140 150" fill="none" stroke="#c7d3dc" strokeWidth="13" />
    <F d="M44 62H144V166C144 178 136 184 126 184H62C52 184 44 178 44 166Z" c="#f0a92a" />
    <F d="M104 62H144V166C144 178 136 184 126 184H104Z" c="#cc7d12" />
    <F d="M60 86H72V166H60ZM88 86H100V166H88ZM116 86H128V166H116Z" c="#ffd982" />
    <F d="M36 66C24 44 44 30 58 36C64 16 94 14 104 28C120 14 146 24 144 42C164 46 160 72 144 72C142 84 126 84 122 74C114 84 100 82 96 74C92 98 74 98 74 76C60 84 44 80 36 66Z" c="#fffdf8" />
    <F d="M104 28C120 14 146 24 144 42C164 46 160 72 144 72C142 84 126 84 122 74C118 79 112 80 106 79C116 64 114 44 104 28Z" c="#e4dccf" />
  </>
);

const Owl = () => (
  <Both>
    <F d="M48 18L58 70 92 46Z" c="#5c3b22" />
    <F d="M100 40C66 40 46 64 46 104C46 148 66 178 100 182Z" c="#7d5230" />
    <F d="M46 104C46 148 66 178 92 181C74 160 66 130 70 100Z" c="#53341d" />
    <F d="M100 104C84 108 76 122 78 142C80 160 90 172 100 176Z" c="#d9b17c" />
    <L d="M86 128L92 134 98 128M84 146L91 152 98 146" c="#7d5230" w={4} />
    <O x={76} y={82} r={24} c="#f1dcb4" />
    <O x={77} y={82} r={16} c="#ffb52e" />
    <O x={78} y={82} r={9} c={INK} />
    <O x={74} y={78} r={3.2} c="#fff" />
    <F d="M100 86L90 94 100 114Z" c="#e8861e" />
    <L d="M80 180V186M90 182V188" c="#e8861e" w={6} />
  </Both>
);

const Peeker = () => (
  <>
    <Both>
      <F d="M100 24C66 24 52 46 52 78V120H100Z" c="#f3c9a0" />
      <F d="M50 74C46 34 70 14 100 14V44C78 42 62 52 50 74Z" c="#7a3f1d" />
      <O x={80} y={74} r={13} c="#fff" />
      <O x={83} y={77} r={6.5} c={INK} />
      <L d="M66 56C72 50 82 50 90 54" c="#5a2c12" w={5} />
    </Both>
    <F d="M94 82H106L104 98H96Z" c="#d9a477" />
  </>
);

const Moth = () => (
  <>
    <Both>
      <F d="M98 44C80 14 50 14 48 30C48 46 76 54 98 52Z" c="#e7dcc4" />
      <F d="M98 52C80 52 62 60 66 70C74 78 92 66 98 58Z" c="#c9b890" />
      <O x={66} y={33} r={5} c="#8a7448" />
    </Both>
    <L d="M100 38V62" c="#5a4726" w={7} />
    <L d="M99 36L90 20M101 36L110 20" c="#5a4726" w={3} />
  </>
);

/** Berge für „Von ganz unten“, vom Hügel bis zum Achttausender. */
const Flag = ({ x, y, h = 36 }: { x: number; y: number; h?: number }) => (
  <>
    <L d={`M${x} ${y}V${y - h}`} c="#e6ecf1" w={4.5} />
    <F d={`M${x + 2} ${y - h}L${x + 34} ${y - h + 9} ${x + 2} ${y - h + 20}Z`} c="#e23b2e" />
  </>
);
const Trail = ({ d }: { d: string }) => <path d={d} fill="none" stroke="#ffd84a" strokeWidth="5.5" strokeLinecap="round" strokeDasharray="3 10" />;
const Gust = ({ d, w = 5 }: { d: string; w?: number }) => (
  <g fill="none" strokeLinecap="round">
    <path d={d} stroke="#1f5688" strokeWidth={w + 4} opacity="0.55" />
    <path d={d} stroke="#eaf8ff" strokeWidth={w} />
  </g>
);
const Mist = ({ x, y, s }: { x: number; y: number; s: number }) => <path transform={`translate(${x} ${y}) scale(${s})`} d="M-46 14C-60 14 -60 -8 -44 -8C-42 -26 -18 -30 -10 -18C0 -36 30 -32 30 -12C50 -16 56 14 38 14Z" fill="#fff" opacity="0.9" />;
const PEAKS: readonly (() => ReactNode)[] = [
  // Grüner Hügel
  () => (
    <>
      <Flag x={106} y={92} />
      <F d="M10 172C40 140 66 90 106 90C146 90 166 140 190 172Z" c="#5cb85a" />
      <F d="M106 90C146 90 166 140 190 172H112C130 146 124 112 106 90Z" c="#3f8a40" />
      {([[40, 158, 1], [158, 160, 0.9], [140, 142, 0.7]] as const).map(([x, y, k]) => <g key={x} transform={`translate(${x} ${y}) scale(${k})`}><F d="M-3 0H3V12H-3Z" c="#6b3d16" /><F d="M0 -30L14 2H-14Z" c="#2f7139" /></g>)}
      <Trail d="M62 168C90 164 104 154 90 142C80 132 100 122 104 100" />
    </>
  ),
  // Hochgebirge
  () => (
    <>
      <F d="M160 82L200 172H110Z" c="#5b6b7c" /><F d="M160 82L176 118 164 112 154 120 144 116Z" c="#dfeaf3" />
      <Flag x={104} y={40} h={34} />
      <F d="M104 36L186 172H4L46 98 62 112Z" c="#7d8a98" />
      <F d="M104 36L186 172H112L122 128 100 100Z" c="#566270" />
      <F d="M104 36L134 86 120 80 112 96 100 82 88 92 80 78Z" c="#f7fbff" />
      <F d="M104 36L134 86 120 80 112 96 106 76Z" c="#cddae6" />
      <Trail d="M30 166C68 168 86 154 66 142C56 134 82 126 94 124C114 120 94 108 104 100" />
      <F d="M4 172H198L184 184H20Z" c="#4c9340" />
    </>
  ),
  // Über den Wolken
  () => (
    <>
      <F d="M160 58L206 172H108Z" c="#4d5f78" /><F d="M160 58L180 106 166 98 156 110 142 102Z" c="#dfeaf3" />
      <F d="M38 74L84 172H-6Z" c="#64768e" /><F d="M38 74L56 112 42 106 34 116 22 108Z" c="#f7fbff" />
      <Flag x={102} y={14} h={30} />
      <F d="M102 10L120 48 132 60 178 172H26L70 66 84 52Z" c="#7e90a8" />
      <F d="M102 10L120 48 132 60 178 172H112L120 118 98 80Z" c="#51637b" />
      <F d="M102 10L120 48 132 60 142 86 126 76 116 98 102 78 88 96 76 78 64 82 70 66 84 52Z" c="#f7fbff" />
      <F d="M102 10L120 48 132 60 142 86 126 76 116 98 108 60Z" c="#c6d5e4" />
      <Trail d="M58 146C92 150 96 134 84 126C78 116 102 116 104 102" />
      <Mist x={44} y={160} s={0.95} /><Mist x={150} y={158} s={1} /><Mist x={98} y={172} s={0.9} />
    </>
  ),
  // Eisriese im Sturm
  () => (
    <>
      <F d="M164 40L214 178H104Z" c="#3f6f9c" /><F d="M164 40L186 100 170 90 160 106 146 94Z" c="#d5ecfa" />
      <F d="M34 56L88 178H-16Z" c="#5487b4" /><F d="M34 56L54 104 38 96 28 110 14 98Z" c="#f2fbff" />
      <Flag x={100} y={-26} h={26} />
      <F d="M100 -30L116 14 126 24 142 74 154 88 188 178H12L50 84 62 70 80 18 90 6Z" c="#7fb6de" />
      <F d="M100 -30L116 14 126 24 142 74 154 88 188 178H110L122 112 98 64Z" c="#3f7fb3" />
      <F d="M100 -30L116 14 126 24 142 74 154 88 162 110 140 96 126 124 110 92 94 122 80 92 62 108 46 94 50 84 62 70 80 18 90 6Z" c="#f7fdff" />
      <F d="M100 -30L116 14 126 24 142 74 154 88 162 110 140 96 126 124 110 92 112 40Z" c="#bfe0f4" />
      <F d="M70 122L76 146 82 124ZM90 130L95 152 101 130ZM132 128L137 150 143 126Z" c="#d9f1ff" />
      <Mist x={36} y={168} s={0.95} /><Mist x={160} y={168} s={0.95} /><Mist x={98} y={178} s={1} />
      <Gust d="M-22 58C20 44 58 72 96 56C122 44 118 24 104 28C94 32 100 44 110 42" />
      <Gust d="M-10 82C50 74 96 98 156 78C184 68 182 46 166 48C156 50 158 62 168 62" w={6} />
      <Gust d="M60 108C110 116 150 104 214 112" w={4} />
    </>
  ),
];
/** Schneesturm hinter der ganzen Karte. */
const GALE = [[24, 20, 6], [180, 26, 8], [14, 80, 5], [188, 104, 6], [20, 150, 7], [182, 176, 6], [9, 204, 6], [191, 206, 6], [26, 300, 8], [176, 304, 7], [150, 14, 4]] as const;
const Storm = () => (
  <>
    <g fill="none" stroke="#fff" strokeLinecap="round" opacity="0.3">
      <path strokeWidth="5" d="M-10 40C50 20 110 66 210 34M-10 188C40 170 90 204 210 178M-10 316C60 296 130 330 210 304" />
      <path strokeWidth="2.5" d="M-10 66C60 48 120 90 210 60M-10 128C50 112 130 148 210 122M-10 206C60 190 120 222 210 198" />
    </g>
    <Snow flakes={GALE} c="#eaf8ff" />
  </>
);

/** Schneeflocke mit Radius 10 um den Ursprung. */
const FLAKE = range(6)
  .map((i) => {
    const at = (r: number, off: number) => { const a = ((i * 60 + off) * Math.PI) / 180; return `${(r * Math.sin(a)).toFixed(1)} ${(-r * Math.cos(a)).toFixed(1)}`; };
    return `M0 0L${at(10, 0)}M${at(5.5, 0)}L${at(9, 24)}M${at(5.5, 0)}L${at(9, -24)}`;
  })
  .join('');
export const Snow = ({ flakes, c }: { flakes: readonly (readonly [x: number, y: number, r: number])[]; c: string }) => (
  <>
    {flakes.map(([x, y, r], i) => <path key={i} d={FLAKE} transform={`translate(${x} ${y}) rotate(${i * 17}) scale(${r / 10})`} fill="none" stroke={c} strokeWidth="1.7" strokeLinecap="round" />)}
  </>
);

const TUFT = 'M-9 6Q-8 -6 -4 -10L-1 -4 4 -12 5 -4 10 -7Q9 4 2 8Q-4 10 -9 6Z';
/** Kleines Teil mit dunklem Rand, etwa 20 breit und um den Nullpunkt gezeichnet. */
const Bit = ({ d, c }: { d: string; c: string }) => <path d={d} fill={c} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />;
const HERZ = 'M0 9C-4 3 -11 1 -10 -4C-9 -10 -2 -10 0 -5C2 -10 9 -10 10 -4C11 1 4 3 0 9Z';
const BLITZ = 'M5 -14L-10 3H-2L-6 14 10 -4H2Z';
const Muenze = () => <><circle r="9" fill={GOLD} stroke={INK} strokeWidth="2.5" /><circle r="5" fill="none" stroke={DARK_GOLD} strokeWidth="1.8" /></>;
const Glut = () => <><Bit d="M0 -12C1 -5 8 -3 7 4C6 13 -6 13 -7 4C-7 0 -4 -1 -4 -5C-2 -4 0 -7 0 -12Z" c="#f0641e" /><path d="M0 0C4 4 3 8 0 8C-3 8 -4 4 0 0Z" fill="#ffd84a" /></>;
const Tropfen = () => <><Bit d="M0 -12C5 -4 8 0 8 4A8 8 0 0 1 -8 4C-8 0 -5 -4 0 -12Z" c="#8fd0fa" /><path d="M-4 4A4 4 0 0 0 0 8" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" /></>;
const Note = () => <><path d="M-4 7V-10L8 -13V4" fill="none" stroke={PAPER} strokeWidth="3" strokeLinejoin="round" /><ellipse cx="-7" cy="8" rx="4.6" ry="3.6" fill={PAPER} /><ellipse cx="5" cy="5" rx="4.6" ry="3.6" fill={PAPER} /></>;
const Pfote = () => <g fill={PAPER}><path d="M0 -1C5 -1 8 4 7 8C5 11 2 8 0 8C-2 8 -5 11 -7 8C-8 4 -5 -1 0 -1Z" /><ellipse cx="-8" cy="-2" rx="2.6" ry="3.6" /><ellipse cx="-3" cy="-7" rx="2.6" ry="3.8" /><ellipse cx="3" cy="-7" rx="2.6" ry="3.8" /><ellipse cx="8" cy="-2" rx="2.6" ry="3.6" /></g>;
const Laub = () => <><Bit d="M0 -12L3 -6 9 -8 7 -1 11 3 4 5 0 9 -4 5 -11 3 -7 -1 -9 -8 -3 -6Z" c="#f08a34" /><path d="M0 -5V13" stroke={INK} strokeWidth="2" strokeLinecap="round" /></>;

/**
 * Was statt der Funken um ein Abzeichen fliegt, ab „episch“. `up`: bleibt fast aufrecht. Alle anderen behalten die Funken.
 */
const FLYING: Readonly<Record<string, readonly [shapes: readonly ReactNode[], up?: boolean]>> = {
  gerupft: [[<Bit d={TUFT} c="#e8742a" />]],
  rosenkrieg: [[<><Bit d="M0 10C-10 6 -11 -5 -5 -10C-2 -8 2 -8 5 -10C11 -5 10 6 0 10Z" c="#f0525a" /><path d="M0 7C-1 2 -1 -1 0 -4" fill="none" stroke="#8c1a1c" strokeWidth="2" strokeLinecap="round" /></>]],
  hochzeit: [[<Bit d={HERZ} c="#e8505b" />], true],
  altar: [[<><Bit d={HERZ} c="#e8505b" /><path d="M0 -6L-3 -2 3 1 0 8" fill="none" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" /></>], true],
  treibjagd: [[<Laub />]],
  jaeger: [[<Laub />]],
  gans: [[<><Bit d="M-11 10C-10 -2 -2 -11 11 -11C11 1 3 9 -7 7Z" c="#fff" /><path d="M-11 10L5 -5" stroke={INK} strokeWidth="2" strokeLinecap="round" /></>]],
  lauf: [[<Glut />], true],
  phoenix: [[<Glut />], true],
  blasphemie: [[<Glut />], true],
  'stille-wasser': [[<Tropfen />], true],
  'begossener-pudel': [[<Tropfen />], true],
  solist: [[<Note />], true],
  ouvertuere: [[<Note />], true],
  wildsau: [[<Bit d="M-10 1C-10 -6 -4 -5 -2 -9C2 -13 6 -8 6 -5C12 -4 12 3 7 4C6 10 -1 11 -3 7C-7 8 -10 5 -10 1Z" c="#b57f4c" />]],
  spielverderber: [[<Bit d="M-9 3L-5 -8 5 -9 10 1 3 9 -6 8Z" c="#aab0b8" />]],
  zahltag: [[<Muenze />]],
  spesen: [[<Muenze />]],
  spendenaffaere: [[<><Bit d="M-13 -7H13V7H-13Z" c="#8fc48a" /><circle r="4" fill="#3f7d46" /></>]],
  'hoch-gepokert': [[<><circle r="10" fill="#d0312d" stroke={INK} strokeWidth="2.5" /><circle r="7" fill="none" stroke="#fff" strokeWidth="3.6" strokeDasharray="3.66 3.67" /></>]],
  undercover: [[<path d="M-5 -6C-5 -13 6 -13 6 -6C6 -1 0 -1 0 4M0 10V10.2" fill="none" stroke={PAPER} strokeWidth="4" strokeLinecap="round" />], true],
  dodged: [[<><Bit d="M-11 -5H1C7 -5 11 -2 12 0C11 2 7 5 1 5H-11Z" c={GOLD} /><path d="M1 -5V5" stroke={INK} strokeWidth="2" /></>]],
  koalitionsbruch: [[<><Bit d="M-9 -8H8L5 -4 9 0 5 4 8 8H-9Z" c={PAPER} /><path d="M-5 -3H1M-5 2H1" stroke="#9aa6b2" strokeWidth="2" /></>]],
  misstrauensvotum: [[<><Bit d="M-8 -10H8V10H-8Z" c={PAPER} /><path d="M-4 -4L4 4M4 -4L-4 4" stroke="#d0312d" strokeWidth="3" strokeLinecap="round" /></>]],
  koenigin: [[<><Bit d="M-9 -10H9V10H-9Z" c={PAPER} /><Bit d="M-9 -10H9V-4H-9Z" c="#d0312d" /></>]],
  rache: [[<Bit d="M-8 -4H8A4 4 0 0 1 8 4H-8A4 4 0 0 1 -8 -4Z" c="#ff7eb0" />, <Bit d="M-8 -4H8A4 4 0 0 1 8 4H-8A4 4 0 0 1 -8 -4Z" c="#7fd6ff" />, <Bit d="M-8 -4H8A4 4 0 0 1 8 4H-8A4 4 0 0 1 -8 -4Z" c="#ffd84a" />]],
  kehraus: [[<Bit d="M-9 7C-14 6 -13 -1 -8 -1C-8 -8 1 -10 4 -4C10 -6 14 6 8 7Z" c="#cfc6b8" />], true],
  schneiderlehre: [[<><circle r="9.5" fill="#5fb0ff" stroke={INK} strokeWidth="2.5" />{[[-3, -3], [3, -3], [-3, 3], [3, 3]].map(([x, y]) => <circle key={`${x} ${y}`} cx={x} cy={y} r="1.7" fill={INK} />)}</>]],
  'heisse-pfoten': [[<Pfote />]],
  rudeltier: [[<Pfote />]],
  assistenzhund: [[<Pfote />]],
  'bunter-hund': [['#ff5a4f', '#ffd84a', '#4fc46a', '#4aa3ff', '#c36bff'].map((c) => <Bit d="M-10 1C-10 -6 -4 -5 -2 -9C2 -13 6 -8 6 -5C12 -4 12 3 7 4C6 10 -1 11 -3 7C-7 8 -10 5 -10 1Z" c={c} />)],
  stubenrein: [[<><circle r="9" fill="#d5f0ff" fillOpacity="0.45" stroke="#eaf8ff" strokeWidth="2" /><path d="M-5 -1A5 5 0 0 1 -1 -5" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" /></>], true],
  superhuman: [[<Bit d={BLITZ} c="#ffd84a" />], true],
  gottgleich: [[<Bit d={BLITZ} c="#ffd84a" />], true],
  familienkrach: [[<Bit d={BLITZ} c="#ffd84a" />], true],
  nachteule: [[<Bit d="M4 -11A11 11 0 1 0 10 6A9 9 0 0 1 4 -11Z" c="#ffe9a0" />], true],
  'zu-frueh-gefreut': [[<Bit d="M-10 -7C-7 3 1 6 10 3L11 7C2 14 -12 9 -13 -6Z" c="#ffd84a" />]],
  tagessieger: [[<Bit d="M-7 -5H7V5H-7Z" c="#ff5a4f" />, <circle r="6" fill="#4aa3ff" stroke={INK} strokeWidth="2.5" />, <Bit d="M0 -8L8 6H-8Z" c="#4fc46a" />]],
};
/** Motive, deren Teile auch auf „legendär“ bunt bleiben. */
const COLORFUL: ReadonlySet<string> = new Set(['lauf', 'phoenix', 'bunter-hund']);

/** Die Teile zu einem Abzeichen, oder `null`, wenn es die Funken behält. `gold`: Filter für „legendär“. */
export function flying(id: string, at: readonly (readonly [x: number, y: number, r: number])[], gold?: string): ReactNode {
  const f = FLYING[id];
  if (!f) return null;
  const [shapes, up] = f;
  return (
    <g filter={COLORFUL.has(id) ? undefined : gold}>
      {at.map(([x, y, r], i) => <g key={i} transform={`translate(${x} ${y}) rotate(${up ? ((i % 3) - 1) * 14 : i * 67 - 30}) scale(${0.65 + r / 20})`}>{shapes[i % shapes.length]}</g>)}
    </g>
  );
}

/** Motive, die auch auf „legendär“ ihre Farben behalten: Feuer und Eis. */
export const NATURAL: ReadonlySet<string> = new Set(['lauf', 'eiskalt', 'phoenix', 'von-unten', 'wildsau-gehabt']);
/** Motive, die über den Rahmen hinausragen oder selbst eine Krone tragen: Sie bekommen auf „legendär“ keine. */
export const TALL: ReadonlySet<string> = new Set(['phoenix', 'von-unten', 'bonn', 'palastrevolution', 'karma']);
/** Motive mit eigenen Schwingen: Der Rahmen bekommt dann keine. */
export const WINGED: ReadonlySet<string> = new Set(['phoenix']);

const TONGUE = 'M-14 0C-20 -26 -4 -34 -8 -62C2 -52 4 -42 4 -34C10 -40 10 -46 9 -52C20 -34 18 -14 14 0Z';
/** Flammen in einem Feld von 200 × 330 (ganze Karte): je Lage Farbe, Größe und Abstand der Zungen. */
const Blaze = () => (
  <>
    <F d="M0 330V0H200V330Z" c="#3a0d04" />
    {([['#8f1f08', 3.9, 0, 5], ['#c93a10', 3, 14, 6], ['#f0701c', 2.1, 4, 7], ['#ffae35', 1.3, 12, 9], ['#ffe27a', 0.7, 6, 11]] as const).map(([c, size, off, n]) => (
      <g key={c} fill={c}>
        {range(n).map((i) => {
          const x = off + (i * 200) / (n - 1);
          // An den Rändern schlagen die Flammen höher als in der Mitte, wo der Text steht.
          const high = 0.75 + 0.75 * Math.abs(x / 100 - 1);
          return <path key={i} d={TONGUE} transform={`translate(${x} 334) scale(${(i % 2 ? -1 : 1) * size} ${size * high})`} />;
        })}
      </g>
    ))}
    {/* Rauch hinter dem Text, damit er lesbar bleibt */}
    <radialGradient id="ek-smoke">
      <stop offset="0.45" stopColor="#1c0502" stopOpacity="0.86" />
      <stop offset="1" stopColor="#1c0502" stopOpacity="0" />
    </radialGradient>
    <ellipse cx="100" cy="266" rx="112" ry="74" fill="url(#ek-smoke)" />
  </>
);
const FLAKES = [[20, 24, 9], [172, 40, 11], [184, 128, 7], [14, 112, 8], [24, 196, 10], [178, 214, 9], [60, 286, 8], [172, 308, 10], [100, 12, 6], [14, 290, 6], [188, 282, 6]] as const;

/** Was auf „legendär“ die ganze Karte füllt, hinter Abzeichen und Text. */
export const BACKDROPS: Readonly<Record<string, ReactNode>> = {
  lauf: <Blaze />,
  eiskalt: <Snow flakes={FLAKES} c="#eaf8ff" />,
  'von-unten': <Storm />,
};

/** Gleißendes Licht hinter einem Motiv. */
const Light = () => (
  <>
    {range(16).map((i) => <path key={i} d={i % 2 ? 'M92 100L100 6 108 100Z' : 'M90 100L100 -26 110 100Z'} transform={`rotate(${i * 22.5} 100 100)`} fill="#fffbe0" opacity={i % 2 ? 0.4 : 0.65} />)}
    {([[62, 0.3], [48, 0.45], [34, 0.8]] as const).map(([r, o]) => <O key={r} x={100} y={100} r={r} c="#fffdf0" o={o} />)}
  </>
);

export const MOTIFS: Readonly<Record<string, Motif>> = {
  treibjagd: () => <Fox />,

  // Zwei Füchse im Fadenkreuz.
  jaeger: () => (
    <>
      <At x={62} y={106} s={0.44}><Fox /></At>
      <At x={138} y={106} s={0.44}><Fox /></At>
      <O x={100} y={104} r={74} line={INK} w={11} />
      <O x={100} y={104} r={74} line="#e8ecf0" w={6} />
      <L d="M100 16V58M100 150V192M12 104H40M160 104H188" c={INK} w={11} />
      <L d="M100 16V58M100 150V192M12 104H40M160 104H188" c="#e8ecf0" w={6} />
      <O x={100} y={104} r={6} c="#e23b2e" />
    </>
  ),

  // Mit jeder Stufe ein Fuchs mehr, von zwei bis sechs.
  fuchssammler: (level) => {
    const rows = [[2], [1, 2], [2, 2], [2, 3], [1, 2, 3]][level]!;
    const step = rows.length > 2 ? 48 : 60;
    return rows.flatMap((n, r) =>
      range(n).map((i) => (
        <At key={`${r}:${i}`} x={100 + (i - (n - 1) / 2) * (rows.length === 1 ? 80 : n > 2 ? 56 : 66)} y={102 + (r - (rows.length - 1) / 2) * step} s={rows.length === 1 ? 0.42 : n > 2 ? 0.34 : 0.38}>
          <Fox />
        </At>
      )),
    );
  },

  // Der Kreuz Bube mit Federhut, je Stufe eine Feder mehr.
  karlchen: (level) => (
    <>
      {range(level + 1).reverse().map((i) => (
        <g key={i} transform={`rotate(${-17 * i} 138 74)`}>
          <F d="M138 62C150 28 172 14 186 16C186 40 170 62 144 74Z" c={['#e4573d', '#ffc24a', '#5cb85a', '#3f86dc', '#c583ff'][i]!} />
          <L d="M142 70C152 46 166 30 180 22" c="#20140f" w={2} />
        </g>
      ))}
      <Both>
        <F d="M58 82C44 104 44 140 56 160L76 150V84Z" c="#c98127" />
        <F d="M64 82H100V170C80 168 66 148 64 124Z" c="#f3c9a0" />
        <F d="M36 78C40 48 70 34 100 34V84C76 80 54 80 36 78Z" c="#2f5fa8" />
        <F d="M30 76C52 82 78 84 100 84V94C74 94 44 92 30 76Z" c={GOLD} />
        <L d="M74 106H88" c="#6b3d16" w={4} />
        <O x={82} y={115} r={4.5} c={INK} />
        <F d="M100 140C90 134 78 138 70 146C82 148 92 150 100 146Z" c="#8a4f1a" />
        <F d="M60 160L100 172V190C80 190 62 180 60 160Z" c="#a5321f" />
      </Both>
      <L d="M100 112L95 130H102" c="#c98f63" w={3.5} />
      <At x={100} y={60} s={0.38}><F d={CLUB} c={PAPER} /></At>
    </>
  ),

  // Heiß gelaufen: Die Flamme wächst mit jeder Stufe über das Sechseck hinaus.
  lauf: (level) => <At x={100} y={186 - 86 * FLAME[level]!} s={FLAME[level]}><Flame /></At>,

  // Ein Mikrofon im Scheinwerferlicht, je Stufe ein Scheinwerfer mehr.
  solist: (level) => (
    <>
      {range(level + 1).map((i) => <g key={i} transform={`rotate(${(i - level / 2) * 25} 100 178)`}><F d="M94 178L74 14Q100 2 126 14L106 178Z" c="#fff3b8" o={0.32} /></g>)}
      <F d="M92 150H108V176H92zM66 176H134L142 188H58Z" c="#59616b" />
      <L d="M58 92V104C58 130 76 146 100 146C124 146 142 130 142 104V92" c="#8d97a3" w={8} />
      <F d="M72 54C72 36 84 24 100 24V130C84 130 72 118 72 102Z" c="#dfe5ec" />
      <F d="M128 54C128 36 116 24 100 24V130C116 130 128 118 128 102Z" c="#a9b3bf" />
      <L d="M74 48H126M72 62H128M72 76H128M100 26V84M86 30V84M114 30V84" c="#6d7783" w={3} />
      <F d="M70 86H130V98H70Z" c="#c0392b" />
    </>
  ),

  // Eiskristall.
  eiskalt: () => (
    <>
      <polygon points="100,46 147,73 147,127 100,154 53,127 53,73" fill="#7cc6f2" opacity="0.45" />
      {range(6).map((i) => (
        <g key={i} transform={`rotate(${i * 60} 100 100)`}>
          <F d="M100 100L91 40 100 12Z" c="#f2fbff" />
          <F d="M100 100L109 40 100 12Z" c="#a9dbf7" />
          <F d="M96 62L72 38 76 34 100 52ZM97 82L76 64 80 60 100 73Z" c="#f2fbff" />
          <F d="M104 62L128 38 124 34 100 52ZM103 82L124 64 120 60 100 73Z" c="#8ccdf0" />
        </g>
      ))}
      <polygon points="100,82 116,91 116,109 100,118 84,109 84,91" fill="#e4f6ff" />
      <polygon points="100,82 116,91 116,109 100,118" fill="#9fd6f5" />
    </>
  ),

  // Filmklappe mit der Absage der jeweiligen Stufe
  'grosse-klappe': (level) => (
    <>
      <F d="M20 88H180V172C180 178 176 182 170 182H30C24 182 20 178 20 172Z" c="#2b3038" /><F d="M100 88H180V172C180 178 176 182 170 182H100Z" c="#1d2127" />
      <F d="M20 66H180V90H20Z" c="#fff6ea" /><F d="M34 66H58L46 90H22ZM82 66H106L94 90H70ZM130 66H154L142 90H118ZM178 66H180V90H166Z" c="#2b3038" />
      <g transform="rotate(-20 24 62)"><F d="M20 38H180V62H20Z" c="#fff6ea" /><F d="M22 38H46L58 62H34ZM70 38H94L106 62H82ZM118 38H142L154 62H130ZM166 38H180V54Z" c="#2b3038" /></g>
      <O x={26} y={64} r={7} c={GOLD} />
      <L d="M34 116H166M34 146H166M84 146V176" c="#8d97a3" w={3.5} />
      <text x="100" y="140" textAnchor="middle" fontSize={level === 4 ? 20 : 24} fontWeight="700" fill="#ffe27a">{ABSAGEN[level]}</text>
    </>
  ),

  // Zwei Köpfe, die in verschiedene Richtungen schauen.
  doppelkopf: () => (
    <Both>
      <F d="M100 40C76 26 46 40 42 70C41 80 34 90 24 102C26 108 32 108 36 108C34 114 32 118 36 122C34 126 36 130 38 132C36 146 48 150 64 146C68 158 64 170 54 180H100Z" c="#f3c9a0" />
      <F d="M100 40C76 26 46 40 42 70C62 66 72 74 74 92C76 108 84 116 100 118Z" c="#7a3f1d" />
      <F d="M54 180C64 170 68 158 64 146L100 132V184H52Z" c="#c0392b" />
      <F d="M44 84L58 82 57 92Z" c={INK} />
      <F d="M36 118H52L38 124Z" c="#a5321f" />
      <F d="M40 60L38 34 58 46 74 22 86 42 100 24V52C78 44 58 48 40 60Z" c={GOLD} />
    </Both>
  ),

  // Dieselben Bilder wie am Tisch, siehe `pigSrc`.
  schwein: () => <Pig level="schwein" />,
  superschwein: () => <Pig level="superschwein" />,
  hyperschwein: () => <Pig level="hyperschwein" />,
  'wildsau-gehabt': () => <Pig level="wildsau" />,

  // Der Fuchs mit der Gans im Maul.
  gans: () => (
    <>
      <At x={88} y={78} s={0.8}><Fox /></At>
      <F d="M30 128C22 150 40 178 78 182C120 186 158 172 180 134C160 142 148 138 132 130C104 116 56 112 30 128Z" c={PAPER} />
      <F d="M30 128C22 150 40 178 78 182C120 186 158 172 180 134C158 160 120 168 86 164C56 160 36 148 30 128Z" c="#cfd6dd" />
      <F d="M66 134C90 126 124 134 146 146C124 160 88 160 66 134Z" c="#e3e8ed" />
      <L d="M42 138C20 128 16 104 26 84" c={PAPER} w={15} />
      <O x={28} y={76} r={13} c={PAPER} />
      <F d="M18 70L-2 80 20 86Z" c="#f0862a" />
      <L d="M22 70L30 78M30 70L22 78" c={INK} w={3} />
      <L d="M86 180V194H74M108 180V194H96" c="#f0862a" w={5} />
    </>
  ),

  // Keiler mit Hauern.
  wildsau: () => (
    <Both>
      <F d="M100 8L86 26 78 10 70 32 56 22 56 46 40 44 48 62 100 70Z" c="#2d1a10" />
      <F d="M22 34L30 82 66 58Z" c="#4a2b1a" />
      <F d="M30 46L38 74 54 62Z" c="#8c5a3c" />
      <F d="M66 40L100 52V120L72 112 34 90Z" c="#7b4b2c" />
      <F d="M66 40L100 52V84Z" c="#935d39" />
      <F d="M34 90L72 112 66 158 38 130Z" c="#56331e" />
      <F d="M72 112L100 120V186L80 178 66 158Z" c="#6a3f25" />
      <F d="M52 92L78 102 72 112 58 104Z" c={INK} />
      <F d="M62 97L72 101 69 106Z" c="#ff5b3a" />
      <F d="M100 140C84 140 74 148 74 160C74 174 84 184 100 184Z" c="#c98d7a" />
      <F d="M84 156L94 154V170L86 168Z" c="#3b1a14" />
      <F d="M74 164C54 162 40 146 42 116C48 136 58 146 76 148Z" c={PAPER} />
    </Both>
  ),

  // So viele Karten, wie Soloarten gewonnen sind: 3, 6, 9, 12 und 18.
  solosammler: (level) => {
    const [cols, rows] = ([[3, 1], [3, 2], [3, 3], [4, 3], [6, 3]] as const)[level]!;
    const size = [58, 58, 54, 45, 34][level]!;
    return range(cols * rows).map((i) => {
      const [d, c] = ([[CLUB, '#2b3038'], [HEART, '#d0312d'], [SPADE, '#2b3038'], [DIAMOND, '#d0312d']] as const)[(i + Math.floor(i / cols) * (cols % 2 ? 0 : 1)) % 4]!;
      const x = 100 + ((i % cols) - (cols - 1) / 2) * (size + 4);
      const y = 100 + (Math.floor(i / cols) - (rows - 1) / 2) * (size + 4);
      return (
        <g key={i}>
          <rect x={x - size / 2} y={y - size / 2} width={size} height={size} rx={size / 7} fill={i % 2 ? '#e8dccb' : PAPER} stroke={GOLD} strokeWidth="3" />
          <At x={x} y={y} s={size / 130}><F d={d} c={c} /></At>
        </g>
      );
    });
  },

  // Servierglocke
  meisterkoch: () => (
    <>
      <Steam x={44} y={64} s={0.8} /><Steam x={156} y={64} s={0.8} />
      <O x={100} y={42} r={10} c={GOLD} /><F d="M24 140C24 86 58 52 100 52C142 52 176 86 176 140Z" c="#dfe6ec" /><F d="M100 52C142 52 176 86 176 140H100Z" c="#aab6c2" />
      <L d="M44 124C48 98 60 82 76 74" c="#fff" w={8} /><F d="M12 140H188V152H12Z" c={GOLD} /><F d="M34 152H166L150 168H50Z" c={DARK_GOLD} />
      <At x={112} y={104} s={0.5}><F d={CLUB} c="#2b3038" /></At><Star x={150} y={72} r={14} c="#fff" />
    </>
  ),

  // Etwas fällt in stilles Wasser: Mit jeder Stufe schießt es höher.
  'stille-wasser': (level) => {
    const top = level < 3 ? 94 : level === 3 ? 78 : 66;
    return (
      <At x={100} y={96} s={1.14}>
        <Pool />
        <Jet top={top} />
        <Ring x={89} y={top - 32} r={17} />
        <Ring x={112} y={top - 32} r={17} c="#ffe08a" />
        {([[70, 14, 5], [131, 10, 6], [62, -10, 4], [140, -14, 4], [50, 6, 5], [152, 2, 4.5], [58, -30, 4], [146, -34, 5]] as const).slice(0, level < 3 ? 2 : level === 3 ? 4 : 8).map(([x, dy, r]) => <Drop key={x} x={x} y={top + dy} r={r} />)}
      </At>
    );
  },

  // Ringe, der vordere mit Edelstein.
  hochzeit: () => (<><At x={100} y={108} s={1}><Ring x={70} y={112} r={44} /><Ring x={130} y={112} r={44} c="#ffe08a" /><path d="M88.5 72.5A44 44 0 0 1 114 112" fill="none" stroke={DARK_GOLD} strokeWidth="18.5" /><path d="M87.5 71.5A44 44 0 0 1 113 114" fill="none" stroke={GOLD} strokeWidth="11.5" /></At>
    <F d="M50 38H92L104 54 71 84 38 54Z" c="#8fe0fa" /><F d="M50 38L60 54H38ZM92 38L104 54H82ZM60 54H82L71 84Z" c="#d4f6ff" /><F d="M82 54H104L71 84Z" c="#3aa7d8" /></>),

  // Eine offene Hand für die Karten des Armen.
  samariter: () => (<><FaceCard x={70} y={62} r={-20} s={0.72} d={DIAMOND} c="#d0312d" t="9" /><FaceCard x={130} y={62} r={20} s={0.72} d={DIAMOND} c="#d0312d" t="K" /><FaceCard x={100} y={54} r={0} s={0.76} d={HEART} c="#d0312d" t="B" />
    <F d="M12 124C30 112 50 116 68 124H112C128 124 128 142 112 144H84L128 146 168 116C182 108 194 120 184 132L142 174C132 182 120 184 106 184H12Z" c="#f3c9a0" /><F d="M12 160C60 172 110 172 142 146L184 132 142 174C132 182 120 184 106 184H12Z" c="#d9a477" /><F d="M-6 112H20V190H-6Z" c="#2f8a52" /></>),

  // Karlchen hinter Gittern.
  hausverbot: () => (<><At x={100} y={108} s={0.9}><Karl /></At>{[24, 62, 100, 138, 176].map((x) => <g key={x}><L d={`M${x} 22V190`} c={INK} w={14} /><L d={`M${x} 22V190`} c="#8b97a3" w={9} /><L d={`M${x - 2} 22V190`} c="#e6ecf1" w={2.5} /></g>)}<L d="M12 26H188M12 184H188" c={INK} w={18} /><L d="M12 26H188M12 184H188" c="#6d7783" w={12} /></>),

  // Kasse mit den Punkten der Stufe.
  zahltag: (level) => (<><F d="M62 24H138V62H62Z" c="#39424f" /><rect x="50" y="14" width="100" height="42" rx="6" fill="#16222e" stroke="#8b97a3" strokeWidth="5" /><Txt x={100} y={46} s={30} c="#7dffa0">{`+${PUNKTE[level]}`}</Txt><F d="M42 64H158L178 134H22Z" c="#c0392b" /><F d="M100 64H158L178 134H100Z" c="#972a20" />{[78, 96, 114].flatMap((y, j) => [0, 1, 2, 3].map((i) => <rect key={`${y}${i}`} x={56 - j * 4 + i * (24 + j * 2.5)} y={y - 6} width="16" height="11" rx="3" fill={i === 3 ? GOLD : PAPER} />))}<F d="M14 134H186V186H14Z" c="#7d8893" /><F d="M100 134H186V186H100Z" c="#59636e" /><F d="M28 146H172V176H28Z" c={INK} />{range(level + 1).map((i) => <Coin key={i} x={100 + (i - level / 2) * 28} y={160} r={13} />)}</>),

  // Die Ansage der Gegner und die Antwort darauf.
  'erst-recht': (level) => (<><Bubble x={6} y={26} w={138} h={62} c={level === 4 ? '#2b3038' : '#cfe0f2'} tail="M34 84L22 112 62 86" /><Txt x={75} y={66} s={27} c={level === 4 ? '#fff' : '#1d4a86'}>{SAY[level]}</Txt><Bubble x={64} y={104} w={130} h={64} c="#ffd84a" tail="M140 164L176 190 166 162" /><Txt x={129} y={149} s={42} c="#d0312d">Re!</Txt></>),

  // Die Abrissbirne kracht in die Absage; mit jeder Stufe fliegen mehr Splitter.
  spielverderber: (level) => (
    <>
      <F d="M70 62H176V178H78L88 150 66 132 86 106 62 88Z" c="#8b97a3" />
      <F d="M76 68H170V172H86L95 148 75 132 95 106 72 86Z" c="#e6ecf1" />
      <Txt x={130} y={92} s={24}>Keine</Txt>
      <Txt x={136} y={150} s={56} c="#d0312d">90</Txt>
      <L d="M88 104L112 100 122 106 148 100M92 128L106 126M96 158L112 162 118 170M150 160L162 152 170 156" c={INK} w={3} />
      <Boom x={66} y={112} r={34 + level * 4} />
      <Ball x={44} y={112} r={32} tx={22} ty={-8} />
      {([[92, 54, 0.9, 0], [76, 176, 1, 40], [104, 38, 0.6, 70], [132, 44, 0.8, 20], [50, 58, 0.7, 50], [104, 190, 0.8, 10], [160, 34, 1, 60], [70, 28, 0.9, 30], [40, 172, 1, 80], [184, 54, 0.7, 45]] as const).slice(0, level < 3 ? 3 : level === 3 ? 6 : 10).map(([x, y, s, r]) => <Rock key={x + y} x={x} y={y} s={s} r={r} c="#c9d2db" />)}
    </>
  ),

  // Pfeile genau in der Mitte, je Stufe einer mehr.
  punktlandung: (level) => (
    <>
      <Target />
      {[[0, 0], [-7, -90], [6, 90], [-2, 180]].slice(0, Math.max(1, level)).reverse().map(([d, r]) => <At key={r} x={100 + d!} y={104 + d! / 2} r={r}><Arrow /></At>)}
    </>
  ),

  // Blitz mit Götterkranz.
  // Eine Herz 10 bohrt sich mit der Ecke in die andere.
  dullenfaenger: () => (
    <>
      <FaceCard x={126} y={90} r={52} s={1} d={HEART} c="#d0312d" t="10" />
      <FaceCard x={72} y={106} r={-8} s={1.05} d={HEART} c="#d0312d" t="10" />
      <F d="M84 66L92 78 90 88 98 98 92 108 98 120 91 128 92 144 82 130 84 118 78 108 84 96 78 84Z" c={INK} />
      <Clip points="84.5,-20 240,-20 240,220 84.5,220"><rect x="-36" y="-52" width="72" height="104" rx="8" transform="translate(126 90) rotate(52)" fill={INK} /></Clip>
      <Clip points="88,-20 240,-20 240,220 88,220"><FaceCard x={126} y={90} r={52} s={1} d={HEART} c="#d0312d" t="10" /></Clip>
    </>
  ),
  // Agent mit Kreuz am Hut.
  undercover: () => (
    <>
      <F d="M16 196C18 156 44 142 74 136H126C156 142 182 156 184 196Z" c="#b08a55" /><F d="M100 136H126C156 142 182 156 184 196H100Z" c="#8c6a3c" />
      <F d="M78 132H122V160L100 180 78 160Z" c={INK} />
      <F d="M62 78H138V108C138 130 122 146 100 146C78 146 62 130 62 108Z" c="#ffd3ab" /><F d="M100 78H138V108C138 130 122 146 100 146Z" c="#e8b48a" />
      <F d="M60 118L46 146 84 186 100 164Z" c="#cda56c" /><F d="M140 118L154 146 116 186 100 164Z" c="#a27c49" />
      <F d="M58 88H142V94H138C138 112 108 114 104 96H96C92 114 62 112 62 94H58Z" c={INK} /><L d="M70 96L78 104M112 96L120 104" c="#8fa3b5" w={3} />
      <L d="M91 126Q100 122 110 126" c="#972a20" w={4} />
      <F d="M18 78C50 58 150 58 182 78C150 92 50 92 18 78Z" c="#2a3340" /><F d="M54 72C54 32 66 18 84 22C94 26 106 26 116 22C134 18 146 32 146 72C120 80 80 80 54 72Z" c="#465364" /><F d="M100 25C106 26 112 24 116 22C134 18 146 32 146 72C132 77 116 78 100 78Z" c="#323d4b" />
      <F d="M54 58C80 66 120 66 146 58V73C120 81 80 81 54 73Z" c="#d0312d" />
      <At x={100} y={52} s={0.36}><F d={CLUB} c={PAPER} /></At>
    </>
  ),
  // Vier Asse mit 44 Punkten.
  'volles-haus': () => (
    <g transform="translate(100 100) scale(0.9) translate(-100 -104)">
      {([[-33, CLUB, INK], [-11, HEART, '#d0312d'], [11, SPADE, INK], [33, DIAMOND, '#d0312d']] as const).map(([a, d, c]) => (
        <g key={a} transform={`rotate(${a} 100 196)`}><rect x="68" y="26" width="64" height="98" rx="8" fill={PAPER} stroke={INK} strokeWidth="3.5" /><Txt x={82} y={51} s={24} c={c}>A</Txt><At x={102} y={84} s={0.5}><F d={d} c={c} /></At></g>
      ))}
      <Coin x={100} y={158} r={27} /><O x={99} y={156} r={17} c="#ffe9a0" /><Txt x={99} y={163} s={20}>44</Txt>
    </g>
  ),
  // Vier Neunen.
  nullnummer: () => (
    <g transform="translate(100 104) scale(0.98) translate(-100 -84)">
      {([[-33, CLUB, INK], [-11, HEART, '#d0312d'], [11, SPADE, INK], [33, DIAMOND, '#d0312d']] as const).map(([a, d, c]) => (
        <g key={a} transform={`rotate(${a} 100 196)`}><rect x="68" y="26" width="64" height="98" rx="8" fill={PAPER} stroke={INK} strokeWidth="3.5" /><Txt x={82} y={51} s={24} c={c}>9</Txt><At x={102} y={84} s={0.5}><F d={d} c={c} /></At></g>
      ))}
    </g>
  ),
  // Die Pik Dame posiert mit erhobenem Schwert auf den besiegten Karten.
  bonn: () => (
    <>
      <Beaten x={102} y={162} r={8} d={DIAMOND} c="#d0312d" t="A" />
      <Beaten x={50} y={170} r={-68} d={HEART} c="#d0312d" t="10" />
      <Beaten x={152} y={170} r={66} d={CLUB} c={INK} t="D" />
      <Limb d="M88 100L80 138" c="#d5404c" /><Limb d="M112 100L136 114 126 142" c="#d5404c" />
      <path d="M58 150C62 142 70 134 74 132H86V150H80L78 142 68 150Z" fill={INK} stroke={PAPER} strokeWidth="1.5" strokeLinejoin="round" /><path d="M148 154C144 146 136 138 132 136H120V154H126L128 146 138 154Z" fill={INK} stroke={PAPER} strokeWidth="1.5" strokeLinejoin="round" />
      <Limb d="M130 50L160 40 166 12" /><Limb d="M70 58L42 70 64 86" />
      <g transform="translate(100 58) rotate(4) scale(0.92)">
        <rect x="-36" y="-50" width="72" height="100" rx="8" fill={PAPER} stroke={INK} strokeWidth="3.5" />
        <Txt x={-23} y={-27} s={23}>D</Txt>
        <At x={0} y={6} s={0.82}><F d={SPADE} c={INK} /></At>
        <L d="M-17 4Q-10 -4 -4 4M17 4Q10 -4 4 4M-18 3L-22 -1M18 3L22 -1" c={PAPER} w={3.5} />
        <path d="M-11 12Q0 15 11 12Q8 24 0 24Q-8 24 -11 12Z" fill="#ff5a5f" stroke={PAPER} strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M-27 -48L-32 -76 -14 -62 0 -82 14 -62 32 -76 27 -48Z" fill={GOLD} stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
      </g>
      <Sword x={167} y={8} r={-14} len={78} />
      <Hand x={167} y={8} /><Hand x={67} y={87} />
    </>
  ),
  // Die Pik Dame reist mit dem Koffer nach Bonn, ihr Partner winkt mit dem Taschentuch.
  reisende: () => (
    <>
      <L d="M172 16V178" c={INK} w={9} /><L d="M172 16V178" c="#9aa6b2" w={5} />
      <rect x="134" y="-20" width="76" height="38" rx="6" fill="#ffd21f" stroke={INK} strokeWidth="4" /><Txt x={172} y={7} s={22}>BONN</Txt>
      <Limb d="M44 150L38 174" /><Limb d="M58 150L64 174" /><path d="M42 170V181H24Q26 172 34 170ZM60 170V181H78Q76 172 68 170Z" fill="#8a4f1a" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <Limb d="M34 112L16 92 22 66" /><path d="M20 62L2 48 12 44 8 30 22 38 32 30 32 48Z" fill="#fff" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" /><Hand x={22} y={64} />
      <Limb d="M70 122L82 136" /><Hand x={84} y={138} />
      <g transform="translate(51 118) rotate(-5) scale(0.66)">
        <rect x="-36" y="-52" width="72" height="104" rx="8" fill={PAPER} stroke={INK} strokeWidth="5" /><Txt x={-19} y={-27} s={26} c="#d0312d">10</Txt>
        <At x={0} y={10} s={0.78}><F d={HEART} c="#d0312d" /></At>
        <O x={-10} y={-1} r={6} c="#fff" /><O x={12} y={-1} r={6} c="#fff" /><O x={-7} y={-1} r={3} c={INK} /><O x={15} y={-1} r={3} c={INK} /><path d="M-10 13Q1 24 12 13" fill="none" stroke="#fff" strokeWidth="4.5" strokeLinecap="round" />
        <Drop x={-20} y={12} r={5} />
      </g>
      <Limb d="M108 128L98 150 88 160" c="#d5404c" /><Limb d="M124 128L134 148 130 170" c="#d5404c" />
      <path d="M84 150L96 162 88 172 78 160ZM124 168H136L150 180H124Z" fill={INK} stroke={PAPER} strokeWidth="1.5" strokeLinejoin="round" />
      <Limb d="M92 88L78 98 88 112" /><Limb d="M138 88L156 100 158 116" />
      <g transform="translate(116 84) rotate(6) scale(0.86)">
        <rect x="-36" y="-50" width="72" height="100" rx="8" fill={PAPER} stroke={INK} strokeWidth="4" /><Txt x={-23} y={-27} s={23}>D</Txt>
        <At x={0} y={6} s={0.82}><F d={SPADE} c={INK} /></At>
        <O x={-7} y={2} r={5.5} c="#fff" /><O x={13} y={2} r={5.5} c="#fff" /><O x={-4.5} y={2} r={2.6} c={INK} /><O x={15.5} y={2} r={2.6} c={INK} />
        <path d="M-7 13Q4 16 14 12Q11 23 3 23Q-5 22 -7 13Z" fill="#ff5a5f" stroke={PAPER} strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M-27 -48L-32 -76 -14 -62 0 -82 14 -62 32 -76 27 -48Z" fill={GOLD} stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      </g>
      <path d="M150 124V116H168V124" fill="none" stroke={INK} strokeWidth="5" /><rect x="136" y="123" width="46" height="34" rx="5" fill="#b06a2a" stroke={INK} strokeWidth="3.5" /><path d="M146 124V156M172 124V156" stroke="#6b3a10" strokeWidth="5" /><O x={159} y={140} r={6} c={PAPER} />
      <Hand x={159} y={115} /><Hand x={89} y={113} />
    </>
  ),
  // Handschlag wie im bekannten Meme, mit Pik und Herz auf den Ärmeln.
  'play-alone': () => (
    <>
      <g transform="translate(209 0) scale(-1 1)"><Muskelarm skin="#f3b98a" dark="#d08a58" sleeve="#d0312d" shade="#a5231f" d={HEART} c={PAPER} /></g>
      <g transform="translate(-9 0)"><Muskelarm skin="#8f5a38" dark="#673c22" sleeve={PAPER} shade="#d8cab4" d={SPADE} c={INK} /></g>
      <path d="M79 66C74 50 82 34 98 28L122 32C128 44 118 62 106 68Z" fill="#8f5a38" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      <path d="M98 68L122 66C130 56 130 42 122 30C112 20 94 18 86 28C80 36 84 44 92 44L102 46C104 54 100 62 98 68Z" fill="#f3b98a" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      <L d="M94 24L90 42M103 22L101 45M112 25L111 44" c={INK} w={2.5} />
      <L d="M80 54L94 56M81 61L92 63" c={INK} w={2.5} />
      <L d="M70 22L58 12M66 38L50 34M138 22L150 12M142 38L158 34M104 8V-6" c="#ffd84a" w={5} />
    </>
  ),
  // Die Pik Dame duckt sich unter einer Kugel weg.
  dodged: () => (
    <>
      <g transform="translate(196 -22) scale(-1 1)">
      <path d="M4 40H112M20 52H100" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity="0.55" />
      <path d="M118 32H146Q168 34 176 46Q168 58 146 60H118Z" fill={GOLD} stroke={INK} strokeWidth="4" strokeLinejoin="round" /><path d="M118 32H128V60H118Z" fill="#b9780f" stroke={INK} strokeWidth="3" />
      </g>
      <Limb d="M112 132L130 150 126 172" c="#d5404c" /><Limb d="M94 138L100 156 84 172" c="#d5404c" /><Schuh x={130} y={176} c={INK} /><Schuh x={86} y={176} c={INK} />
      <Limb d="M104 90L128 84 142 64" /><Limb d="M72 136L52 148 34 138" />
      <Figur x={86} y={110} r={-48} s={0.88} dame look="cool" />
      <Hand x={143} y={62} /><Hand x={31} y={137} />
    </>
  ),
  // Die Pik Dame mit einem Koffer voller Trümpfe aus der Armut.
  spendenaffaere: () => (
    <>
      <Schild x={26} y={50} />
      <Limb d="M84 126L78 150 74 170" c="#d5404c" /><Limb d="M104 128L110 148 108 170" c="#d5404c" /><Schuh x={70} y={174} left c={INK} /><Schuh x={112} y={174} c={INK} />
      <Limb d="M66 92L52 106 64 122" /><Hand x={65} y={123} />
      <Limb d="M122 82L146 90 160 114" />
      <Figur x={94} y={86} r={-4} s={0.88} dame look="cool" />
      <FaceCard x={138} y={138} r={-20} s={0.44} d={HEART} c="#d0312d" t="10" /><FaceCard x={182} y={138} r={20} s={0.44} d={DIAMOND} c="#d0312d" t="A" />
      <path d="M149 138V124Q149 120 153 120H167Q171 120 171 124V138" fill="none" stroke={INK} strokeWidth="6" />
      <rect x="124" y="138" width="72" height="42" rx="6" fill="#2b2f36" stroke={PAPER} strokeWidth="3" /><path d="M124 153H196" stroke="#59616d" strokeWidth="3" /><rect x="153" y="147" width="14" height="12" rx="2" fill={GOLD} stroke={INK} strokeWidth="2.5" />
      <Hand x={160} y={119} />
    </>
  ),
  // Die drei Gegner hinter dem Richtertisch, davor die Pik Dame mit dem offenen Koffer.
  ausschuss: () => (
    <>
      <Limb d="M28 60L16 74 24 84" /><Hand x={25} y={84} /><Limb d="M172 60L184 74 176 84" />
      <Figur x={46} y={50} r={-5} s={0.62} look="streng" />
      <FaceCard x={158} y={50} r={5} s={0.62} d={CLUB} c={INK} t="B" /><g transform="translate(159 53) rotate(5) scale(0.62)">{LOOK.streng()}</g><Hand x={175} y={84} />
      <Arm x={100} y={44} s={0.72} look="froh" />
      <path d="M2 82H198V96H190V134H10V96H2Z" fill="#8a4f1a" stroke={INK} strokeWidth="4" strokeLinejoin="round" /><path d="M10 96H190" stroke={INK} strokeWidth="3.5" /><path d="M2 82H198V94H2Z" fill="#a8642a" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      <rect x="126" y="102" width="56" height="22" rx="4" fill="#ffd21f" stroke={INK} strokeWidth="3.5" /><Txt x={154} y={119} s={16}>BONN</Txt>
      <Limb d="M124 52L134 42 127 26" /><g transform="translate(126 21) rotate(-52)"><rect x="-3.5" y="-26" width="7" height="34" rx="3" fill="#c98f4e" stroke={INK} strokeWidth="3" /><rect x="-15" y="-40" width="30" height="17" rx="4" fill="#8a4f1a" stroke={INK} strokeWidth="3.5" /></g><Hand x={126} y={23} />
      <Limb d="M58 170L54 184" c="#d5404c" /><Limb d="M76 170L80 184" c="#d5404c" /><Schuh x={50} y={187} left c={INK} /><Schuh x={84} y={187} c={INK} />
      <Limb d="M46 146L32 154 34 168" /><Hand x={34} y={169} /><Limb d="M88 146L102 152 110 164" />
      <Figur x={67} y={146} r={-3} s={0.64} dame look="schreck" />
      <path d="M112 162L118 134H178L172 162Z" fill="#59616d" stroke={PAPER} strokeWidth="3" strokeLinejoin="round" />
      <FaceCard x={128} y={156} r={-16} s={0.36} d={HEART} c="#d0312d" t="10" /><FaceCard x={156} y={156} r={14} s={0.36} d={DIAMOND} c="#d0312d" t="A" /><FaceCard x={142} y={153} r={0} s={0.36} d={CLUB} c={INK} t="D" />
      <rect x="110" y="162" width="64" height="26" rx="5" fill="#2b2f36" stroke={PAPER} strokeWidth="3" /><rect x="136" y="166" width="12" height="9" rx="2" fill={GOLD} stroke={INK} strokeWidth="2.5" /><Hand x={110} y={166} />
    </>
  ),
  // Zerrissener Vertrag: je eine Hälfte für die Dame und ihren verlassenen Partner.
  koalitionsbruch: () => (
    <>
      <Limb d="M40 128L36 170" c="#d5404c" /><Limb d="M58 128L62 170" c="#d5404c" /><Schuh x={32} y={174} left c={INK} /><Schuh x={66} y={174} c={INK} />
      <Limb d="M142 134L138 170" /><Limb d="M160 134L164 170" /><Schuh x={134} y={174} left /><Schuh x={168} y={174} />
      <Limb d="M26 98L12 112 18 126" /><Hand x={19} y={127} /><Limb d="M176 102L188 114 184 128" /><Hand x={184} y={129} />
      <Figur x={49} y={96} r={-7} s={0.72} dame look="streng" /><Figur x={151} y={100} r={7} s={0.72} look="schreck" />
      <g transform="rotate(-9 84 60)"><path d="M56 22H100L92 34 102 46 91 58 101 70 93 82H56Z" fill="#fff" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" /><path d="M64 48H86M64 59H84M64 70H86" stroke="#9aa6b2" strokeWidth="4" strokeLinecap="round" /><Txt x={76} y={41} s={17} c="#d0312d">RE</Txt></g>
      <g transform="translate(6 -2) rotate(9 120 60)"><path d="M108 22H148V82H101L109 70 99 58 110 46 100 34Z" fill="#fff" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" /><path d="M118 34H140M118 45H138M118 56H140" stroke="#9aa6b2" strokeWidth="4" strokeLinecap="round" /><O x={131} y={69} r={7} c="#d0312d" /></g>
      <Limb d="M68 100L78 94 80 86" /><Hand x={80} y={83} /><Limb d="M130 104L122 96 122 88" /><Hand x={122} y={84} />
    </>
  ),
  // Die Pik Dame wirft ihre Stimme gegen das Solo ein.
  misstrauensvotum: () => (
    <>
      <Limb d="M52 126L46 150 42 170" c="#d5404c" /><Limb d="M72 128L78 148 78 170" c="#d5404c" /><Schuh x={38} y={174} left c={INK} /><Schuh x={82} y={174} c={INK} />
      <Limb d="M34 90L18 104 30 120" /><Hand x={31} y={121} />
      <Limb d="M90 82L104 96 118 88" />
      <Figur x={62} y={86} r={-4} s={0.88} dame look="streng" />
      <g transform="rotate(6 146 78)"><rect x="120" y="44" width="54" height="72" rx="3" fill="#fff" stroke={INK} strokeWidth="3.5" /><Txt x={147} y={64} s={17}>SOLO</Txt><path d="M134 72L160 98M160 72L134 98" stroke="#d0312d" strokeWidth="7" strokeLinecap="round" /></g>
      <path d="M106 114H188V178H106Z" fill="#4d7fae" stroke={INK} strokeWidth="4" strokeLinejoin="round" /><path d="M147 114H188V178H147Z" fill={INK} opacity="0.16" /><rect x="99" y="106" width="96" height="14" rx="4" fill="#79a9d4" stroke={INK} strokeWidth="4" /><path d="M116 113H178" stroke={INK} strokeWidth="5" strokeLinecap="round" />
      <At x={147} y={149} s={0.4}><F d={SPADE} c={PAPER} /></At>
      <Hand x={120} y={87} />
    </>
  ),
  // Die Pik Dame hisst ihre Fahne vor dem Palast, die anderen Damen sind gestürzt.
  palastrevolution: () => (
    <>
      <path d="M14 166V74H40V92H62V60H138V92H160V74H186V166Z" fill="#b9a58c" stroke={INK} strokeWidth="4" strokeLinejoin="round" /><path d="M8 76L27 46 46 76ZM154 76L173 46 192 76Z" fill="#7d3b52" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      <path d="M20 100Q27 88 34 100V116H20ZM166 100Q173 88 180 100V116H166Z" fill={INK} />
      <L d="M146 128V4" c={INK} w={8} /><L d="M146 128V4" c="#c98f4e" w={4} /><path d="M146 6Q162 -2 174 8T200 8V44Q188 50 174 42T146 44Z" fill="#d0312d" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" /><At x={172} y={25} s={0.3}><F d={SPADE} c={PAPER} /></At>
      <Limb d="M90 122L84 156" c="#d5404c" /><Limb d="M110 122L116 156" c="#d5404c" />
      <Limb d="M70 82L54 94 68 108" /><Hand x={69} y={109} /><Limb d="M126 84L138 92 146 78" />
      <Figur x={100} y={82} s={0.88} dame look="froh" /><Hand x={146} y={76} />
      <Beaten x={54} y={164} r={-78} d={HEART} c="#d0312d" t="D" /><Beaten x={148} y={164} r={80} d={DIAMOND} c="#d0312d" t="D" />
      <Schuh x={80} y={150} left c={INK} /><Schuh x={120} y={150} c={INK} />
    </>
  ),
  // Zwei Dullen im Streit.
  familienkrach: () => (
    <>
      <Limb d="M38 130L34 170" /><Limb d="M58 130L62 170" /><Schuh x={30} y={174} left /><Schuh x={66} y={174} />
      <Limb d="M144 134L138 170" /><Limb d="M162 134L168 170" /><Schuh x={134} y={174} left /><Schuh x={172} y={174} />
      <Limb d="M24 102L10 114 20 128" /><Hand x={21} y={129} /><Limb d="M176 98L190 84 178 64" />
      <Figur x={48} y={96} r={-4} s={0.8} look="streng" /><Figur x={153} y={102} r={10} s={0.8} look="schreck" />
      <Limb d="M74 90L92 78 88 58" /><Hand x={88} y={55} />
      <path transform="translate(-4 -18) scale(1.04)" d="M103 88L92 114 104 112 96 142 118 106 106 108 114 88Z" fill="#ffd21f" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
      <Hand x={177} y={62} />
    </>
  ),
  // Mit Partyhut und Absage auf der Bananenschale ausgerutscht.
  'zu-frueh-gefreut': () => (
    <>
      <path d="M104 32Q82 24 58 32M20 84Q16 104 24 120M8 78Q2 100 10 122" stroke="#fff" strokeWidth="4.5" strokeLinecap="round" fill="none" opacity="0.7" />
      <path d="M34 181H74M44 169H74" stroke="#fff" strokeWidth="4.5" strokeLinecap="round" opacity="0.7" />
      <Limb d="M98 136L122 138 134 152" />
      <path d="M175 130L187 127Q202 152 189 174Q174 195 132 195Q108 195 88 185Q114 186 132 180Q146 175 153 169Q132 176 112 176Q94 175 85 157Q102 166 118 160Q140 152 158 156Q177 150 175 130Z" fill="#ffd21f" />
      <path d="M189 174Q174 195 132 195Q108 195 88 185Q112 190 138 187Q168 183 189 174Z" fill="#f0b91a" /><path d="M85 157Q94 175 112 176Q132 176 153 169Q134 171 114 170Q96 168 85 157Z" fill="#f0b91a" />
      <path d="M183 137Q187 156 172 168Q162 176 146 181" fill="none" stroke="#d99a12" strokeWidth="3" strokeLinecap="round" />
      <path d="M175 130L187 127Q202 152 189 174Q174 195 132 195Q108 195 88 185Q114 186 132 180Q146 175 153 169Q132 176 112 176Q94 175 85 157Q102 166 118 160Q140 152 158 156Q177 150 175 130Z" fill="none" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" /><path d="M171 119L186 115 190 128 174 132Z" fill="#5a2f0c" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
      <Schuh x={139} y={158} r={-24} />
      <Limb d="M112 116L142 118 160 94" /><Schuh x={164} y={88} r={-135} />
      <Limb d="M56 122L46 142 26 144" /><Hand x={24} y={144} />
      <Limb d="M98 80L118 76 124 58" /><Hand x={125} y={56} />
      <Figur x={76} y={98} r={-42} s={0.86} look="schreck" />
      <g transform="translate(24 42) rotate(-62) scale(0.95)"><path d="M-19 2L0 -44 19 2Z" fill="#4aa3df" stroke={INK} strokeWidth="4" strokeLinejoin="round" /><path d="M-12 -12L10 -20M-6 -28L4 -32M-15 -2H13" stroke="#ffd21f" strokeWidth="4" /><O x={0} y={-46} r={7} c="#d0312d" line={INK} w={3} /></g>
      <g transform="translate(152 36) rotate(16)"><L d="M0 18V42" c={INK} w={8} /><L d="M0 18V42" c="#c98f4e" w={4} /><rect x="-42" y="-20" width="84" height="38" rx="5" fill="#fff" stroke={INK} strokeWidth="4" /><Txt x={0} y={-3} s={15}>KEINE</Txt><Txt x={0} y={13} s={17} c="#d0312d">90!</Txt></g>
    </>
  ),
  // Lange Rechnung, leerer Geldbeutel.
  spesen: () => (
    <>
      <Limb d="M90 126L84 170" c="#d5404c" /><Limb d="M110 126L116 170" c="#d5404c" /><Schuh x={80} y={174} left c={INK} /><Schuh x={120} y={174} c={INK} />
      <Limb d="M70 90L52 92 40 76" /><Limb d="M130 90L148 98 156 112" />
      <Figur x={100} y={86} s={0.88} dame look="schreck" />
      <path d="M12 26L18 31 24 26 30 31 36 26 42 31 48 26 54 31V150Q54 166 68 166Q78 166 76 156Q86 178 62 180Q12 182 12 154Z" fill="#fff" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
      <Txt x={33} y={49} s={12}>BONN</Txt><path d="M20 60H36M20 72H34M20 104H36M20 116H32M20 128H36" stroke="#9aa6b2" strokeWidth="4" strokeLinecap="round" /><path d="M42 60H46M42 72H46M42 104H46M42 116H46M42 128H46" stroke="#d0312d" strokeWidth="4" strokeLinecap="round" />
      <Hand x={42} y={84} />
      <path d="M132 118L160 126 190 112V142L160 156 132 146Z" fill="#8a4f1a" stroke={INK} strokeWidth="4" strokeLinejoin="round" /><path d="M140 125L160 131 182 121" fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" /><path d="M160 134V152" stroke="#5a2f0c" strokeWidth="4" /><Hand x={156} y={116} />
      <g transform="translate(172 82) rotate(18)"><path d="M0 0Q-18 -18 -18 -2Q-14 8 0 4Q14 8 18 -2Q18 -18 0 0Z" fill="#d9d2c4" stroke={INK} strokeWidth="3" strokeLinejoin="round" /><L d="M0 -4V9" c={INK} w={4} /></g><path d="M164 106q6 -5 2 -12" fill="none" stroke="#fff" strokeWidth="3" strokeDasharray="3 5" strokeLinecap="round" />
    </>
  ),
  // Die arme Karte bleibt mit leerem Hut sitzen.
  'danke-fuer-nichts': () => (
    <>
      <Schild x={174} y={34} />
      <g transform="translate(-13 -2)">
      <Limb d="M112 104L102 122 90 124" c="#d5404c" /><Limb d="M126 104L138 118 136 136" c="#d5404c" /><Schuh x={87} y={121} r={70} left c={INK} /><Schuh x={140} y={139} c={INK} />
      <path d="M84 40C62 40 54 62 60 78C68 92 92 88 98 74C102 58 98 46 90 42L96 32 80 30Z" fill="#b06a2a" stroke={INK} strokeWidth="4" strokeLinejoin="round" /><At x={77} y={65} s={0.24}><F d={DIAMOND} c={PAPER} /></At>
      <Figur x={120} y={74} r={8} s={0.66} dame look="cool" />
      <Limb d="M100 64L92 52 90 40" /><Hand x={90} y={38} />
      </g>
      <Limb d="M62 164L84 172 98 170" /><Limb d="M46 166L62 178 78 178" /><Schuh x={104} y={166} r={-60} /><Schuh x={84} y={176} r={-60} />
      <Arm x={46} y={132} r={-6} s={0.74} look="trist" />
      <Limb d="M70 134L86 142 98 134" /><Hand x={100} y={132} />
      <Drop x={34} y={142} r={5} />
      <path d="M112 164H158L152 182H118Z" fill="#5b4636" stroke={INK} strokeWidth="4" strokeLinejoin="round" /><ellipse cx="135" cy="163" rx="31" ry="7" fill="#7a5f4a" stroke={INK} strokeWidth="4" /><ellipse cx="135" cy="163" rx="17" ry="3.5" fill={INK} />
    </>
  ),
  // Die arme Karte schwebt erleuchtet über der besiegten Pik Dame.
  karma: () => (
    <>
      <O x={100} y={68} r={62} c="#ffe27a" o={0.28} /><O x={100} y={68} r={48} c="#ffe27a" o={0.35} />
      <Limb d="M80 98L58 114 88 122" /><Limb d="M120 98L142 114 112 122" /><Schuh x={92} y={120} /><Schuh x={108} y={120} left />
      <Limb d="M78 68L58 82 62 100" /><Hand x={62} y={102} /><Limb d="M122 68L142 82 138 100" /><Hand x={138} y={102} />
      <Arm x={100} y={66} s={0.84} look="froh" />
      <ellipse cx="100" cy="10" rx="24" ry="7" fill="none" stroke={INK} strokeWidth="9" /><ellipse cx="100" cy="10" rx="24" ry="7" fill="none" stroke="#ffe27a" strokeWidth="5" />
      <Limb d="M140 152L164 150" c="#d5404c" /><Limb d="M140 166L166 170" c="#d5404c" /><Schuh x={168} y={147} r={-80} c={INK} /><Schuh x={170} y={168} r={-80} c={INK} />
      <g transform="translate(98 158) rotate(-88) scale(0.68)"><rect x="-36" y="-50" width="72" height="100" rx="8" fill="#eadbc6" stroke={INK} strokeWidth="5" /><Txt x={-21} y={-25} s={25}>D</Txt><At x={0} y={8} s={0.82}><F d={SPADE} c={INK} /></At><path d="M-17 -4L-7 6M-7 -4L-17 6M7 -4L17 6M17 -4L7 6M-9 21Q0 12 9 21" fill="none" stroke={PAPER} strokeWidth="4.5" strokeLinecap="round" /></g>
      <g transform="translate(44 164) rotate(-68) scale(0.66)"><path d="M-27 14L-32 -14 -14 0 0 -20 14 0 32 -14 27 14Z" fill={GOLD} stroke={INK} strokeWidth="6" strokeLinejoin="round" /></g>
    </>
  ),
  // Hinten auf der Straßenbahn mitfahren, ohne selbst etwas zu tun.
  trittbrettfahrer: () => (
    <>
      <path d="M0 184H200" stroke="#8b97a3" strokeWidth="6" />
      <path d="M92 34H206V160H92Q84 160 84 150V46Q84 34 92 34Z" fill="#d0312d" stroke={INK} strokeWidth="4" /><path d="M84 104H206V118H84Z" fill={PAPER} /><path d="M80 26H206V38H80Z" fill="#8f1f1c" stroke={INK} strokeWidth="4" />
      <rect x="100" y="50" width="34" height="42" rx="4" fill="#bfe6ff" stroke={INK} strokeWidth="3.5" /><rect x="146" y="50" width="34" height="42" rx="4" fill="#bfe6ff" stroke={INK} strokeWidth="3.5" /><path d="M106 84L122 56M152 84L168 56" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
      <O x={118} y={168} r={14} c={INK} /><O x={118} y={168} r={6} c="#8b97a3" /><O x={168} y={168} r={14} c={INK} /><O x={168} y={168} r={6} c="#8b97a3" />
      <path d="M36 158H92" stroke={INK} strokeWidth="11" strokeLinecap="round" /><path d="M36 158H92" stroke="#8b97a3" strokeWidth="5" strokeLinecap="round" /><path d="M84 58H74V146" fill="none" stroke={INK} strokeWidth="9" strokeLinejoin="round" /><path d="M84 58H74V146" fill="none" stroke={GOLD} strokeWidth="4" strokeLinejoin="round" />
      <Limb d="M50 124L56 140 52 150" /><Limb d="M34 126L22 140 10 136" /><Schuh x={54} y={148} /><Schuh x={5} y={134} r={100} />
      <Limb d="M22 86L8 74 10 54" /><Hand x={10} y={52} />
      <Figur x={44} y={90} r={-10} s={0.78} als={['9', SPADE, INK]} look="cool" />
      <Limb d="M66 86L78 92 75 78" /><Hand x={75} y={76} />
      <path d="M-2 104H12M0 118H10M2 166H22" stroke="#fff" strokeWidth="4.5" strokeLinecap="round" opacity="0.7" />
    </>
  ),
  // Zwei Füchse, denen das Fell ausgerupft wurde.
  gerupft: () => (
    <>
      {([[56, 98, -7], [146, 102, 7]] as const).map(([x, y, r], k) => (
        <g key={k}>
          <Limb d={`M${x - 10} ${y + 36}L${x - 2} ${y + 54} ${x - 10} ${y + 70}`} /><Limb d={`M${x + 10} ${y + 36}L${x + 2} ${y + 54} ${x + 10} ${y + 70}`} /><Schuh x={x - 13} y={y + 73} left /><Schuh x={x + 13} y={y + 73} />
          <path d={k ? 'M174 126Q194 128 190 108Q200 118 196 132Q190 142 172 136Z' : 'M28 122Q8 124 12 104Q2 114 6 128Q12 138 30 132Z'} fill="#f3c9a0" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" /><path d={k ? 'M186 114L190 100 198 114Z' : 'M16 110L12 96 4 110Z'} fill="#e8742a" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
          <g transform={`translate(${x} ${y}) rotate(${r}) scale(0.78)`}><path d="M-34 -42L-38 -78 -8 -50Z" fill="#e8742a" stroke={INK} strokeWidth="4.5" strokeLinejoin="round" /><path d="M34 -42L38 -78 8 -50Z" fill="#f3c9a0" stroke={INK} strokeWidth="4.5" strokeLinejoin="round" /></g>
          <Figur x={x} y={y} r={r} s={0.78} als={['A', DIAMOND, '#d0312d']} look={k ? 'schreck' : 'trist'} />
          <Limb d={`M${x - 26} ${y + 4}L${x - 20} ${y + 26} ${x + 2} ${y + 24}`} /><Limb d={`M${x + 26} ${y + 4}L${x + 20} ${y + 30} ${x - 2} ${y + 32}`} /><Hand x={x + 4} y={y + 23} /><Hand x={x - 4} y={y + 33} />
        </g>
      ))}
      {([[100, 40, 20], [84, 22, -30], [122, 20, 50], [100, 148, 70], [100, 88, -15], [102, 178, 95]] as const).map(([x, y, r]) => <path key={`${x} ${y}`} transform={`translate(${x} ${y}) rotate(${r})`} d={TUFT} fill="#e8742a" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />)}
    </>
  ),
  // Mit Teufelshörnern und Rieseneis auf dem Verlierer.
  rache: () => (
    <>
      <Beaten x={82} y={164} r={-86} d={SPADE} c={INK} t="K" />
      <path d="M50 122C20 132 14 108 26 96" fill="none" stroke={INK} strokeWidth="9" strokeLinecap="round" /><path d="M50 122C20 132 14 108 26 96" fill="none" stroke="#d5404c" strokeWidth="5" strokeLinecap="round" /><path d="M14 98L30 80 38 102Z" fill="#d5404c" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <Limb d="M66 122L62 142" /><Limb d="M88 122L96 142" /><Schuh x={58} y={142} left /><Schuh x={100} y={142} />
      <g transform="translate(76 86) rotate(-4) scale(0.88)"><path d="M-30 -46Q-42 -62 -30 -80Q-26 -64 -10 -50ZM30 -46Q42 -62 30 -80Q26 -64 10 -50Z" fill="#d5404c" stroke={INK} strokeWidth="4" strokeLinejoin="round" /></g>
      <Limb d="M48 90L34 102 46 116" /><Hand x={47} y={117} />
      <Figur x={76} y={86} r={-4} s={0.88} look="frech" />
      <path d="M130 90L150 154 170 90Z" fill="#e0a458" stroke={INK} strokeWidth="4" strokeLinejoin="round" /><path d="M138 96L158 128M150 94L163 114M162 96L142 128M150 94L137 114" stroke="#a8642a" strokeWidth="3" />
      <O x={134} y={78} r={19} c="#ff9fb5" line={INK} w={4} /><O x={167} y={78} r={19} c="#8a4f1a" line={INK} w={4} /><O x={150} y={50} r={20} c="#fff3c9" line={INK} w={4} /><path d="M126 72l5 -5M142 42l5 -5M160 72l5 -5" stroke="#fff" strokeWidth="4.5" strokeLinecap="round" /><O x={150} y={24} r={8} c="#d0312d" line={INK} w={3.5} /><path d="M151 17Q154 6 164 6" fill="none" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
      <Limb d="M106 90L118 116 140 122" /><Hand x={143} y={122} />
    </>
  ),
  // Fünf Stiche auf einmal hinausgefegt.
  kehraus: () => (
    <>
      <Limb d="M54 126L42 148 40 170" /><Limb d="M76 126L88 146 84 170" /><Schuh x={36} y={174} left /><Schuh x={88} y={174} />
      <Figur x={64} y={86} r={8} s={0.88} look="froh" />
      <g transform="translate(80 113) rotate(-50) scale(0.95)"><rect x="-4" y="-16" width="8" height="86" rx="4" fill="#c98f4e" stroke={INK} strokeWidth="3" /><path d="M-13 68H13L23 102Q0 110 -23 102Z" fill="#ffd21f" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" /><path d="M-13 76H13" stroke="#d0312d" strokeWidth="5" /><path d="M-9 84L-13 102M0 84V104M9 84L13 102" stroke="#b9780f" strokeWidth="3" strokeLinecap="round" /></g>
      <Limb d="M36 98L48 124 78 114" /><Hand x={81} y={114} /><Limb d="M94 92L114 106 106 130" /><Hand x={104} y={133} />
      <FaceCard x={172} y={150} r={28} s={0.4} d={HEART} c="#d0312d" t="K" /><FaceCard x={184} y={108} r={-18} s={0.4} d={SPADE} c={INK} t="A" /><FaceCard x={150} y={94} r={14} s={0.4} d={DIAMOND} c="#d0312d" t="9" /><FaceCard x={176} y={62} r={36} s={0.4} d={CLUB} c={INK} t="10" /><FaceCard x={138} y={50} r={-24} s={0.4} d={HEART} c="#d0312d" t="B" />
      <path d="M140 178Q134 166 146 164Q148 152 160 158Q172 170 166 180Z" fill="#c9bda8" stroke={INK} strokeWidth="3" strokeLinejoin="round" opacity="0.9" />
      <path d="M150 128Q144 122 146 114M160 78Q152 74 154 66M126 74Q118 78 114 72" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity="0.7" />
    </>
  ),
  // Die Krone rutscht, und der Kalender zeigt schon den nächsten Tag.
  koenigin: () => (
    <>
      <Limb d="M64 126L58 170" c="#d5404c" /><Limb d="M84 126L90 170" c="#d5404c" /><Schuh x={54} y={174} left c={INK} /><Schuh x={94} y={174} c={INK} />
      <Limb d="M46 90L30 104 36 122" /><Hand x={36} y={123} />
      <Figur x={74} y={86} s={0.88} als={['D', SPADE, INK]} look="trist" />
      <g transform="translate(103 34) rotate(38) scale(0.8)"><g transform="translate(0 62)"><Krone /></g></g><path d="M62 34Q66 22 78 18" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity="0.7" />
      <rect x="124" y="70" width="66" height="78" rx="6" fill="#fff" stroke={INK} strokeWidth="4" /><path d="M124 92V76Q124 70 130 70H184Q190 70 190 76V92Z" fill="#d0312d" stroke={INK} strokeWidth="4" /><path d="M140 62V78M174 62V78" stroke={INK} strokeWidth="6" strokeLinecap="round" /><Txt x={157} y={136} s={44}>2</Txt>
      <g transform="translate(142 166) rotate(-16)"><path d="M-24 -22H24V14Q10 22 -4 16T-24 18Z" fill="#fff" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" /><path d="M-24 -22H24V-12H-24Z" fill="#d0312d" stroke={INK} strokeWidth="3" /><Txt x={0} y={12} s={25}>1</Txt></g>
      <Limb d="M104 90L112 102 124 100" /><Hand x={124} y={101} /><Drop x={54} y={104} r={5} />
    </>
  ),
  // Das Hochzeitspaar ficht mit Rosen.
  rosenkrieg: () => (
    <>
      <Limb d="M36 136L28 172" /><Limb d="M56 136L64 172" /><Schuh x={24} y={175} left c="#fff" /><Schuh x={68} y={175} c="#fff" />
      <Limb d="M146 134L138 172" c="#d5404c" /><Limb d="M164 134L172 172" c="#d5404c" /><Schuh x={134} y={175} left c={INK} /><Schuh x={176} y={175} c={INK} />
      <Braut x={46} y={102} r={-5} s={0.72} look="streng" />
      <Limb d="M180 100L192 114 182 128" /><Hand x={181} y={129} />
      <Figur x={154} y={100} r={6} s={0.76} dame look="streng" />
      <Rose x={120} y={26} r={32} len={80} /><Rose x={80} y={26} r={-32} len={80} />
      <Limb d="M70 104L80 108 80 98" /><Hand x={80} y={92} /><Limb d="M130 104L120 108 120 98" /><Hand x={120} y={92} />
      <path d="M100 40V28M88 46L80 40M112 46L120 40" stroke="#ffd21f" strokeWidth="5" strokeLinecap="round" />
      <path d="M92 142C84 130 68 138 74 152C78 162 90 166 96 174L92 162 99 154 91 148Z" fill="#ff5a5f" stroke={INK} strokeWidth="3" strokeLinejoin="round" /><path d="M106 142C114 130 130 138 124 152C120 162 108 166 102 174L100 162 107 154 99 148Z" fill="#ff5a5f" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
    </>
  ),
  // Die Braut allein unter dem Bogen, hinten läuft die Pik Dame davon.
  altar: () => (
    <>
      <path d="M22 178V84Q22 14 84 14Q146 14 146 84V178H132V84Q132 28 84 28Q36 28 36 84V178Z" fill="#fff" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      {([[29, 130], [29, 96], [38, 58], [60, 30], [84, 20], [108, 30], [130, 58], [139, 96], [139, 130]] as const).map(([x, y], k) => <g key={k}><O x={x} y={y} r={8.5} c={k % 2 ? '#ff9fb5' : '#d0312d'} line={INK} w={3} /><O x={x} y={y} r={2.8} c="#ffd21f" /></g>)}
      <path d="M12 178H156" stroke={INK} strokeWidth="6" strokeLinecap="round" />
      <Limb d="M76 144L74 170" /><Limb d="M94 144L96 170" /><Schuh x={71} y={172} left c="#fff" /><Schuh x={99} y={172} c="#fff" />
      <Braut x={84} y={102} s={0.76} look="trist" />
      <Rose x={70} y={160} r={-150} s={0.62} len={42} /><Rose x={100} y={160} r={150} s={0.62} len={42} /><Limb d="M58 112L60 134 78 140" /><Limb d="M110 112L108 134 92 140" /><Hand x={80} y={140} /><Hand x={90} y={140} />
      <Drop x={72} y={112} r={5} />
      <Limb d="M174 140L166 156 152 158" c="#d5404c" /><Limb d="M184 140L192 152 188 170" c="#d5404c" /><Schuh x={149} y={156} r={70} left c={INK} /><Schuh x={191} y={172} c={INK} />
      <Limb d="M162 116L152 124 156 134" /><Figur x={178} y={118} r={10} s={0.5} dame look="cool" /><Hand x={156} y={135} />
    </>
  ),
  // Maskiert dem Partner die Hand geben und hinter dem Rücken seinen Fuchs mitnehmen.
  betrug: () => (
    <>
      <Limb d="M150 134L144 170" /><Limb d="M168 134L174 170" /><Schuh x={140} y={174} left /><Schuh x={178} y={174} />
      <Limb d="M78 126L72 170" c="#d5404c" /><Limb d="M98 126L104 170" c="#d5404c" /><Schuh x={68} y={174} left c={INK} /><Schuh x={108} y={174} c={INK} />
      <g transform="translate(30 104) rotate(-14) scale(0.52)"><path d="M-34 -42L-38 -80 -8 -50ZM34 -42L38 -80 8 -50Z" fill="#e8742a" stroke={INK} strokeWidth="6" strokeLinejoin="round" /></g><Figur x={30} y={104} r={-14} s={0.52} als={['A', DIAMOND, '#d0312d']} look="schreck" />
      <path d="M8 116Q30 106 54 114Q66 150 48 164Q26 172 8 160Q-4 142 8 116Z" fill="#b06a2a" stroke={INK} strokeWidth="4" strokeLinejoin="round" /><path d="M10 120Q30 111 53 119" fill="none" stroke="#6b3a10" strokeWidth="4" strokeLinecap="round" /><path d="M2 146Q-14 150 -8 132Q-16 142 -12 154Q-6 162 6 158Z" fill="#e8742a" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <Limb d="M62 94L48 100 52 114" /><Hand x={52} y={116} />
      <Figur x={90} y={86} r={3} s={0.88} dame look="frech" />
      <g transform="translate(90 86) rotate(3) scale(0.88)"><path d="M-34 -9Q-17 -15 0 -7Q17 -15 34 -9V6Q18 16 5 6Q0 2 -5 6Q-18 16 -34 6Z" fill="#59616d" stroke={PAPER} strokeWidth="2.5" strokeLinejoin="round" /><O x={-12} y={0} r={6} c="#fff" /><O x={13} y={0} r={6} c="#fff" /><O x={-15} y={1} r={3} c={INK} /><O x={10} y={1} r={3} c={INK} /></g>
      <Limb d="M186 102L196 116 186 128" /><Hand x={186} y={129} />
      <Figur x={160} y={100} r={4} s={0.76} look="froh" />
      <Limb d="M118 98L126 110 132 112" /><Limb d="M136 100L130 108 128 112" /><Hand x={130} y={113} />
    </>
  ),
  // Der lange Arm legt die zweite Pik Dame an ihren Platz.
  geplant: () => (
    <>
      <g transform="translate(140 62) rotate(5)"><rect x="-44" y="-44" width="96" height="80" rx="4" fill="#2f6fb0" stroke={INK} strokeWidth="4" /><path d="M-44 -24H52M-44 -4H52M-44 16H52M-24 -44V36M-4 -44V36M16 -44V36M36 -44V36" stroke="#6da3d8" strokeWidth="1.5" /><Txt x={-28} y={-20} s={20} c="#fff">1.</Txt><Txt x={-28} y={6} s={20} c="#fff">2.</Txt><At x={-4} y={-27} s={0.24}><F d={SPADE} c="#fff" /></At><At x={-4} y={-1} s={0.24}><F d={SPADE} c="#fff" /></At><path d="M12 -1H28M22 -7L29 -1 22 5" fill="none" stroke="#ffd21f" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /><Txt x={4} y={30} s={17} c="#ffd21f">BONN</Txt></g>
      <Limb d="M40 128L34 170" c="#d5404c" /><Limb d="M60 128L66 170" c="#d5404c" /><Schuh x={30} y={174} left c={INK} /><Schuh x={70} y={174} c={INK} />
      <Limb d="M22 94L8 108 18 124" /><Hand x={19} y={125} />
      <Figur x={50} y={90} r={-4} s={0.84} dame look="frech" />
      <FaceCard x={124} y={158} r={-12} s={0.46} d={SPADE} c={INK} t="D" /><FaceCard x={158} y={156} r={10} s={0.46} d={SPADE} c={INK} t="D" />
      <Limb d="M78 92C100 92 86 128 108 124C132 120 112 98 138 100C166 102 200 104 192 128C188 140 180 142 172 146" /><Hand x={170} y={147} />
    </>
  ),
  gottgleich: () => (
    <>
      <Light />
      <Laurel />
      <F d="M118 6L62 104H94L78 188 146 80H108Z" c={INK} />
      <F d="M114 18L72 98H102L88 166 134 86H100Z" c="#ffd84a" />
      <F d="M114 18L100 86H134L88 166 102 98 88 98Z" c="#f0a41c" />
    </>
  ),

  // Der Skat bleibt verschlossen
  handarbeit: () => (
    <>
      <Back x={76} y={94} r={-9} s={1.18} />
      <Back x={126} y={96} r={9} s={1.18} />
      <path d="M78 116V96A22 22 0 0 1 122 96V116" fill="none" stroke={INK} strokeWidth="17" /><path d="M78 116V96A22 22 0 0 1 122 96V116" fill="none" stroke="#cfd8e0" strokeWidth="10" />
      <rect x="62" y="112" width="76" height="60" rx="10" fill={GOLD} stroke={INK} strokeWidth="4" /><path d="M100 114H128A8 8 0 0 1 136 122V162A8 8 0 0 1 128 170H100Z" fill={DARK_GOLD} />
      <O x={100} y={136} r={9} c={INK} /><F d="M96 138H104L108 158H92Z" c={INK} />
    </>
  ),

  // Vorhang auf für das offene Blatt
  ouvertuere: () => (
    <>
      <F d="M22 26H178V172H22Z" c="#3a0f24" /><F d="M88 26H112L160 172H40Z" c="#ffe9a0" o={0.45} />
      <FanCards x={100} y={100} s={0.8} cards={NULLCARDS} />
      <Both><F d="M16 26H64C58 74 46 116 26 134L34 172H16Z" c="#c9342f" /><F d="M30 26H42C40 76 34 112 22 130V60Z" c="#8f1f24" /><F d="M52 26H58C52 74 42 112 28 130C40 98 48 66 52 26Z" c="#e65a4e" /><F d="M14 126L34 130 32 140 14 138Z" c={GOLD} /></Both>
      <F d="M10 18H190V34H10Z" c={GOLD} /><F d="M10 28H190V34H10Z" c={DARK_GOLD} /><F d="M14 168H186V180H14Z" c={GOLD} />
    </>
  ),

  // Chips: Der Stapel wächst mit der Stufe.
  'hoch-gepokert': (level) => {
    const RED = ['#e04a3f', '#a92b26'] as const;
    const BLUE = ['#3f86dc', '#28599a'] as const;
    const BLACK = ['#4a525e', '#1d2127'] as const;
    const GREEN = ['#43a35a', '#2a6d3b'] as const;
    // Je Stapel: Mitte, Boden, Anzahl, Farbe. Hintere Stapel zuerst.
    const stacks = ([
      [[100, 160, 2, RED]],
      [[66, 156, 4, RED], [134, 160, 2, BLUE]],
      [[56, 150, 7, RED], [142, 150, 5, BLUE], [100, 172, 2, BLACK]],
      [[54, 146, 11, RED], [142, 146, 8, BLUE], [100, 172, 4, BLACK]],
      [[100, 138, 14, GREEN], [42, 150, 12, RED], [158, 150, 10, BLUE], [100, 176, 5, BLACK]],
    ] as const)[level]!;
    const step = [17, 17, 15, 12.5, 11.5][level]!;
    return stacks.flatMap(([x, floor, n, [top, side]]) =>
      range(n).map((i) => {
        // Hohe Stapel wackeln ein wenig.
        const cx = x + (level > 1 ? 2.5 * Math.sin(i * 1.9 + x) : 0);
        const y = floor - i * step;
        return (
          <g key={`${x}:${floor}:${i}`}>
            <path d={`M${cx - 34} ${y - step + 5}V${y}A34 13 0 0 0 ${cx + 34} ${y}V${y - step + 5}Z`} fill={side} />
            <path d={`M${cx - 14} ${y + 11}v${5 - step}M${cx + 14} ${y + 11}v${5 - step}`} stroke={PAPER} strokeWidth="9" />
            <ellipse cx={cx} cy={y - step + 5} rx="34" ry="13" fill={top} />
            <ellipse cx={cx} cy={y - step + 5} rx="22" ry="8" fill="none" stroke={PAPER} strokeWidth="3.5" strokeDasharray="8 5" />
          </g>
        );
      }),
    );
  },

  // Geschliffener Edelstein, der mit der Stufe wächst.
  grandios: (level) => (
    <At x={100} y={100} s={level < 3 ? 0.72 : level === 3 ? 0.92 : 1.12}>
      <F d="M54 40H146L182 86 100 180 18 86Z" c="#3aa7d8" />
      <F d="M54 40L62 86H18Z" c="#8fe0fa" />
      <F d="M54 40H100L62 86Z" c="#d4f6ff" />
      <F d="M100 40L138 86H62Z" c="#7ad3f3" />
      <F d="M100 40H146L138 86Z" c="#a9e8fb" />
      <F d="M146 40L182 86H138Z" c="#4db3df" />
      <F d="M18 86H62L100 180Z" c="#5cc4ec" />
      <F d="M62 86H138L100 180Z" c="#a4e6fb" />
      <F d="M100 86H138L100 180Z" c="#6fcdf0" />
      <F d="M138 86H182L100 180Z" c="#2386b5" />
      <Star x={160} y={34} r={15} c="#fff" />
      <Star x={36} y={138} r={11} c="#fff" />
      {level > 2 && <Star x={34} y={42} r={12} c="#fff" />}
      {level > 3 && <Star x={168} y={136} r={14} c="#fff" />}
    </At>
  ),

  // Schere mit Faden.
  schneiderlehre: () => (
    <>
      <L d="M20 158C60 190 66 132 100 164C132 194 146 146 182 166" c="#d0312d" w={5} />
      <F d="M100 104L58 16C44 34 52 60 90 112Z" c="#e6ecf1" />
      <F d="M100 104L58 16C64 48 78 82 90 112Z" c="#a3aeb9" />
      <F d="M100 104L142 16C156 34 148 60 110 112Z" c="#c9d2db" />
      <F d="M100 104L142 16C136 48 122 82 110 112Z" c="#8b97a3" />
      <L d="M100 100L78 128M100 100L122 128" c="#8b97a3" w={11} />
      <O x={64} y={146} r={21} line="#d07a1d" w={11} />
      <O x={136} y={146} r={21} line="#a85a10" w={11} />
      <O x={100} y={102} r={7} c={INK} />
      <O x={100} y={102} r={3.5} c={GOLD} />
    </>
  ),

  // Teufelchen mit verrutschtem Heiligenschein.
  blasphemie: () => (
    <>
      <Both>
        <F d="M36 26C28 54 38 76 60 84L76 62C56 58 42 46 36 26Z" c={PAPER} />
        <F d="M100 50C62 50 42 76 44 108C46 144 72 164 100 186Z" c="#d6372e" />
        <F d="M44 108C46 144 72 164 100 186V160C76 152 54 136 44 108Z" c="#a8211d" />
        <F d="M44 100L18 84 34 126 48 124Z" c="#b92a24" />
        <F d="M58 92L90 106 86 116C72 118 62 108 58 92Z" c={INK} />
        <F d="M68 101L82 108 78 112Z" c="#ffd84a" />
        <F d="M100 136C86 136 74 132 66 126C70 146 84 154 100 154Z" c={INK} />
        <F d="M74 131L82 134 78 142ZM90 136H98L94 143Z" c={PAPER} />
        <F d="M100 162L92 160 100 192Z" c={INK} />
      </Both>
      <ellipse cx="112" cy="26" rx="46" ry="13" transform="rotate(14 112 26)" fill="none" stroke={DARK_GOLD} strokeWidth="11" />
      <ellipse cx="112" cy="26" rx="46" ry="13" transform="rotate(14 112 26)" fill="none" stroke="#ffe27a" strokeWidth="6" />
    </>
  ),

  // Besiegter Roboter.
  superhuman: () => (
    <>
      <L d="M100 48V26" c="#7d8893" w={7} />
      <O x={100} y={20} r={10} c="#e23b2e" />
      <Both>
        <F d="M22 84H40V130H22Z" c="#59636e" />
        <F d="M100 46H50C42 46 38 52 38 60V142C38 154 44 160 54 160H100Z" c="#c3ced8" />
        <F d="M38 124V142C38 154 44 160 54 160H100V144C72 146 50 140 38 124Z" c="#93a0ad" />
        <F d="M100 66H58C52 66 50 70 50 76V108C50 114 54 118 60 118H100Z" c="#16222e" />
        <L d="M66 80L86 104M86 80L66 104" c="#ff5b4a" w={7} />
        <F d="M76 160H100V184H64Z" c="#59636e" />
      </Both>
      <L d="M72 142L82 134 92 142 102 134 112 142 122 134 130 140" c="#16222e" w={5} />
      <F d="M124 40L112 66 126 74 114 98 142 66 128 60 138 40Z" c="#ffd84a" />
    </>
  ),

  // Bier für den Stammgast, je Stufe ein Krug mehr.
  stammgast: (level) =>
    ([[[100, 100, 1]], [[100, 100, 1]], [[58, 96, 0.7], [138, 110, 0.7]], [[100, 66, 0.6], [50, 124, 0.6], [146, 124, 0.6]], [[66, 48, 0.54], [130, 48, 0.54], [32, 128, 0.58], [98, 134, 0.58], [164, 128, 0.58]]] as const)[level]!.map(([x, y, k]) => <At key={`${x}:${y}`} x={x} y={y} s={k}><Mug /></At>),

  // Der Freundeskreis wächst: drei, fünf, sieben.
  gesellschaft: (level) => {
    const friend = (shirt: string, dark: string, hair: string) => (
      <>
        <F d="M100 100C62 100 46 126 44 176H156C154 126 138 100 100 100Z" c={shirt} />
        <F d="M100 100C138 100 154 126 156 176H100Z" c={dark} />
        <O x={100} y={62} r={33} c="#f3c9a0" />
        <F d="M100 29A33 33 0 0 1 100 95Z" c="#d9a477" />
        <F d="M66 62C62 34 80 22 102 24C126 24 138 40 134 62C124 48 108 44 92 48C82 50 72 54 66 62Z" c={hair} />
      </>
    );
    return (
      <>
        {level > 3 && <At x={66} y={42} s={0.56}>{friend('#c583ff', '#8a43cf', '#e0b04a')}</At>}
        {level > 3 && <At x={134} y={42} s={0.56}>{friend('#e8861e', '#a85a10', '#2d1a10')}</At>}
        {level > 2 && <At x={22} y={64} s={0.62}>{friend('#f2b632', '#b9780f', '#7a3f1d')}</At>}
        {level > 2 && <At x={178} y={64} s={0.62}>{friend('#e2738f', '#a8455f', '#5a2c12')}</At>}
        <At x={46} y={104} s={0.78}>{friend('#3f86dc', '#28599a', '#6b3d16')}</At>
        <At x={154} y={104} s={0.78}>{friend('#4ba356', '#2f7139', '#d8a13a')}</At>
        <At x={100} y={116}>{friend('#d6453a', '#a02c25', '#2d1a10')}</At>
      </>
    );
  },

  // Mit jeder Stufe ein höherer Berg.
  'von-unten': (level) => PEAKS[Math.max(0, level - 1)]!(),

  // Der Vogel aus der Asche, mit ausgebreiteten Schwingen vor der Sonne.
  phoenix: (level) => (
    <At x={100} y={96} s={1.2}>
      <O x={100} y={84} r={62} c="#ffd34d" o={0.35} />
      <O x={100} y={84} r={46} c="#ffe9a0" o={0.5} />
      {/* Schweif */}
      {([[-34, 78, '#c92f12'], [34, 78, '#a82410'], [-18, 92, '#f0641e'], [18, 92, '#d9500f'], [0, 100, '#ffa531']] as const).map(([r, len, c]) => (
        <g key={r} transform={`translate(100 118) rotate(${r})`}>
          <path d={`M-5 0C-16 ${len * 0.4} 12 ${len * 0.55} 0 ${len}C14 ${len * 0.6} 6 ${len * 0.3} 5 0Z`} fill={c} />
          <O x={1} y={len * 0.8} r={6} c="#ffe27a" />
          <O x={1} y={len * 0.8} r={2.8} c="#c92f12" />
        </g>
      ))}
      <Both>
        {/* Schwungfedern in drei Lagen, von außen nach innen */}
        {range(9).map((i) => <Feather key={i} x={24 + i * 7.6} y={50 + i * 6.4} r={-8 - i * 15} len={70 - i * 3.4} w={9} c={i % 2 ? '#c92f12' : '#dd4215'} />)}
        {range(8).map((i) => <Feather key={i} x={29 + i * 7.6} y={52 + i * 5.8} r={-6 - i * 15} len={48 - i * 2} w={8} c={i % 2 ? '#f0641e' : '#ff7f2a'} />)}
        {range(7).map((i) => <Feather key={i} x={34 + i * 7.8} y={54 + i * 5.2} r={-4 - i * 16} len={28 - i} w={7} c={i % 2 ? '#ffa531' : '#ffc24a'} />)}
        <path d="M22 50C30 42 40 46 48 56C60 66 76 70 94 78L90 98C70 92 52 84 40 70C34 62 28 56 22 50Z" fill="#ffe27a" />
      </Both>
      {/* Körper und Hals */}
      <path d="M100 50C88 56 88 70 86 84C80 104 88 122 100 134C112 122 120 104 114 84C112 70 112 56 100 50Z" fill="#e8481a" />
      <path d="M100 50C112 56 112 70 114 84C120 104 112 122 100 134Z" fill="#b92f10" />
      {range(3).map((i) => <L key={i} d={`M92 ${84 + i * 13}L100 ${90 + i * 13} 108 ${84 + i * 13}`} c="#ffc24a" w={3.5} />)}
      <PhoenixHead scream={level === 4} />
    </At>
  ),

  // Kristallkugel.
  hellseher: () => (
    <>
      <F d="M56 150H144L160 184H40Z" c="#7a4a24" />
      <F d="M100 150H144L160 184H100Z" c="#56321a" />
      <F d="M50 146H150V158H50Z" c={GOLD} />
      <O x={100} y={88} r={66} c="#7b5bd0" />
      <F d="M100 22A66 66 0 0 1 100 154C130 130 136 60 100 22Z" c="#5638a8" />
      <F d="M44 104C64 84 84 120 106 102C126 86 142 104 156 98C150 130 128 154 100 154C72 154 50 134 44 104Z" c="#b79cf5" o={0.75} />
      <F d="M54 90C74 60 126 60 146 90C126 118 74 118 54 90Z" c={PAPER} />
      <O x={100} y={90} r={19} c="#2f8fb8" />
      <O x={100} y={90} r={9} c={INK} />
      <O x={94} y={83} r={4.5} c="#fff" />
      <L d="M56 62C62 50 72 42 84 38" c="#fff" w={7} />
    </>
  ),

  // Eulen vor dem Mond, je Stufe eine mehr.
  nachteule: (level) => (
    <>
      <O x={100} y={96} r={84} c="#f7e7a6" />
      <O x={52} y={56} r={9} c="#e5cf80" />
      <O x={158} y={120} r={7} c="#e5cf80" />
      <L d="M10 188H190" c="#53341d" w={8} />
      {([[[100, 1]], [[60, 0.72], [142, 0.6]], [[34, 0.56], [168, 0.56], [100, 0.78]]] as const)[Math.max(0, level - 2)]!.map(([x, k]) => <At key={x} x={x} y={186 - 86 * k} s={k}><Owl /></At>)}
    </>
  ),

  // Zuschauer am Zaun, je Stufe einer mehr.
  zaungast: (level) => (
    <>
      {(level === 0 ? [[100, 1]] : level === 1 ? [[56, 0.8], [144, 0.8]] : [[38, 0.64], [162, 0.64], [100, 0.9]]).map(([x, k]) => <At key={x} x={x!} y={120 - 20 * k!} s={k}><Peeker /></At>)}
      <F d="M10 118H190V130H10ZM10 158H190V170H10Z" c="#a7713b" />
      {range(5).map((i) => (
        <g key={i} transform={`translate(${i * 36} 0)`}>
          <F d="M12 108L28 90 44 108V190H12Z" c="#d9a05e" />
          <F d="M28 90L44 108V190H28Z" c="#b97e40" />
        </g>
      ))}
      {level === 0 && [62, 138].map((x) => <F key={x} d={`M${x - 14} 104C${x - 14} 92 ${x + 14} 92 ${x + 14} 104V116H${x - 14}Z`} c="#ffdcb8" />)}
    </>
  ),

  // Die erreichte Zahl im Kranz, je Stufe ein Stern mehr.
  hundert: (level) => {
    const text = ['100', '500', '1000', '2500', '5000'][level]!;
    const size = text.length > 3 ? 56 : 70;
    return (
      <>
        <Laurel />
        <text x="100" y="118" textAnchor="middle" fontSize={size} fill={INK} stroke={INK} strokeWidth="9" strokeLinejoin="round">{text}</text>
        <text x="100" y="118" textAnchor="middle" fontSize={size} fill="#ffe27a">{text}</text>
        {range(level + 1).map((i) => {
          const off = i - level / 2;
          return <Star key={i} x={100 + off * 25} y={36 + off * off * 5} r={level ? 12 : 17} />;
        })}
        <Star x={100} y={146} r={10} />
      </>
    );
  },

  // Pokal vor der aufgehenden Sonne.
  tagessieger: () => (
    <>
      {range(12).map((i) => <g key={i} transform={`rotate(${i * 30} 100 92)`}><F d="M92 30L100 0 108 30Z" c="#ffb52e" /></g>)}
      <O x={100} y={92} r={62} c="#ffd84a" />
      <path d="M58 56H36C34 88 48 100 68 104M142 56H164C166 88 152 100 132 104" fill="none" stroke="#a9690a" strokeWidth="9" />
      <F d="M54 44H146C148 96 132 122 108 128V152H92V128C68 122 52 96 54 44Z" c="#e59a1c" />
      <F d="M100 44H146C148 96 132 122 108 128V152H100Z" c="#b9700f" />
      <F d="M66 152H134V168H66ZM56 168H144V186H56Z" c="#5a2f12" />
      <F d="M92 72L104 60H110V108H98V78L92 82Z" c="#fff6d8" />
    </>
  ),

  // Stellt sich vor und lüftet den Hut.
  gestatten: () => (
    <>
      <F d="M22 194C22 156 48 142 84 138H116C152 142 178 156 178 194Z" c="#2f5f9e" />
      <F d="M100 138H116C152 142 178 156 178 194H100Z" c="#224877" />
      <F d="M78 138L100 180 122 138Z" c={PAPER} />
      <F d="M84 112H116V140L100 152 84 140Z" c="#e8b48a" />
      <F d="M100 150L78 138V164ZM100 150L122 138V164Z" c="#d0312d" />
      <O x={100} y={150} r={6} c="#972a20" />
      <O x={64} y={92} r={9} c="#e8b48a" />
      <O x={136} y={92} r={9} c="#e8b48a" />
      <F d="M64 84C64 54 136 54 136 84C136 112 122 130 100 130C78 130 64 112 64 84Z" c="#ffd3ab" />
      <F d="M62 88C58 50 84 46 100 48C118 44 142 52 138 88C132 78 130 70 122 66C108 72 84 72 74 66C68 72 66 80 62 88Z" c="#5a2f12" />
      <L d="M78 84Q84 78 90 84M110 84Q116 78 122 84" c={INK} w={5} />
      <F d="M100 100C92 94 78 98 72 108C82 114 94 112 100 107C106 112 118 114 128 108C122 98 108 94 100 100Z" c="#5a2f12" />
      <L d="M92 117Q100 123 108 117" c="#972a20" w={4} />
      <L d="M164 164L178 112 164 62" c="#16335a" w={28} />
      <L d="M164 164L178 112 164 62" c="#2f5f9e" w={23} />
      <g transform="translate(118 34) rotate(16)">
        <F d="M-34 6L-30 -46H30L34 6Z" c={INK} />
        <F d="M4 6V-46H30L34 6Z" c="#3a2a24" />
        <F d="M-34 6L-33 -10H33L34 6Z" c="#d0312d" />
        <rect x="-56" y="2" width="112" height="13" rx="6.5" fill={INK} />
      </g>
      <O x={164} y={56} r={14} c="#ffd3ab" />
      <L d="M155 50L166 47M154 58L166 56" c="#e8b48a" w={3} />
    </>
  ),

  // Leere Geldbörse, je Stufe eine Motte mehr.
  'armer-schlucker': (level) => (
    <>
      <F d="M40 92C14 120 14 178 60 186H140C186 178 186 120 160 92Z" c="#9a6233" />
      <F d="M100 92H160C186 120 186 178 140 186H100Z" c="#74451f" />
      <F d="M40 92C60 76 140 76 160 92C140 106 60 106 40 92Z" c="#2a150a" />
      <path d="M38 92C60 74 140 74 162 92" fill="none" stroke={GOLD} strokeWidth="9" strokeLinecap="round" />
      <path d="M38 92C60 110 140 110 162 92" fill="none" stroke={DARK_GOLD} strokeWidth="7" strokeLinecap="round" />
      <O x={92} y={74} r={9} c={GOLD} />
      <O x={108} y={74} r={9} c={DARK_GOLD} />
      <F d="M104 124L144 118 150 156 110 162Z" c="#c98b4a" />
      <path d="M104 124L144 118 150 156 110 162Z" fill="none" stroke={PAPER} strokeWidth="3" strokeDasharray="6 5" />
      {([[134, 32, 24, 1], [48, 34, -28, 0.8], [94, -16, -4, 0.6]] as const).slice(0, Math.max(1, level)).map(([x, y, r, k]) => <g key={r} transform={`translate(${x} ${y}) rotate(${r}) scale(${k}) translate(-100 -40)`}><Moth /></g>)}
    </>
  ),

  // Haarscharf vorbei, und das immer öfter.
  'knapp-daneben': (level) => (
    <>
      <At x={84} y={108} s={0.86}><Target /></At>
      {([[152, 92, 0], [134, 164, 64], [30, 58, -96]] as const).slice(0, Math.max(1, level)).map(([x, y, r]) => (
        <At key={r} x={x} y={y} s={r ? 0.72 : 0.92} r={r}>
          <Arrow />
          <L d="M88 92L78 88M92 110L84 118M106 114L106 124" c="#ffe27a" w={5} />
        </At>
      ))}
    </>
  ),

  ...DOG_MOTIFS,
};
