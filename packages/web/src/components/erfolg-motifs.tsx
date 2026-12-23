import type { ReactNode } from 'react';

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

const ABSAGEN = ['Keine 90', 'Keine 60', 'Keine 30', 'Schwarz!', 'Schwarz-Solo'];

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

/** Motive, die auch auf „legendär“ ihre Farben behalten: Feuer und Eis. */
export const NATURAL: ReadonlySet<string> = new Set(['lauf', 'eiskalt', 'phoenix']);
/** Motive mit eigenen Schwingen: Der Rahmen bekommt dann weder Flügel noch Krone. */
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

  // Der Kreuz Bube mit Federhut.
  karlchen: () => (
    <>
      <F d="M138 62C150 28 172 14 186 16C186 40 170 62 144 74Z" c="#e4573d" />
      <L d="M142 70C152 46 166 30 180 22" c="#a5321f" w={3} />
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

  // Ein Mikrofon im Scheinwerferlicht.
  solist: () => (
    <>
      <F d="M100 -4L44 178H156Z" c="#fff3b8" o={0.28} />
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

  // Weit aufgerissener Mund.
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

  // Glücksschwein mit Kleeblatt.
  schwein: () => (
    <>
      <Both>
        <F d="M30 26C28 56 36 74 50 82L84 48C68 34 48 26 30 26Z" c="#e88a9b" />
        <F d="M40 38C40 56 46 66 54 72L74 50C64 42 52 38 40 38Z" c="#b9536a" />
        <F d="M100 36C58 36 28 66 28 108C28 150 60 178 100 178Z" c="#f7aebb" />
        <F d="M28 108C28 150 60 178 100 178V150C70 150 44 136 28 108Z" c="#ec8fa1" />
        <O x={68} y={92} r={8} c={INK} />
        <O x={65} y={89} r={2.6} c="#fff" />
        <F d="M100 102C76 102 62 114 62 130C62 146 78 156 100 156Z" c="#e27389" />
        <F d="M82 118C88 118 91 124 91 130C91 137 88 142 83 142C78 142 76 136 76 130C76 124 78 118 82 118Z" c="#8c2f45" />
      </Both>
      <At x={138} y={44} s={0.42}>
        {range(4).map((i) => <g key={i} transform={`rotate(${i * 90 + 20} 100 100)`}><F d="M100 100C70 84 66 40 88 38C96 38 100 46 100 50C100 46 104 38 112 38C134 40 130 84 100 100Z" c={i % 2 ? '#3f9142' : '#5cb85a'} /></g>)}
      </At>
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

  // Alle vier Farben.
  solosammler: () => (
    <At x={100} y={100} s={0.88}>
      {([[CLUB, 58, 60, '#2b3038', '#2b3038'], [SPADE, 142, 60, '#2b3038', ''], [HEART, 58, 142, '#d0312d', ''], [DIAMOND, 142, 142, '#d0312d', '']] as const).map(([d, x, y, c]) => (
        <g key={d}>
          <rect x={x - 37} y={y - 37} width="74" height="74" rx="10" fill={x < 100 === y < 100 ? PAPER : '#e2d5c4'} stroke={GOLD} strokeWidth="4" />
          <At x={x} y={y + 1} s={0.58}><F d={d} c={c} /></At>
        </g>
      ))}
    </At>
  ),

  // Kochmütze über Messer und Löffel.
  // Servierglocke
  meisterkoch: () => (
    <>
      <Steam x={44} y={64} s={0.8} /><Steam x={156} y={64} s={0.8} />
      <O x={100} y={42} r={10} c={GOLD} /><F d="M24 140C24 86 58 52 100 52C142 52 176 86 176 140Z" c="#dfe6ec" /><F d="M100 52C142 52 176 86 176 140H100Z" c="#aab6c2" />
      <L d="M44 124C48 98 60 82 76 74" c="#fff" w={8} /><F d="M12 140H188V152H12Z" c={GOLD} /><F d="M34 152H166L150 168H50Z" c={DARK_GOLD} />
      <At x={112} y={104} s={0.5}><F d={CLUB} c="#2b3038" /></At><Star x={150} y={72} r={14} c="#fff" />
    </>
  ),


  // Ein Tropfen über stillem Wasser, darin zwei Ringe.
  'stille-wasser': () => (
    <At x={100} y={96} s={1.14}>
      <Pool />
      <Jet top={76} />
      <Ring x={89} y={42} r={17} />
      <Ring x={112} y={42} r={17} c="#ffe08a" />
      <Drop x={70} y={90} r={5} />
      <Drop x={131} y={86} r={6} />
      <Drop x={62} y={66} r={4} />
      <Drop x={140} y={62} r={4} />
    </At>
  ),


  // Pfeil genau in der Mitte.
  punktlandung: () => (
    <>
      <Target />
      <At x={100} y={104}><Arrow /></At>
    </>
  ),

  // Blitz mit Götterkranz.
  gottgleich: () => (
    <>
      <Light />
      <Laurel />
      <F d="M118 6L62 104H94L78 188 146 80H108Z" c={INK} />
      <F d="M114 18L72 98H102L88 166 134 86H100Z" c="#ffd84a" />
      <F d="M114 18L100 86H134L88 166 102 98 88 98Z" c="#f0a41c" />
    </>
  ),

  // Erhobene Faust.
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


  // Vorhang auf.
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
    const stack = (x: number, n: number, colors: readonly [string, string]) =>
      range(n).map((i) => {
        const y = 164 - i * 17;
        return (
          <g key={`${x}:${i}`}>
            <path d={`M${x - 34} ${y - 12}V${y}A34 13 0 0 0 ${x + 34} ${y}V${y - 12}Z`} fill={colors[1]} />
            <path d={`M${x - 14} ${y - 1}V${y + 11}M${x + 14} ${y - 1}V${y + 11}`} stroke={PAPER} strokeWidth="9" />
            <ellipse cx={x} cy={y - 12} rx="34" ry="13" fill={colors[0]} />
            <ellipse cx={x} cy={y - 12} rx="22" ry="8" fill="none" stroke={PAPER} strokeWidth="3.5" strokeDasharray="8 5" />
          </g>
        );
      });
    return (
      <g transform={`translate(0 ${(level - 4) * 8})`}>
        {stack(60, 2 + level, ['#e04a3f', '#a92b26'])}
        {stack(142, 1 + level, ['#3f86dc', '#28599a'])}
        {stack(100, 1 + Math.ceil(level / 2), ['#3d434c', '#1d2127']).map((c, i) => <g key={i} transform="translate(0 14)">{c}</g>)}
      </g>
    );
  },

  // Geschliffener Edelstein.
  grandios: () => (
    <>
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
    </>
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

  // Bierkrug für den Stammgast.
  stammgast: () => (
    <>
      <path d="M140 84H158C176 84 178 100 178 116C178 138 164 150 140 150" fill="none" stroke="#c7d3dc" strokeWidth="13" />
      <F d="M44 62H144V166C144 178 136 184 126 184H62C52 184 44 178 44 166Z" c="#f0a92a" />
      <F d="M104 62H144V166C144 178 136 184 126 184H104Z" c="#cc7d12" />
      <F d="M60 86H72V166H60ZM88 86H100V166H88ZM116 86H128V166H116Z" c="#ffd982" />
      <F d="M36 66C24 44 44 30 58 36C64 16 94 14 104 28C120 14 146 24 144 42C164 46 160 72 144 72C142 84 126 84 122 74C114 84 100 82 96 74C92 98 74 98 74 76C60 84 44 80 36 66Z" c="#fffdf8" />
      <F d="M104 28C120 14 146 24 144 42C164 46 160 72 144 72C142 84 126 84 122 74C118 79 112 80 106 79C116 64 114 44 104 28Z" c="#e4dccf" />
    </>
  ),

  // Drei Freunde.
  gesellschaft: () => {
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
        <At x={46} y={104} s={0.78}>{friend('#3f86dc', '#28599a', '#6b3d16')}</At>
        <At x={154} y={104} s={0.78}>{friend('#4ba356', '#2f7139', '#d8a13a')}</At>
        <At x={100} y={116}>{friend('#d6453a', '#a02c25', '#2d1a10')}</At>
      </>
    );
  },

  // Vom Tal auf den Gipfel.
  'von-unten': () => (
    <>
      <L d="M112 48V10" c="#e6ecf1" w={5} />
      <F d="M114 10L150 20 114 32Z" c="#e23b2e" />
      <F d="M112 44L190 172H10L58 100 74 114Z" c="#7d8a98" />
      <F d="M112 44L190 172H118L126 130 106 104Z" c="#566270" />
      <F d="M112 44L138 86 124 80 116 94 104 82 92 90 88 80Z" c="#f7fbff" />
      <F d="M112 44L138 86 124 80 116 94 110 78Z" c="#cddae6" />
      <path d="M36 166C70 168 86 154 66 142C56 134 82 126 96 124C116 120 96 106 106 98" fill="none" stroke="#ffd84a" strokeWidth="6" strokeLinecap="round" strokeDasharray="3 11" />
      <F d="M10 172H190L176 184H24Z" c="#4c9340" />
    </>
  ),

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

  // Eule vor dem Mond.
  nachteule: () => (
    <>
      <O x={100} y={96} r={84} c="#f7e7a6" />
      <O x={52} y={56} r={9} c="#e5cf80" />
      <O x={158} y={120} r={7} c="#e5cf80" />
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
      <L d="M16 188H184" c="#53341d" w={8} />
    </>
  ),

  // Jemand schaut über den Zaun.
  zaungast: () => (
    <>
      <Both>
        <F d="M100 24C66 24 52 46 52 78V120H100Z" c="#f3c9a0" />
        <F d="M50 74C46 34 70 14 100 14V44C78 42 62 52 50 74Z" c="#7a3f1d" />
        <O x={80} y={74} r={13} c="#fff" />
        <O x={83} y={77} r={6.5} c={INK} />
        <L d="M66 56C72 50 82 50 90 54" c="#5a2c12" w={5} />
      </Both>
      <F d="M94 82H106L104 98H96Z" c="#d9a477" />
      <F d="M10 118H190V130H10ZM10 158H190V170H10Z" c="#a7713b" />
      {range(5).map((i) => (
        <g key={i} transform={`translate(${i * 36} 0)`}>
          <F d="M12 108L28 90 44 108V190H12Z" c="#d9a05e" />
          <F d="M28 90L44 108V190H28Z" c="#b97e40" />
        </g>
      ))}
      {[62, 138].map((x) => <F key={x} d={`M${x - 14} 104C${x - 14} 92 ${x + 14} 92 ${x + 14} 104V116H${x - 14}Z`} c="#ffdcb8" />)}
    </>
  ),

  // Hundert im Kranz.
  hundert: () => (
    <>
      <Laurel />
      <text x="100" y="118" textAnchor="middle" fontSize="70" fill={INK} stroke={INK} strokeWidth="9" strokeLinejoin="round">100</text>
      <text x="100" y="118" textAnchor="middle" fontSize="70" fill="#ffe27a">100</text>
      <Star x={100} y={38} r={17} />
      <Star x={100} y={146} r={10} />
    </>
  ),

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

  // Leere Geldbörse mit Motte.
  'armer-schlucker': () => (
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
      <g transform="translate(34 -8) rotate(24 100 40)">
        <Both>
          <F d="M98 44C80 14 50 14 48 30C48 46 76 54 98 52Z" c="#e7dcc4" />
          <F d="M98 52C80 52 62 60 66 70C74 78 92 66 98 58Z" c="#c9b890" />
          <O x={66} y={33} r={5} c="#8a7448" />
        </Both>
        <L d="M100 38V62" c="#5a4726" w={7} />
        <L d="M99 36L90 20M101 36L110 20" c="#5a4726" w={3} />
      </g>
    </>
  ),

  // Haarscharf vorbei.
  'knapp-daneben': () => (
    <>
      <At x={84} y={108} s={0.86}><Target /></At>
      <At x={152} y={92} s={0.92}>
        <Arrow />
        <L d="M88 92L78 88M92 110L84 118M106 114L106 124" c="#ffe27a" w={5} />
      </At>
    </>
  ),
};
