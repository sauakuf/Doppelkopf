/**
 * Zeichnet die Spielfiguren (`figure.ts`) auf eine Zeichenfläche: fürs Siegertreppchen und zum Auswählen im Profil.
 * Alle stehen mit den Füßen auf y = 0 und sind rund 100 Einheiten hoch (oben ist negativ), Mitte bei x = 0.
 */
import { type Animal, type Face, type Figure, type FigureSuit, type Mood } from './figure';

type G = CanvasRenderingContext2D;

const CREAM = '#f3ead7';
const PAPER = '#fff8ea';
const INK = '#20150f';
const RED = '#d0312d';
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

const paths = new Map<string, Path2D>();
const path = (d: string): Path2D => {
  let p = paths.get(d);
  if (!p) paths.set(d, (p = new Path2D(d)));
  return p;
};
/** Ellipse als Pfad, um `rot` Grad gedreht. */
const E = (x: number, y: number, rx: number, ry = rx, rot = 0): string => {
  const c = Math.cos((rot * Math.PI) / 180) * rx;
  const s = Math.sin((rot * Math.PI) / 180) * rx;
  return `M${x - c} ${y - s}A${rx} ${ry} ${rot} 1 0 ${x + c} ${y + s}A${rx} ${ry} ${rot} 1 0 ${x - c} ${y - s}Z`;
};

/** Zeichnet jede Figur zweimal: erst nur den hellen Rand um alles, dann die Figur selbst. */
class Pen {
  constructor(
    readonly g: G,
    private halo: boolean,
    readonly lift: number,
    readonly mood: Mood,
  ) {}

  /** Fläche mit dunkler Kontur. */
  fill(d: string, color: string, line = 2.6): void {
    const { g } = this;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.strokeStyle = this.halo ? CREAM : INK;
    g.lineWidth = this.halo ? line + 5 : line;
    g.stroke(path(d));
    if (this.halo) return;
    g.fillStyle = color;
    g.fill(path(d));
  }

  /** Dicke Linie mit Kontur: Arme, Beine, Schwänze. */
  limb(d: string, color: string, width: number): void {
    const { g } = this;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.strokeStyle = this.halo ? CREAM : INK;
    g.lineWidth = width + (this.halo ? 7.6 : 2.6);
    g.stroke(path(d));
    if (this.halo) return;
    g.strokeStyle = color;
    g.lineWidth = width - 2.6;
    g.stroke(path(d));
  }

  /** Fläche ohne Kontur, innerhalb der Figur. */
  spot(d: string, color: string): void {
    if (this.halo) return;
    this.g.fillStyle = color;
    this.g.fill(path(d));
  }

  line(d: string, color = INK, width = 2.6): void {
    if (this.halo) return;
    this.g.lineJoin = 'round';
    this.g.lineCap = 'round';
    this.g.strokeStyle = color;
    this.g.lineWidth = width;
    this.g.stroke(path(d));
  }

  text(s: string, x: number, y: number, size: number, color: string): void {
    if (this.halo) return;
    this.g.fillStyle = color;
    this.g.font = `700 ${size}px Georgia, 'Times New Roman', serif`;
    this.g.textAlign = 'center';
    this.g.textBaseline = 'middle';
    this.g.fillText(s, x, y);
  }

  at(x: number, y: number, rot: number, draw: () => void, sx = 1, sy = sx): void {
    const { g } = this;
    g.save();
    g.translate(x, y);
    g.rotate((rot * Math.PI) / 180);
    g.scale(sx, sy);
    draw();
    g.restore();
  }

  /** Dasselbe rechts und gespiegelt links. */
  both(draw: () => void): void {
    draw();
    this.at(0, 0, 0, draw, -1, 1);
  }
}

// ---------- Gesichter ----------

const happy = (m: Mood) => m === 'jubel' || m === 'froh';

function eyes(p: Pen, x: number, y: number, r: number, brow = INK): void {
  p.both(() => {
    if (p.mood === 'jubel') p.line(`M${x - r * 1.35} ${y + r * 0.7}Q${x} ${y - r * 1.9} ${x + r * 1.35} ${y + r * 0.7}`, brow, 3);
    else {
      p.spot(E(x, y, r + 1.2, r * 1.15 + 1.2), '#fff');
      p.spot(E(x, y, r, r * 1.15), INK);
    }
    if (p.mood === 'traurig') p.line(`M${x - r * 1.2} ${y - r * 2.7}L${x + r * 1.5} ${y - r * 1.6}`, brow, 2.6);
    if (p.mood === 'naja') p.line(`M${x - r * 1.2} ${y - r * 2.3}H${x + r * 1.2}`, brow, 2.4);
  });
  if (p.mood === 'jubel') return;
  for (const s of [-1, 1]) p.spot(E(s * x + r * 0.35, y - r * 0.4, r * 0.38), '#fff');
  if (p.mood === 'traurig') tear(p, x + r * 0.9, y + r * 2.4);
}

function tear(p: Pen, x: number, y: number): void {
  const drop = `M${x} ${y - 5}C${x + 4.5} ${y + 1} ${x + 3.5} ${y + 5} ${x} ${y + 5}C${x - 3.5} ${y + 5} ${x - 4.5} ${y + 1} ${x} ${y - 5}Z`;
  p.line(drop, '#fff', 1.4);
  p.spot(drop, '#4aa9ec');
  p.spot(E(x - 1, y + 1.5, 1.1), '#fff');
}

function mouth(p: Pen, y: number, w: number, color = INK): void {
  if (p.mood === 'jubel') {
    p.fill(`M${-w} ${y}Q0 ${y + w * 0.35} ${w} ${y}Q${w * 0.85} ${y + w * 1.35} 0 ${y + w * 1.35}Q${-w * 0.85} ${y + w * 1.35} ${-w} ${y}Z`, '#7a1622', 2);
    p.spot(E(0, y + w * 0.98, w * 0.48, w * 0.27), '#f08a8a');
  } else if (p.mood === 'froh') p.line(`M${-w * 0.9} ${y}Q0 ${y + w * 1.1} ${w * 0.9} ${y}`, color);
  else if (p.mood === 'naja') p.line(`M${-w * 0.7} ${y + w * 0.35}L${w * 0.7} ${y + w * 0.2}`, color);
  else p.line(`M${-w * 0.8} ${y + w * 0.7}Q0 ${y - w * 0.35} ${w * 0.8} ${y + w * 0.7}`, color);
}

// ---------- Tiere ----------

interface Look {
  fur: string;
  belly?: string;
  /** Hände und Füße. */
  paws?: string;
  /** Hinter allem: Schwanz, Flügel, Panzer. */
  back?: (p: Pen) => void;
  /** Hinter dem Kopf: Ohren, Hörner. */
  ears?: (p: Pen) => void;
  head?: string;
  /** Zeichnung im Gesicht, unter Augen und Schnauze. */
  mask?: (p: Pen) => void;
  /** Schnauze mit Mund. */
  snout: (p: Pen) => void;
  /** Zuletzt, über allem. */
  front?: (p: Pen) => void;
  body?: (p: Pen) => void;
  arms?: 'wing' | 'claw';
  eyes?: [x: number, y: number, r: number];
  /** Farbe der Brauen und lachenden Augen auf dunklem Fell. */
  brow?: string;
  /** Kleiner gezeichnet, damit lange Ohren in die Höhe passen. */
  size?: number;
  feet?: (p: Pen) => void;
}

const BODY = 'M-19 -20C-21 -42 -14 -52 0 -52C14 -52 21 -42 19 -20C18 -8 10 -4 0 -4C-10 -4 -18 -8 -19 -20Z';
const HEAD = E(0, -70, 25, 22);

const roundEars = (outer: string, inner: string, x = 19, y = -88, r = 8.5) => (p: Pen) =>
  p.both(() => {
    p.fill(E(x, y, r), outer);
    p.spot(E(x, y + 0.8, r * 0.5), inner);
  });
const pointEars = (outer: string, inner: string, tip?: string) => (p: Pen) =>
  p.both(() => {
    p.fill('M6 -86L21 -103L25 -76Z', outer);
    p.spot('M12 -86L20 -97L22 -80Z', inner);
    if (tip) p.spot('M16.5 -97L21 -102L22.4 -95Z', tip);
  });
/** Seitlich abstehende Ohren von Kuh, Ziege, Hirschen. */
const sideEars = (outer: string, inner: string, y = -80) => (p: Pen) =>
  p.both(() => {
    p.fill(E(29, y, 11, 6, -18), outer);
    p.spot(E(30, y, 6.5, 3, -18), inner);
  });
const longEars = (outer: string, inner: string, rot: number, len = 17) => (p: Pen) =>
  p.both(() =>
    p.at(11, -86, rot, () => {
      p.fill(E(0, -len + 3, 6.8, len), outer);
      p.spot(E(0, -len + 3, 3.2, len - 5), inner);
    }),
  );

/** Helle Schnauze mit Nase, darunter der Mund. */
const muzzle = (color: string, nose = INK, w = 12, h = 9) => (p: Pen) => {
  p.spot(E(0, -60, w, h), color);
  p.spot(E(0, -65.5, 4.2, 3), nose);
  mouth(p, -60.5, 5.6);
};
/** Breites Maul mit Nüstern. */
const broad = (color: string, dark = INK) => (p: Pen) => {
  p.fill(E(0, -58, 18, 11.5), color, 2.2);
  p.both(() => p.spot(E(7.5, -63, 2.3, 1.7), dark));
  mouth(p, -58, 6);
};
const teeth = (p: Pen, y = -55) => {
  if (happy(p.mood)) p.fill(`M-4 ${y}H4V${y + 6}H-4ZM0 ${y}V${y + 6}`, '#fff', 1.4);
};
const beak = (color: string, w = 8, len = 9) => (p: Pen) => {
  if (p.mood === 'jubel') {
    p.fill(`M${-w * 0.8} -64Q0 -58 ${w * 0.8} -64L0 ${-63 + len + 5}Z`, '#a8262a', 2);
  }
  p.fill(`M${-w} -65Q0 -73 ${w} -65L0 ${p.mood === 'jubel' ? -60 : -65 + len}Z`, color, 2.2);
};
const whiskers = (p: Pen, color = INK) => p.both(() => p.line('M14 -61L27 -64M14 -58L27 -56', color, 1.3));
const birdFeet = (color: string) => (p: Pen) => p.both(() => p.limb('M9 -8V-2M9 -2L3 -1M9 -2L16 -1', color, 4.4));
const swish = (color: string, tip?: string) => (p: Pen) => {
  p.fill('M12 -10C30 -4 44 -14 42 -32C41 -43 32 -46 31 -38C31 -28 26 -23 12 -24Z', color);
  if (tip) p.spot('M41.4 -26C43 -42 33 -45 32 -38C32 -35 31 -31 30 -29C34 -31 38 -30 41.4 -26Z', tip);
};
const antlers = (broadOnes: boolean) => (p: Pen) =>
  p.both(() => {
    if (broadOnes) p.fill('M8 -88C14 -94 20 -90 24 -96L23 -104L30 -98L36 -105L37 -96L46 -99L42 -89C36 -80 22 -80 12 -83Z', '#c9a06a', 2.2);
    else p.limb('M9 -88C15 -92 25 -90 28 -104M18 -91L16 -102M26 -96L36 -98', '#a9774a', 5.4);
  });
const horns = (color: string) => (p: Pen) => p.both(() => p.fill('M8 -90C10 -98 17 -99 19 -105C24 -98 22 -89 16 -85Z', color, 2.2));
const wings = (draw: (p: Pen) => void) => (p: Pen) => p.both(() => p.at(12, -42, mix(18, -16, p.lift), () => draw(p)));

const LOOKS: Record<Animal, Look> = {
  wiesel: { fur: '#b5713a', belly: '#fff3dd', head: E(0, -70, 21, 22), back: (p) => p.limb('M12 -12C30 -8 38 -18 40 -34', '#b5713a', 9), ears: roundEars('#b5713a', '#f0c49a', 15, -89, 7), mask: (p) => p.spot('M-15 -58C-15 -68 15 -68 15 -58C12 -48 -12 -48 -15 -58Z', '#fff3dd'), snout: muzzle('#fff3dd', '#5b2c22') },
  waschbaer: {
    fur: '#8f959c', belly: '#d5d9dc', paws: '#3a3d44',
    back: (p) => { swish('#8f959c')(p); p.line('M24 -21L29 -8M31 -29L41 -20M32 -38L42 -35', '#3a3d44', 5); },
    ears: roundEars('#8f959c', '#3a3d44'),
    mask: (p) => { p.spot('M-24 -76C-14 -86 14 -86 24 -76C24 -84 12 -91 0 -84C-12 -91 -24 -84 -24 -76Z', '#eef0f1'); p.both(() => p.spot('M2 -72C6 -81 20 -81 24.4 -70C20 -62 8 -61 2 -72Z', '#33363c')); },
    snout: muzzle('#eef0f1'), brow: '#fff',
  },
  flamingo: {
    fur: '#f48fb1', arms: 'wing',
    feet: (p) => { p.limb('M-3 -26V-2H-10', '#e0607f', 4.6); p.limb('M5 -26L17 -16L5 -9', '#e0607f', 4.6); },
    body: (p) => { p.fill(E(0, -36, 22, 15), '#f48fb1'); p.limb('M4 -44C18 -56 -14 -62 0 -78', '#f48fb1', 11); },
    head: E(0, -82, 15, 14), eyes: [6.5, -85, 2.7],
    snout: (p) => { if (p.mood === 'jubel') p.fill('M-5 -76L0 -61L6 -74Z', '#a8262a', 2); p.fill('M-8 -78Q0 -86 8 -78C8 -71 5 -68 1 -66C1 -71 -6 -72 -8 -78Z', '#fff3ea', 2.2); p.spot('M7.4 -75C7 -71 4 -68 1 -66C1 -69 0 -71 -1 -72Z', INK); },
  },
  fuchs: {
    fur: '#e8792b', belly: '#fff3e2', paws: '#4a2a1c', back: swish('#e8792b', '#fff3e2'), ears: pointEars('#e8792b', '#4a2a1c'),
    head: 'M0 -92C15 -92 27 -84 27 -71C27 -62 14 -49 0 -49C-14 -49 -27 -62 -27 -71C-27 -84 -15 -92 0 -92Z',
    mask: (p) => p.both(() => p.spot('M0 -50C-1 -58 3 -66 12 -66C18 -66 23 -66 26 -69C24 -60 12 -50 0 -50Z', '#fff3e2')), snout: (p) => { p.spot(E(0, -64, 4.4, 3.2), INK); mouth(p, -59.5, 5.4); },
  },
  pinguin: { fur: '#2e3947', belly: '#fff', paws: '#f2a03d', arms: 'wing', feet: (p) => p.both(() => p.fill(E(10, -3.5, 9.5, 4.5), '#f2a03d')), body: (p) => { p.fill(BODY, '#2e3947'); p.spot(E(0, -25, 13.5, 20), '#fff'); }, mask: (p) => p.both(() => p.spot(E(8.5, -68, 11, 13), '#fff')), snout: beak('#f2a03d') },
  krabbe: {
    fur: '#e2483a', arms: 'claw',
    feet: (p) => p.both(() => { p.limb('M22 -22L37 -18L40 -3', '#c9382c', 6); p.limb('M16 -16L28 -11L29 -2', '#c9382c', 6); p.limb('M8 -14L15 -7L15 -2', '#c9382c', 6); }),
    body: (p) => { p.both(() => p.limb('M10 -48V-72', '#e2483a', 6)); p.fill('M-33 -36C-30 -56 -14 -60 0 -60C14 -60 30 -56 33 -36C28 -18 14 -14 0 -14C-14 -14 -28 -18 -33 -36Z', '#e2483a'); p.both(() => p.spot(E(21, -47, 3, 2), '#f58a72')); },
    head: '', eyes: [10, -75, 3.4],
    mask: (p) => p.both(() => p.fill(E(10, -75, 7.6), '#fff')), snout: (p) => mouth(p, -40, 9),
  },
  maulwurf: { fur: '#4c4a5a', belly: '#6d6a7e', paws: '#f2a9a0', eyes: [9, -76, 2.4], brow: '#fff', snout: (p) => { p.fill(E(0, -62, 11, 8.5), '#f2a9a0', 2.2); p.spot(E(0, -66, 4.6, 3.4), '#c9566a'); mouth(p, -60.5, 5); whiskers(p, '#c9c6d8'); } },
  libelle: {
    fur: '#2f9fb0', size: 0.9,
    back: wings((p) => { p.fill(E(21, -14, 25, 7.5, -24), '#cdeff5'); p.fill(E(20, 6, 22, 6.5, 10), '#cdeff5'); p.line('M4 -6L38 -21M4 3L36 9', '#7cc4d2', 1.4); }),
    body: (p) => { p.fill('M-12 -42C-12 -54 12 -54 12 -42C12 -26 7 -8 0 -4C-7 -8 -12 -26 -12 -42Z', '#2f9fb0'); p.line('M-10.5 -34H10.5M-9 -26H9M-7 -18H7', '#176674', 2.4); },
    ears: (p) => p.both(() => p.limb('M6 -88L13 -99', '#2f9fb0', 4)), head: E(0, -70, 20, 19),
    mask: (p) => p.both(() => p.fill(E(14, -75, 11.5, 13), '#d9f7c8', 2.2)), eyes: [13, -74, 4], snout: (p) => mouth(p, -61, 5.5),
  },
  dachs: { fur: '#6f757c', belly: '#33373d', paws: '#33373d', ears: roundEars('#33373d', '#fff', 20, -86, 7), head: E(0, -70, 25, 22), mask: (p) => { p.spot(E(0, -70, 23.6, 20.6), '#f7f5ef'); p.both(() => p.spot('M5 -90C14 -92 18 -78 17 -58C11 -56 5 -62 4 -70Z', '#33373d')); }, eyes: [10.5, -73, 3], brow: '#fff', snout: muzzle('#f7f5ef') },
  huhn: { fur: '#fdf7ea', belly: '#f3e6cc', arms: 'wing', feet: birdFeet('#f2a03d'), back: (p) => p.fill('M12 -22C24 -18 38 -30 36 -48C30 -46 28 -42 26 -40C24 -44 20 -44 14 -40Z', '#fdf7ea'), ears: (p) => p.fill('M-10 -88C-14 -98 -5 -102 -3 -95C-3 -105 7 -105 6 -95C10 -101 16 -95 11 -88Z', '#dc3a34'), snout: (p) => { p.spot(E(0, -54, 4, 6), '#dc3a34'); beak('#f2a03d')(p); } },
  fledermaus: {
    fur: '#6b5277', belly: '#a58ab0', paws: '#543f5f', size: 0.92,
    back: wings((p) => p.fill('M0 -6C10 -22 26 -26 38 -22C36 -14 38 -6 37 4C31 -1 27 0 24 8C20 2 14 2 11 10C8 6 4 6 0 10Z', '#543f5f')), ears: pointEars('#6b5277', '#e6a7b5'), snout: (p) => { p.spot(E(0, -65, 4, 2.8), '#3c2a45'); mouth(p, -60, 6.5); if (happy(p.mood)) p.both(() => p.spot('M2.4 -58L5.8 -58.6L4.4 -52.6Z', '#fff')); }, brow: '#fff',
  },
  guerteltier: {
    fur: '#c49a72', belly: '#eed6b8', back: (p) => p.limb('M14 -10C26 -4 36 -6 42 -14', '#c49a72', 7),
    body: (p) => { p.fill('M-25 -20C-28 -44 -16 -54 0 -54C16 -54 28 -44 25 -20C23 -8 12 -4 0 -4C-12 -4 -23 -8 -25 -20Z', '#8d6a52'); p.both(() => p.line('M12 -37L24 -40M12 -29L25.5 -30M12 -21L25 -20M11 -13L22 -10', '#5e4231', 2.2)); p.fill(E(0, -26, 13, 19), '#eed6b8', 2); },
    ears: longEars('#c49a72', '#eab9a4', 28, 11), head: E(0, -69, 22, 21),
    mask: (p) => { p.spot('M-20.6 -75C-16 -94 16 -94 20.6 -75C10 -81 -10 -81 -20.6 -75Z', '#8d6a52'); p.line('M-7 -89L-6 -80M7 -89L6 -80', '#5e4231', 2); },
    eyes: [9, -70, 3], snout: (p) => { p.spot(E(0, -59, 8, 8), '#eed6b8'); p.spot(E(0, -63, 3.6, 2.6), '#7a4a3d'); mouth(p, -59, 5); },
  },
  schnecke: {
    fur: '#e6c58a', belly: '#f6e3bd',
    feet: (p) => p.fill('M-24 -5C-24 -13 -10 -16 6 -15C24 -15 36 -10 44 -4C44 -1 40 0 36 0H-18C-22 0 -24 -2 -24 -5Z', '#e6c58a'),
    back: (p) => { p.fill(E(21, -31, 23), '#c4673f'); p.line('M21 -31C27 -36 32 -28 26 -22C17 -15 7 -24 9 -34C12 -47 30 -49 38 -37', '#7c3820', 3); },
    body: (p) => p.fill('M-16 -8C-20 -30 -18 -50 0 -50C14 -50 15 -30 11 -8Z', '#e6c58a'),
    ears: (p) => p.both(() => { p.limb('M8 -76L13 -92', '#e6c58a', 5.4); p.fill(E(13.5, -94, 5), '#e6c58a'); }), head: E(0, -66, 20, 19), eyes: [8, -70, 3.2], snout: (p) => mouth(p, -60, 6.5),
  },
  tapir: { fur: '#43454f', belly: '#e9e6df', ears: roundEars('#43454f', '#fff', 18, -89, 7), brow: '#fff', body: (p) => { p.fill(BODY, '#43454f'); p.spot('M-18.6 -26C-10 -34 10 -34 18.6 -26C18.6 -14 12 -6 0 -5.4C-12 -6 -18.6 -14 -18.6 -26Z', '#e9e6df'); }, snout: (p) => { mouth(p, -53, 5.5, '#fff'); p.fill('M-8 -72C-8 -80 8 -80 8 -72C9 -64 9 -58 6 -54C3 -51 -3 -51 -6 -54C-9 -58 -9 -64 -8 -72Z', '#5a5d69', 2.2); p.both(() => p.spot(E(3, -55, 1.4, 1.8), INK)); }, eyes: [14, -74, 3] },
  kuh: { fur: '#fbf6ec', belly: '#fbf6ec', paws: '#3b332f', ears: (p) => { horns('#e9d9b0')(p); sideEars('#3b332f', '#f0a9a4')(p); }, mask: (p) => { p.spot('M2 -91C16 -92 25 -82 24 -68C18 -58 4 -66 4 -76Z', '#3b332f'); }, body: (p) => { p.fill(BODY, '#fbf6ec'); p.spot('M-18.6 -30C-12 -40 -4 -30 -8 -22C-12 -15 -17 -17 -18.4 -20Z', '#3b332f'); p.spot(E(10, -14, 6, 5), '#3b332f'); }, snout: broad('#f4b3ab', '#8a3f45') },
  baer: { fur: '#8a5a34', belly: '#c99a68', paws: '#6d4426', ears: roundEars('#8a5a34', '#d9a878'), snout: muzzle('#e0bb8d') },
  esel: { fur: '#8d8a90', belly: '#d6d3d2', paws: '#55525a', size: 0.93, ears: longEars('#8d8a90', '#e7c1bb', 24, 16), mask: (p) => p.spot('M-6 -92C-3 -101 3 -101 6 -92L4 -80L0 -84L-4 -80Z', '#4a474e'), snout: broad('#e4e0dc') },
  ziege: { fur: '#efe7da', belly: '#fff', paws: '#6b5a4a', ears: (p) => { horns('#9c8468')(p); sideEars('#efe7da', '#f0b9b0')(p); }, head: 'M0 -92C14 -92 23 -84 23 -72C23 -60 14 -49 0 -49C-14 -49 -23 -60 -23 -72C-23 -84 -14 -92 0 -92Z', snout: (p) => { p.fill('M-7 -51L0 -36L7 -51Z', '#d8cbb6', 2.2); p.spot(E(0, -50.5, 9, 3), '#efe7da'); p.spot('M-4.5 -67H4.5L0 -62Z', '#c9707a'); mouth(p, -60.5, 5.4); } },
  robbe: { fur: '#8fa3b5', belly: '#d7e2ea', arms: 'wing', feet: (p) => p.both(() => p.fill('M2 -8C10 -10 22 -8 26 -1C18 2 8 1 2 0Z', '#7b90a3')), snout: (p) => { p.both(() => p.spot(E(5, -59, 7.5, 6.5), '#d7e2ea')); p.spot(E(0, -65, 5, 3.4), INK); whiskers(p); mouth(p, -59, 5); }, eyes: [10, -74, 4] },
  lama: {
    fur: '#f0dcb8', belly: '#fff4dd', paws: '#7d5b3e', ears: longEars('#f0dcb8', '#e8b7a2', 14, 10),
    head: E(0, -70, 20, 22), mask: (p) => p.fill('M-14 -84C-18 -92 -8 -97 -4 -93C-2 -99 8 -99 9 -93C16 -95 18 -86 13 -83C8 -79 -9 -79 -14 -84Z', '#fff4dd', 2.2), snout: muzzle('#fff4dd', '#6b4432', 11, 9), eyes: [10, -72, 3],
    front: (p) => { p.limb('M-13 -46C-6 -42 6 -42 13 -46', '#c8414b', 6); p.both(() => p.fill(E(8, -38, 2.8), '#f0b53a', 1.6)); },
  },
  panda: { fur: '#fdfbf5', belly: '#fdfbf5', paws: '#26262b', ears: roundEars('#26262b', '#26262b'), mask: (p) => p.both(() => p.spot(E(10.5, -72, 7.6, 9, 28), '#26262b')), body: (p) => { p.fill(BODY, '#fdfbf5'); p.spot('M-17 -44C-10 -53 10 -53 17 -44C18.6 -38 18.6 -36 18.7 -34C10 -40 -10 -40 -18.7 -34C-18.6 -36 -18.6 -38 -17 -44Z', '#26262b'); }, snout: muzzle('#fdfbf5'), eyes: [9.5, -73, 3], brow: '#fff' },
  stute: { fur: '#a9663a', belly: '#c98a58', paws: '#4b2b1b', back: (p) => p.limb('M14 -20C30 -26 38 -14 36 -4', '#4b2b1b', 9), ears: (p) => { p.fill('M-22 -56C-34 -70 -28 -94 -6 -97C8 -99 16 -94 14 -88L-14 -80Z', '#4b2b1b'); p.both(() => p.fill('M8 -88L16 -103L21 -83Z', '#a9663a')); }, head: E(0, -70, 21, 22), mask: (p) => { p.spot('M-3 -84L3 -84L4 -66H-4Z', '#fff3e2'); p.fill('M-15 -84C-10 -97 10 -99 11 -87C4 -88 -2 -83 -7 -77C-8 -82 -11 -84 -15 -84Z', '#4b2b1b', 2); }, snout: broad('#e3b48b') },
  kraehe: { fur: '#33343f', belly: '#4a4c5b', arms: 'wing', feet: birdFeet('#8a8d9b'), back: (p) => p.fill('M10 -16C22 -14 32 -8 36 0C26 0 14 -4 8 -8Z', '#33343f'), ears: (p) => p.fill('M-6 -90L-4 -100L1 -93L6 -101L8 -89Z', '#33343f'), mask: (p) => p.both(() => p.spot(E(9, -74, 6.4, 7), '#f2f2f5')), snout: beak('#8a8d9b', 9, 13), eyes: [9, -74, 3.2], brow: INK },
  luchs: { fur: '#d9a05b', belly: '#fff0d8', back: (p) => p.limb('M14 -14L27 -20', '#d9a05b', 9), ears: (p) => { pointEars('#d9a05b', '#fff0d8', INK)(p); p.both(() => p.limb('M21 -102L24 -108', INK, 4)); }, mask: (p) => { p.both(() => { p.fill('M20 -66L32 -58L20 -54L22 -47L12 -51Z', '#fff0d8', 2.2); p.spot('M13 -88L14.5 -82L11 -83ZM21 -79L16 -80L18 -77Z', '#7a4a22'); }); p.spot('M-20 -66C-10 -72 10 -72 20 -66C18 -54 8 -49 0 -49C-8 -49 -18 -54 -20 -66Z', '#fff0d8'); }, body: (p) => { p.fill(BODY, '#d9a05b'); p.spot(E(0, -24, 11, 16), '#fff0d8'); p.both(() => { p.spot(E(15, -30, 1.8), '#7a4a22'); p.spot(E(14.5, -20, 1.8), '#7a4a22'); }); }, snout: (p) => { p.spot(E(0, -65, 4.2, 3), '#b5525a'); mouth(p, -60.5, 5.6); whiskers(p); } },
  murmeltier: { fur: '#a98356', belly: '#e3bd84', paws: '#5a4330', back: (p) => p.limb('M12 -10C24 -6 32 -10 36 -18', '#5a4330', 10), ears: roundEars('#a98356', '#e3bd84', 20, -84, 6), head: 'M0 -92C15 -92 24 -84 25 -70C30 -58 16 -48 0 -48C-16 -48 -30 -58 -25 -70C-24 -84 -15 -92 0 -92Z', mask: (p) => p.spot('M-15 -87C-6 -93 6 -93 15 -87C8 -80 -8 -80 -15 -87Z', '#5a4330'), snout: (p) => { muzzle('#f1dcb4')(p); teeth(p); } },
  rentier: { fur: '#9a6a45', belly: '#e7cfae', paws: '#4d3322', ears: (p) => { antlers(false)(p); sideEars('#9a6a45', '#e7cfae', -77)(p); }, head: E(0, -69, 21, 21), snout: (p) => { p.spot(E(0, -59, 13, 9.5), '#e7cfae'); p.fill(E(0, -65.5, 5.4, 4.4), '#d9322e', 1.8); mouth(p, -59, 5.6); } },
  elch: { fur: '#6b4a33', belly: '#8d6a4d', paws: '#3c2a1e', ears: (p) => { antlers(true)(p); sideEars('#6b4a33', '#c9a58a', -74)(p); }, head: E(0, -69, 20, 21), brow: '#fff', snout: broad('#a98262') },
  biber: { fur: '#8b5a36', belly: '#c39565', paws: '#5a3a24', back: (p) => { p.fill(E(29, -13, 17, 9, -28), '#5a3a24'); p.line('M20 -14L34 -5M26 -21L40 -13M22 -5L30 -20M31 -4L39 -22', '#8b6a50', 1.4); }, ears: roundEars('#8b5a36', '#d9a878', 20, -86, 6.5), snout: (p) => { p.both(() => p.spot(E(6, -59, 8.5, 7), '#d3a878')); p.spot(E(0, -65.5, 5.4, 3.6), INK); mouth(p, -59.5, 6); p.fill('M-4.4 -57H4.4V-48H-4.4ZM0 -57V-48', '#fff', 1.5); } },
  gecko: { fur: '#6cbf4a', belly: '#dff2a8', back: (p) => p.limb('M10 -10C26 -2 42 -8 40 -22C39 -30 30 -28 32 -22', '#6cbf4a', 8), head: 'M0 -88C16 -88 28 -78 28 -66C28 -54 14 -49 0 -49C-14 -49 -28 -54 -28 -66C-28 -78 -16 -88 0 -88Z', mask: (p) => { p.both(() => { p.fill(E(17, -83, 9.6), '#fff6c9', 2.2); p.spot(E(21, -62, 2.2), '#3f8a2c'); }); p.spot(E(0, -81, 2.4), '#3f8a2c'); }, eyes: [17, -83, 4.4], snout: (p) => { p.both(() => p.spot(E(3, -68, 1.1), INK)); mouth(p, -62, 10); } },
  hase: { fur: '#c9b29a', belly: '#fff6ea', size: 0.87, back: (p) => p.fill(E(20, -14, 8), '#fff6ea'), ears: longEars('#c9b29a', '#f2b8b4', 13, 19), snout: (p) => { p.both(() => p.spot(E(5.5, -60, 7.5, 6.5), '#fff6ea')); p.spot('M-4 -67H4L0 -62.6Z', '#d9707c'); whiskers(p); mouth(p, -60, 5); teeth(p, -58); } },
  kaenguru: { fur: '#c07a46', belly: '#f0cfa4', paws: '#7a4a2a', size: 0.92, back: (p) => p.limb('M12 -12C26 -12 36 -6 46 -3', '#c07a46', 10), ears: longEars('#c07a46', '#f0c9b4', 20, 15), head: E(0, -69, 21, 21), snout: muzzle('#f0cfa4', INK, 11, 9.5), body: (p) => { p.fill(BODY, '#c07a46'); p.fill('M-13 -24C-8 -20 8 -20 13 -24C14 -10 8 -7 0 -7C-8 -7 -14 -10 -13 -24Z', '#f0cfa4', 2.2); p.fill(E(0, -26, 6.4, 6), '#d79a68', 2); p.both(() => { p.fill('M2 -31L6 -38L7 -29Z', '#d79a68', 1.8); p.spot(E(2.4, -27, 1), INK); }); } },
  eichhoernchen: { fur: '#c4562a', belly: '#ffe9d0', paws: '#8f3a1a', back: (p) => { p.fill('M8 -6C22 2 38 -10 34 -30C32 -40 40 -44 44 -38C52 -58 34 -74 22 -60C14 -50 20 -36 8 -26Z', '#c4562a'); p.line('M20 -12C30 -20 26 -34 27 -44C28 -52 34 -54 38 -50', '#e58a55', 3.4); }, ears: (p) => { p.both(() => { p.fill('M9 -88L17 -104L23 -81Z', '#c4562a'); p.limb('M16.6 -102L18 -106', '#8f3a1a', 4); }); }, head: E(0, -70, 22, 21), snout: (p) => { muzzle('#ffe9d0', '#5b2c22')(p); teeth(p); } },
  seekuh: { fur: '#93a19d', belly: '#bfcac4', arms: 'wing', feet: (p) => p.fill('M-8 -10C-18 -9 -26 -5 -27 0H27C26 -5 18 -9 8 -10Z', '#7d8c88'), head: 'M0 -90C15 -90 23 -82 24 -70C26 -56 14 -49 0 -49C-14 -49 -26 -56 -24 -70C-23 -82 -15 -90 0 -90Z', eyes: [13, -76, 2.8], snout: (p) => { p.fill(E(0, -59, 19, 11.5), '#c9d3cd', 2.2); p.both(() => { p.spot(E(4, -66, 1.8, 1.4), INK); p.spot(E(13, -60, 0.9), INK); p.spot(E(11, -56, 0.9), INK); }); mouth(p, -59, 7); } },
  zaunkoenig: { fur: '#a8713f', belly: '#f0d8ae', arms: 'wing', feet: birdFeet('#d98a4a'), back: (p) => p.fill('M10 -14C20 -18 28 -32 38 -40L42 -30C40 -18 26 -4 12 -4Z', '#8a5628'), mask: (p) => p.both(() => p.spot('M3 -80C10 -88 20 -86 24 -78C16 -81 10 -80 5 -75Z', '#f7e6c4')), snout: beak('#d9a24a', 6, 9), front: (p) => p.fill('M-13 -88L-15 -102L-7 -96L0 -105L7 -96L15 -102L13 -88C6 -85 -6 -85 -13 -88Z', '#f3c33c', 2.2) },
};

function arms(p: Pen, l: Look): void {
  const { lift } = p;
  if (l.arms === 'wing')
    return p.both(() => p.at(15, -43, -mix(18, 142, lift), () => p.fill('M-6 -2C-2 -8 8 -6 9 2C10 14 7 25 1 33C-6 26 -10 10 -6 -2Z', l.fur)));
  if (l.arms === 'claw')
    return p.both(() => {
      const x = mix(41, 40, lift);
      const y = mix(-44, -72, lift);
      p.limb(`M27 -42L${mix(39, 43, lift)} ${mix(-36, -50, lift)}L${x} ${y}`, '#c9382c', 7);
      p.at(x, y - 4, 0, () => p.fill('M0 8C-10 6 -12 -6 -5 -14L0 -4L7 -14C13 -6 10 6 0 8Z', l.fur));
    });
  p.both(() => {
    const hx = mix(29, 39, lift);
    const hy = mix(-21, -76, lift);
    p.limb(`M15 -43Q${mix(29, 34, lift)} ${mix(-38, -48, lift)} ${hx} ${hy}`, l.fur, 11);
    if (l.paws) p.fill(E(hx, hy, 6.2), l.paws);
  });
}

function animal(p: Pen, l: Look): void {
  const draw = () => {
    l.back?.(p);
    if (l.feet) l.feet(p);
    else p.both(() => p.fill(E(10.5, -4.5, 9.5, 5), l.paws ?? l.fur));
    if (l.arms === 'claw') arms(p, l);
    if (l.body) l.body(p);
    else {
      p.fill(BODY, l.fur);
      if (l.belly) p.spot(E(0, -25, 12, 17), l.belly);
    }
    if (l.arms !== 'claw') arms(p, l);
    l.ears?.(p);
    const head = l.head ?? HEAD;
    if (head) p.fill(head, l.fur);
    l.mask?.(p);
    eyes(p, ...(l.eyes ?? [9.5, -74, 3.2]), l.brow);
    l.snout(p);
    l.front?.(p);
  };
  p.at(0, 0, 0, draw, l.size ?? 1);
}

// ---------- Kartenmännchen ----------

const SUIT: Record<FigureSuit, string> = {
  herz: 'M0 23C-9 13 -25 4 -25 -9C-25 -24 -7 -27 0 -13C7 -27 25 -24 25 -9C25 4 9 13 0 23Z',
  karo: 'M0 -29C6 -18 15 -8 25 0C15 8 6 18 0 29C-6 18 -15 8 -25 0C-15 -8 -6 -18 0 -29Z',
  pik: 'M0 -28C7 -16 25 -8 25 7C25 20 9 22 3 14C3 20 5 24 9 26H-9C-5 24 -3 20 -3 14C-9 22 -25 20 -25 7C-25 -8 -7 -16 0 -28Z',
  kreuz: 'M-9 -7C-17 -16 -11 -28 0 -28C11 -28 17 -16 9 -7C19 -11 26 -3 25 6C24 17 9 20 3 13C3 19 5 24 9 26H-9C-5 24 -3 19 -3 13C-9 20 -24 17 -25 6C-26 -3 -19 -11 -9 -7Z',
};
const SKIN = '#f3c9a0';

/** Spielkarte mit Armen, Beinen und Schuhen, das Gesicht sitzt im Farbzeichen (wie beim Erfolg „Dullenfänger“). */
function card(p: Pen, suit: FigureSuit, rank: string): void {
  const { mood, lift } = p;
  const color = suit === 'herz' || suit === 'karo' ? RED : '#2a2c36';
  const brow = color === RED ? INK : PAPER;
  p.both(() => {
    p.limb('M13 -20V-6', SKIN, 7.5);
    p.fill('M8 -9H16C18 -4 27 -5 27 0H8Z', '#8a4f1a', 2.4);
    p.limb(`M27 -56L${mix(40, 42, lift)} ${mix(-46, -58, lift)}L${mix(37, 45, lift)} ${mix(-32, -80, lift)}`, SKIN, 7.5);
    p.fill(E(mix(37, 45, lift), mix(-30, -83, lift), 6), '#fff', 2.4);
  });
  p.fill('M-23 -99H23Q29 -99 29 -93V-22Q29 -16 23 -16H-23Q-29 -16 -29 -22V-93Q-29 -99 -23 -99Z', mood === 'traurig' ? '#f3e4d0' : PAPER);
  p.text(rank, rank === '10' ? -17 : -19, -88, 17, color);
  p.at(0, -50, 0, () => {
    p.spot(SUIT[suit], color);
    const y = suit === 'pik' ? 2 : suit === 'kreuz' ? 1 : -4;
    p.both(() => {
      p.spot(E(8.4, y, 5.4, 5.8), '#fff');
      const down = mood === 'traurig' ? 1.8 : 0;
      p.spot(E(7.8, y + down, 2.6), INK);
      if (mood === 'jubel') p.line(`M4 ${y - 11}Q9 ${y - 14.5} 15 ${y - 10}`, brow, 2.8);
      if (mood === 'froh') p.line(`M4 ${y - 9}Q9 ${y - 11} 14 ${y - 8.5}`, brow, 2.6);
      if (mood === 'naja') p.line(`M4 ${y - 8}H14`, brow, 2.6);
      if (mood === 'traurig') p.line(`M3 ${y - 10.5}L14 ${y - 6.5}`, brow, 2.8);
    });
    const m = y + 8.5;
    if (mood === 'jubel') p.fill(`M-10 ${m}Q0 ${m + 3.4} 10 ${m}Q8 ${m + 11} 0 ${m + 11}Q-8 ${m + 11} -10 ${m}Z`, '#fff', 2.2);
    else if (mood === 'froh') p.line(`M-8 ${m}Q0 ${m + 8} 8 ${m}`, PAPER, 3);
    else if (mood === 'naja') p.line(`M-6.5 ${m + 3}L6.5 ${m + 1.6}`, PAPER, 3);
    else {
      p.line(`M-7 ${m + 6}Q0 ${m - 3} 7 ${m + 6}`, PAPER, 3);
      tear(p, 14.5, y + 11);
    }
  });
}

// ---------- Standard ----------

/** Umriss der Holzfigur; `lift` hebt die Arme. */
function meeple(lift: number): string {
  const low = -mix(43, 88, lift);
  const high = -mix(56, 101, lift);
  const hand = mix(43, 53, lift);
  const inner = mix(43, 42, lift);
  const sx = mix(13, 23, lift);
  const sy = -mix(64, 57, lift);
  return `M0 -26L9 -4H33L21 -40L${hand} ${low}L${inner} ${high}L${sx} ${sy}L12 -64L11.2 -65.2A17 17 0 1 0 -11.2 -65.2L-12 -64L${-sx} ${sy}L${-inner} ${high}L${-hand} ${low}L-21 -40L-33 -4H-9Z`;
}

function standard(g: G, color: string, lift: number): void {
  const p = new Path2D(meeple(lift));
  g.save();
  g.lineJoin = 'round';
  g.strokeStyle = CREAM;
  g.lineWidth = 11;
  g.stroke(p);
  g.strokeStyle = color;
  g.lineWidth = 7;
  g.stroke(p);
  g.fillStyle = color;
  g.fill(p);
  g.clip(p);
  const shine = g.createLinearGradient(-40, 0, 40, 0);
  shine.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
  shine.addColorStop(0.5, 'rgba(255, 255, 255, 0.08)');
  shine.addColorStop(1, 'rgba(0, 0, 0, 0.25)');
  g.fillStyle = shine;
  g.fillRect(-60, -115, 120, 120);
  g.restore();
}

/** Heller als `limit` (0 bis 1)? Danach richtet sich, ob das Gesicht dunkel oder hell gezeichnet wird. */
function lighter(color: string, limit: number): boolean {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)) as [number, number, number];
  return (0.3 * r + 0.59 * g + 0.11 * b) / 255 > limit;
}

function plainFace(p: Pen, ink: string): void {
  const { mood } = p;
  p.both(() => {
    if (mood === 'jubel') p.line('M3.2 -79.5Q6.8 -86 10.4 -79.5', ink);
    else p.spot(E(6.8, -81, 2.3, 2.8), ink);
    if (mood === 'naja') p.line('M4 -87H10', ink, 2.1);
    if (mood === 'traurig') p.line('M4 -88.5L10 -85.8', ink, 2.1);
  });
  if (mood === 'jubel') p.spot('M-7.5 -75Q0 -72.6 7.5 -75Q7 -65 0 -65Q-7 -65 -7.5 -75Z', ink);
  else if (mood === 'froh') p.line('M-6.5 -73.5Q0 -66 6.5 -73.5', ink);
  else if (mood === 'naja') p.line('M-5 -70.5L5 -71.5', ink);
  else p.line('M-6 -68.5Q0 -75.5 6 -68.5', ink);
  if (mood === 'traurig') tear(p, 11, -73.5);
}

function comicFace(p: Pen, ink: string): void {
  const { mood } = p;
  const brow = { jubel: 'M3 -88.5Q7 -92 11.5 -88', froh: 'M3 -87.5Q7 -90 11 -87', naja: 'M2.5 -87H11', traurig: 'M2.5 -90L11 -86.5' }[mood];
  p.both(() => {
    p.spot(E(6.6, -80, 5.4, 5.9), INK);
    p.spot(E(6.6, -80, 4.5, 5), '#fff');
    p.spot(E(6.1, mood === 'traurig' ? -78.2 : -79.6, 2.2, 2.4), INK);
    p.line(brow, ink, 2.4);
  });
  if (mood === 'jubel') p.fill('M-8.5 -72.8Q0 -70 8.5 -72.8Q7.5 -63.4 0 -63.4Q-7.5 -63.4 -8.5 -72.8Z', '#fff', 1.8);
  else if (mood === 'froh') p.line('M-6.5 -71.5Q0 -64.5 6.5 -71.5', ink);
  else if (mood === 'naja') p.line('M-5 -68.5L5 -69.8', ink);
  else p.line('M-6 -66Q0 -72.5 6 -66', ink);
  if (mood === 'traurig') tear(p, 12, -72);
}

function face(p: Pen, kind: Face, color: string): void {
  if (kind === 'comic') comicFace(p, lighter(color, 0.3) ? INK : PAPER);
  else plainFace(p, lighter(color, 0.42) ? INK : PAPER);
}

/** `lift` 0 bis 1: Arme unten bis hochgerissen. `color`: für die Standardfigur ohne eigene Farbe. */
export function drawFigure(g: G, f: Figure, mood: Mood, lift: number, color: string): void {
  if (f.kind === 'standard') {
    const own = f.color ?? color;
    standard(g, own, lift);
    if (f.face) face(new Pen(g, false, lift, mood), f.face, own);
    return;
  }
  for (const halo of [true, false]) {
    const p = new Pen(g, halo, lift, mood);
    if (f.kind === 'karte') card(p, f.suit, f.rank);
    else animal(p, LOOKS[f.animal]);
  }
}
