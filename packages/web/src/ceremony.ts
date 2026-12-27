import { roundPoints } from '@doppelkopf/engine';
import { formatPoints } from './points';

/**
 * Siegerehrung am Rundenende: Suchende Scheinwerfer finden nacheinander die Plätze und zuletzt den Sieger auf dem Treppchen.
 * Alles hängt nur von der Zeit ab, dasselbe `t` ergibt immer dasselbe Bild.
 */

export interface CeremonyPlayer {
  name: string;
  total: number;
  color: string;
}
export interface Placed extends CeremonyPlayer {
  place: number;
}

/** Nach Punkten sortiert; wer gleichauf liegt, teilt sich den Platz. */
export function placed(players: readonly CeremonyPlayer[]): Placed[] {
  const points = players.map((p) => roundPoints(p.total));
  return players.map((p, i) => ({ ...p, place: 1 + points.filter((n) => n > points[i]!).length })).sort((a, b) => a.place - b.place);
}

export interface Column extends Placed {
  /** Mitte der Säule in Pixeln. */
  x: number;
}
export interface CeremonyLayout {
  columns: Column[];
  /** Wer keinen Platz auf der Bühne hat (nur ab Platz 4), steht als Text darunter. */
  rest: Placed[];
  colW: number;
}

const MIN_COLUMN = 84;

/** Der Sieger in der Mitte, die anderen abwechselnd links und rechts daneben. */
export function layoutCeremony(rows: readonly Placed[], width: number): CeremonyLayout {
  const all = rows.length <= Math.floor((width - 16) / MIN_COLUMN);
  const onStage = all ? rows : rows.filter((r) => r.place <= 3);
  const n = onStage.length;
  const colW = Math.min(168, (width - 16) / n);
  // Bei gerader Anzahl steht der Sieger nur dann genau in der Mitte, wenn links und rechts genug Platz ist.
  const centered = n % 2 === 1 || (n + 1) * colW <= width - 16;
  const shift = centered ? 0 : colW / 2;
  const columns = onStage.map((r, i) => ({ ...r, x: width / 2 + shift + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * colW }));
  return { columns, rest: rows.filter((r) => !onStage.includes(r)), colW };
}

export interface Reveal {
  place: number;
  /** Sekunde, in der die Figuren dieses Platzes auftauchen. */
  at: number;
}
export interface Timeline {
  reveals: Reveal[];
  winnerAt: number;
  end: number;
}

/** Vom letzten Platz auf der Bühne bis zum Sieger; vor dem Sieger suchen die Scheinwerfer am längsten. */
export function ceremonyTimeline(columns: readonly { place: number }[]): Timeline {
  const places = [...new Set(columns.map((c) => c.place))].sort((a, b) => b - a);
  const reveals: Reveal[] = [];
  let t = 2.1;
  for (const place of places) {
    if (place === 1 && places.length > 1) t += 0.9;
    reveals.push({ place, at: t });
    t += place > 3 ? 0.8 : 1.4;
  }
  const winnerAt = reveals.at(-1)!.at;
  return { reveals, winnerAt, end: winnerAt + 4.6 };
}

const GOLD = '#d8b46a';
const CREAM = '#f3ead7';
const INK = '#221d14';
const SERIF = "'Alegreya SC', Georgia, serif";
const SANS = "'Alegreya Sans', 'Segoe UI', system-ui, sans-serif";
/** Licht und Dunkel werden so viel kleiner gezeichnet: weich und auch auf alten Handys schnell. */
const SOFT = 4;

const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const smooth = (a: number, b: number, x: number) => {
  const k = clamp((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** Schießt etwas über das Ziel hinaus und federt zurück. */
const backOut = (k: number) => 1 + 2.4 * (k - 1) ** 3 + 1.4 * (k - 1) ** 2;
/** Feste Zufallszahl je Stelle, damit jedes Bild wiederholbar bleibt. */
const rand = (i: number, salt: number) => {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

type G = CanvasRenderingContext2D;

export interface Stage {
  draw(g: G, t: number): void;
  timeline: Timeline;
  layout: CeremonyLayout;
}

/** Bereitet die Bühne für eine Fenstergröße vor; `draw` zeichnet sie zur Sekunde `t`. */
export function createStage(rows: readonly Placed[], W: number, H: number, dpr: number): Stage {
  const layout = layoutCeremony(rows, W);
  const { columns, rest, colW } = layout;
  const timeline = ceremonyTimeline(columns);
  const { winnerAt, reveals } = timeline;
  const atOf = new Map(reveals.map((r) => [r.place, r.at]));

  // Unter der Bühne: Namen, Punkte, die übrigen Plätze und der Knopf.
  const floor = Math.min(H - 134 - (rest.length ? 30 : 0), H * 0.78);
  const wanted = { step: Math.min(H * 0.25, 210, colW * 1.7), figure: Math.min(colW * 1.02, H * 0.2, 170) };
  // Über dem Pokal bleibt Platz für die Überschrift, auch am quer gehaltenen Handy.
  const room = floor - (H <= 500 ? 62 : H * 0.09 + 64);
  const size = Math.min(1, room / (wanted.step + 1.65 * wanted.figure));
  const step = wanted.step * size;
  const heightOf = (place: number) => (place > 3 ? 0 : step * [1, 0.68, 0.42][place - 1]!);
  const figure = wanted.figure * size;
  const topOf = (c: Column) => floor - heightOf(c.place);
  const nameSize = clamp(colW * 0.17, 15, H <= 500 ? 17 : 25);

  const layer = (scale: number) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(W * scale));
    c.height = Math.max(1, Math.ceil(H * scale));
    const g = c.getContext('2d')!;
    g.scale(scale, scale);
    return { c, g };
  };
  const back = layer(dpr);
  drawBackdrop(back.g);
  const blocks = layer(dpr);
  for (const c of columns) drawBlock(blocks.g, c);
  const dark = layer(1 / SOFT);
  const glow = layer(1 / SOFT);

  const beams = clamp(Math.round(W / 240), 3, 5);
  const lamps = Array.from({ length: beams }, (_, i) => ({ x: W * ((i + 0.5) / beams), y: Math.max(16, H * 0.035) }));

  /** Wohin Scheinwerfer `i` leuchtet, und wie fest er sein Ziel hat (0 sucht, 1 gefunden). */
  function aim(i: number, t: number) {
    // Kurz vor dem Sieger wird die Suche hektischer.
    const s = t + 1.5 * smooth(winnerAt - 2.2, winnerAt - 0.5, t);
    let x = W * (0.5 + 0.44 * Math.sin(1.35 * s + i * 2.4));
    let y = floor - H * 0.17 + H * 0.17 * Math.sin(1.9 * s + i * 1.7);
    let hold = 0;
    for (const r of reveals) {
      const won = r.place === 1;
      // Bis zum Sieger sucht immer mindestens ein Scheinwerfer weiter.
      if (!won && i === beams - 1) continue;
      const k = smooth(r.at - 0.55, r.at - 0.02, t) * (won ? 1 : 1 - smooth(r.at + 0.75, r.at + 1.35, t));
      if (k === 0) continue;
      const found = columns.filter((c) => c.place === r.place);
      const c = found[i % found.length]!;
      const sway = won ? Math.sin(1.1 * t + i * 2) * colW * 0.1 : 0;
      x = mix(x, c.x + sway, k);
      y = mix(y, topOf(c) - figure * 0.45, k);
      hold = Math.max(hold, k);
    }
    return { x, y, hold };
  }

  function draw(g: G, t: number) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.drawImage(back.c, 0, 0, W, H);
    for (const c of columns) drawFigure(g, c, t);
    g.drawImage(blocks.c, 0, 0, W, H);

    const on = lamps.map((_, i) => smooth(0.25 + i * 0.22, 0.45 + i * 0.22, t));
    const targets = lamps.map((_, i) => aim(i, t));
    const radius = clamp(colW * 0.72, 62, 120);
    const finale = smooth(winnerAt, winnerAt + 0.9, t);
    // Treffen sich mehrere Kegel auf einer Figur, teilen sie sich die Helligkeit, sonst wäre sie nur noch weiß.
    const held = Math.max(1, targets.reduce((a, p) => a + p.hold, 0));

    // Alles liegt im Dunkeln, die Lichtkegel schneiden sich hinein.
    const d = dark.g;
    d.globalCompositeOperation = 'source-over';
    d.clearRect(0, 0, W, H);
    d.fillStyle = `rgba(4, 7, 10, ${mix(0.93, 0.5, finale)})`;
    d.fillRect(0, 0, W, H);
    d.globalCompositeOperation = 'destination-out';
    lamps.forEach((l, i) => {
      const p = targets[i]!;
      cone(d, l, p, radius, 0.02 * on[i]!);
      pool(d, p.x, p.y, radius * mix(1.15, 1.35, p.hold), [0.95 * on[i]!, 0.75 * on[i]!, 0]);
    });
    // Wer gefunden ist, bleibt im Halblicht stehen.
    for (const c of columns) {
      const k = smooth(atOf.get(c.place)!, atOf.get(c.place)! + 0.5, t);
      if (k) pool(d, c.x, topOf(c) - figure * 0.35, figure * 1.05, [0.6 * k, 0.5 * k, 0]);
    }
    g.drawImage(dark.c, 0, 0, W, H);

    // Der Dunst in den Lichtkegeln.
    const h = glow.g;
    h.clearRect(0, 0, W, H);
    h.globalCompositeOperation = 'lighter';
    lamps.forEach((l, i) => {
      const p = targets[i]!;
      const strength = on[i]! * mix(1, 0.8, finale);
      const share = strength * mix(1, 1 / held, p.hold);
      cone(h, l, p, radius, 0.038 * strength, p.hold);
      pool(h, p.x, p.y, radius * 1.2, [0.2 * share, 0.11 * share, 0], '255, 226, 160');
      pool(h, l.x, l.y, 26, [0.9 * strength, 0.3 * strength, 0], '255, 240, 205');
    });
    g.globalCompositeOperation = 'lighter';
    g.drawImage(glow.c, 0, 0, W, H);
    g.globalCompositeOperation = 'source-over';

    lamps.forEach((l, i) => drawLamp(g, l, targets[i]!, on[i]!));
    if (t > winnerAt) drawConfetti(g, t - winnerAt - 0.25);
    for (const c of columns) drawName(g, c, t);
    if (rest.length) drawRest(g, t);
  }

  function cone(g: G, from: { x: number; y: number }, to: { x: number; y: number }, r: number, alpha: number, warm = 0) {
    if (alpha <= 0) return;
    const len = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    const nx = -(to.y - from.y) / len;
    const ny = (to.x - from.x) / len;
    const color = `255, ${Math.round(mix(240, 222, warm))}, ${Math.round(mix(205, 150, warm))}`;
    const fade = g.createLinearGradient(from.x, from.y, to.x, to.y);
    fade.addColorStop(0, `rgba(${color}, ${Math.min(1, alpha * 1.8)})`);
    fade.addColorStop(0.75, `rgba(${color}, ${alpha * 0.7})`);
    fade.addColorStop(1, `rgba(${color}, ${alpha * mix(0.45, 0.08, warm)})`);
    g.fillStyle = fade;
    // Mehrere Kegel ineinander: zur Mitte hin heller, am Rand weich.
    for (const k of [1, 0.92, 0.84, 0.75, 0.66, 0.56, 0.46, 0.35, 0.24]) {
      const a = 6 * k;
      const b = r * k;
      g.beginPath();
      g.moveTo(from.x + nx * a, from.y + ny * a);
      g.lineTo(to.x + nx * b, to.y + ny * b);
      g.arc(to.x, to.y, b, Math.atan2(ny, nx), Math.atan2(-ny, -nx), true);
      g.lineTo(from.x - nx * a, from.y - ny * a);
      g.closePath();
      g.fill();
    }
  }

  function pool(g: G, x: number, y: number, r: number, [a, b, c]: [number, number, number], color = '0, 0, 0') {
    const f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, `rgba(${color}, ${a})`);
    f.addColorStop(0.55, `rgba(${color}, ${b})`);
    f.addColorStop(1, `rgba(${color}, ${c})`);
    g.fillStyle = f;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }

  function drawBackdrop(g: G) {
    g.fillStyle = '#120a0a';
    g.fillRect(0, 0, W, H);
    // Vorhang in Falten.
    const folds = Math.max(8, Math.round(W / 62));
    const w = W / folds;
    for (let i = 0; i < folds; i++) {
      const f = g.createLinearGradient(i * w, 0, (i + 1) * w, 0);
      f.addColorStop(0, '#5a1118');
      f.addColorStop(0.35, '#b32a34');
      f.addColorStop(0.6, '#8e1d27');
      f.addColorStop(1, '#430b11');
      g.fillStyle = f;
      g.fillRect(i * w, 0, w + 1, floor);
    }
    const shade = g.createLinearGradient(0, 0, 0, floor);
    shade.addColorStop(0, 'rgba(10, 4, 6, 0.7)');
    shade.addColorStop(0.35, 'rgba(10, 4, 6, 0)');
    shade.addColorStop(1, 'rgba(10, 4, 6, 0.3)');
    g.fillStyle = shade;
    g.fillRect(0, 0, W, floor);
    // Die Bühne ist ein Kartentisch: grüner Filz mit Messingkante.
    const depth = Math.min(34, H * 0.05);
    const felt = g.createLinearGradient(0, floor - depth, 0, floor + 12);
    felt.addColorStop(0, '#174a2c');
    felt.addColorStop(1, '#2f7d50');
    g.fillStyle = felt;
    g.fillRect(0, floor - depth, W, depth + 12);
    g.fillStyle = GOLD;
    g.fillRect(0, floor + 12, W, 4);
    g.fillStyle = '#1c1110';
    g.fillRect(0, floor + 16, W, H - floor);
    // Traverse für die Scheinwerfer.
    const y = Math.max(16, H * 0.035);
    g.strokeStyle = '#4a4a4e';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, y - 14);
    g.lineTo(W, y - 14);
    g.moveTo(0, y - 4);
    g.lineTo(W, y - 4);
    g.stroke();
  }

  function drawBlock(g: G, c: Column) {
    const h = heightOf(c.place);
    if (!h) return;
    const w = colW - 4;
    const x = c.x - w / 2;
    const y = floor - h;
    const lid = Math.min(12, h * 0.16);
    const front = g.createLinearGradient(x, 0, x + w, 0);
    const [light, deep] = [['#ffe9b0', '#c9993f'], ['#f4f1ea', '#b9b4a8'], ['#e9b98c', '#a86b3a']][c.place - 1]!;
    front.addColorStop(0, deep!);
    front.addColorStop(0.3, light!);
    front.addColorStop(1, deep!);
    g.fillStyle = front;
    g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(255, 255, 255, 0.55)';
    g.fillRect(x, y, w, lid);
    g.fillStyle = 'rgba(34, 29, 20, 0.35)';
    g.fillRect(x, y + lid, w, 2);
    const size = Math.min(h * 0.7, w * 0.62, 104);
    g.fillStyle = INK;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 ${size}px ${SERIF}`;
    g.fillText(String(c.place), c.x, y + lid + (h - lid) * 0.5);
  }

  /** Spielfigur wie auf einem Brettspiel, taucht hinter ihrem Block auf. */
  function drawFigure(g: G, c: Column, t: number) {
    const since = t - atOf.get(c.place)!;
    if (since <= 0) return;
    const top = topOf(c);
    const won = c.place === 1;
    const up = backOut(clamp(since / 0.55));
    const jump = won && since > 0.9 ? Math.abs(Math.sin((since - 0.9) * 4.2 + c.x)) * figure * 0.13 : 0;
    const lift = won ? smooth(0.35, 0.75, since) : 0.32 * Math.abs(Math.sin(since * 5)) * (1 - smooth(1, 1.4, since));
    const u = figure / 100;
    g.save();
    g.beginPath();
    g.rect(c.x - colW, 0, 2 * colW, top + 2);
    g.clip();
    g.translate(c.x, top + figure * 1.25 * (1 - up) - jump);
    g.scale(u, -u);
    if (won) drawCup(g, 97, since);
    body(g, lift);
    g.lineJoin = 'round';
    g.strokeStyle = CREAM;
    g.lineWidth = 11;
    g.stroke();
    g.strokeStyle = c.color;
    g.lineWidth = 7;
    g.stroke();
    g.fillStyle = c.color;
    g.fill();
    g.clip();
    const shine = g.createLinearGradient(-40, 0, 40, 0);
    shine.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
    shine.addColorStop(0.5, 'rgba(255, 255, 255, 0.08)');
    shine.addColorStop(1, 'rgba(0, 0, 0, 0.25)');
    g.fillStyle = shine;
    g.fillRect(-60, -5, 120, 120);
    g.restore();
  }

  /** Umriss in Einheiten von 0 (Füße) bis 100 (Scheitel); `lift` hebt die Arme. */
  function body(g: G, lift: number) {
    const lowY = mix(43, 88, lift);
    const highY = mix(56, 101, lift);
    const handX = mix(43, 53, lift);
    const innerX = mix(43, 42, lift);
    const shoulderX = mix(13, 23, lift);
    const shoulderY = mix(64, 57, lift);
    g.beginPath();
    g.moveTo(0, 26);
    g.lineTo(9, 4);
    g.lineTo(33, 4);
    g.lineTo(21, 40);
    g.lineTo(handX, lowY);
    g.lineTo(innerX, highY);
    g.lineTo(shoulderX, shoulderY);
    g.lineTo(12, 64);
    g.arc(0, 78, 17, -0.85, Math.PI + 0.85);
    g.lineTo(-12, 64);
    g.lineTo(-shoulderX, shoulderY);
    g.lineTo(-innerX, highY);
    g.lineTo(-handX, lowY);
    g.lineTo(-21, 40);
    g.lineTo(-33, 4);
    g.lineTo(-9, 4);
    g.closePath();
  }

  /** Pokal über dem Kopf des Siegers, Unterkante bei `y`. */
  function drawCup(g: G, y: number, since: number) {
    const k = backOut(clamp((since - 0.45) / 0.4));
    if (since < 0.45) return;
    g.save();
    g.translate(0, y);
    g.scale(k * 1.45, k * 1.45);
    g.strokeStyle = '#b98a2e';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(-17, 27, 8, 0, 2 * Math.PI);
    g.moveTo(25, 27);
    g.arc(17, 27, 8, 0, 2 * Math.PI);
    g.stroke();
    const metal = g.createLinearGradient(-18, 0, 18, 0);
    metal.addColorStop(0, '#c08f2f');
    metal.addColorStop(0.35, '#fff0b8');
    metal.addColorStop(1, '#b17f22');
    g.fillStyle = metal;
    g.beginPath();
    g.moveTo(-18, 38);
    g.quadraticCurveTo(-17, 15, -4, 13);
    g.lineTo(-4, 7);
    g.lineTo(-13, 5);
    g.lineTo(-13, 0);
    g.lineTo(13, 0);
    g.lineTo(13, 5);
    g.lineTo(4, 7);
    g.lineTo(4, 13);
    g.quadraticCurveTo(17, 15, 18, 38);
    g.closePath();
    g.fill();
    g.restore();
  }

  function drawLamp(g: G, l: { x: number; y: number }, to: { x: number; y: number }, on: number) {
    g.save();
    g.translate(l.x, l.y);
    g.rotate(Math.atan2(to.y - l.y, to.x - l.x) - Math.PI / 2);
    g.fillStyle = '#2b2b2f';
    g.strokeStyle = '#66666c';
    g.lineWidth = 1.5;
    g.beginPath();
    g.roundRect(-9, -15, 18, 20, 4);
    g.fill();
    g.stroke();
    g.fillStyle = on > 0.5 ? '#fff6dc' : '#55524a';
    g.beginPath();
    g.ellipse(0, 6, 10, 4, 0, 0, 2 * Math.PI);
    g.fill();
    g.restore();
  }

  function fit(g: G, s: string, max: number, size: number, weight: string): string {
    g.font = `${weight} ${size}px ${SANS}`;
    // Lange Namen erst kleiner, dann gekürzt.
    if (g.measureText(s).width > max) g.font = `${weight} ${(size = Math.max(13, (size * max) / g.measureText(s).width))}px ${SANS}`;
    if (g.measureText(s).width <= max + 0.5) return s;
    let cut = [...s];
    while (cut.length > 1 && g.measureText(`${cut.join('')}…`).width > max) cut = cut.slice(0, -1);
    return `${cut.join('')}…`;
  }

  function drawName(g: G, c: Column, t: number) {
    const k = smooth(0.25, 0.6, t - atOf.get(c.place)!);
    if (!k) return;
    g.globalAlpha = k;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    const y = floor + 20 + nameSize;
    g.fillStyle = c.place === 1 ? '#ffe2a0' : CREAM;
    g.fillText(fit(g, c.place > 3 ? `${c.place}. ${c.name}` : c.name, colW - 6, nameSize, '700'), c.x, y);
    g.fillStyle = CREAM;
    const points = formatPoints(c.total);
    g.fillText(fit(g, points, colW - 6, nameSize * 0.94, '500'), c.x, y + nameSize * 1.15);
    g.globalAlpha = 1;
  }

  function drawRest(g: G, t: number) {
    g.globalAlpha = smooth(1.2, 1.7, t);
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#cfc5ab';
    g.fillText(fit(g, rest.map((r) => `${r.place}. ${r.name} ${formatPoints(r.total)}`).join('  ·  '), W - 24, 16, '500'), W / 2, floor + 20 + nameSize * 2.15 + 26);
    g.globalAlpha = 1;
  }

  /** Konfetti aus Kreuz, Pik, Herz und Karo. */
  function drawConfetti(g: G, t: number) {
    const count = clamp(Math.round(W / 7), 60, 150);
    for (let i = 0; i < count; i++) {
      const own = t - rand(i, 1) * 1.8;
      if (own < 0) continue;
      const y = -20 + own * mix(130, 260, rand(i, 2)) * clamp(H / 700, 0.6, 1.2);
      if (y > H + 20) continue;
      const x = W * rand(i, 3) + Math.sin(own * 2.2 + i) * 22;
      const s = mix(5, 9, rand(i, 4));
      g.save();
      g.translate(x, y);
      g.rotate(own * mix(-2.5, 2.5, rand(i, 5)) + i);
      // Dreht sich um die eigene Achse wie ein Papierschnipsel.
      g.scale(s * Math.cos(own * mix(2, 5, rand(i, 6)) + i), s);
      g.fillStyle = [GOLD, CREAM, '#e8735f', '#ffe2a0'][i % 4]!;
      suit(g, Math.floor(rand(i, 7) * 4));
      g.fill();
      g.restore();
    }
  }

  function suit(g: G, kind: number) {
    g.beginPath();
    if (kind === 0) {
      g.moveTo(0, -1.2);
      g.lineTo(0.9, 0);
      g.lineTo(0, 1.2);
      g.lineTo(-0.9, 0);
      g.closePath();
      return;
    }
    if (kind === 3) {
      for (const [x, y] of [[0, -0.55], [-0.55, 0.25], [0.55, 0.25]] as const) {
        g.moveTo(x + 0.5, y);
        g.arc(x, y, 0.5, 0, 2 * Math.PI);
      }
    } else {
      // Pik ist ein Herz auf dem Kopf mit Fuß.
      const f = kind === 1 ? 1 : -1;
      g.moveTo(0, f);
      g.bezierCurveTo(-1.6, -0.1 * f, -0.9, -1.2 * f, 0, -0.45 * f);
      g.bezierCurveTo(0.9, -1.2 * f, 1.6, -0.1 * f, 0, f);
      if (kind === 1) return;
    }
    g.moveTo(0, 0.1);
    g.lineTo(0.35, 1.15);
    g.lineTo(-0.35, 1.15);
    g.closePath();
  }

  return { draw, timeline, layout };
}
