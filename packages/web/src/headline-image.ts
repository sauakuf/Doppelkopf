/** Zeichnet die Schlagzeile des Abends als Bild zum Verschicken: Schlagzeile, Punktekurve, Endstand und Titel. */
import type { SessionState } from '@doppelkopf/engine';
import { markerPath, seriesStyle } from './components/LineChart';
import { eveningCurve, eveningFacts, eveningTitles } from './evening';
import { type Pasts, eveningHeadline, imageNames } from './evening-headline';
import { formatPoints } from './points';
import { dayLabel, dayOf } from './stammtisch-day';

const W = 1080;
const PAD = 72;
const RIGHT = W - PAD;
export const INK = '#221d14';
export const SOFT = '#5c5240';
export const PAPER = '#f6efdf';
export const GREEN = '#1d5537';
export const SERIF = "'Alegreya SC', Georgia, serif";
export const SANS = "'Alegreya Sans', 'Segoe UI', system-ui, sans-serif";
export const FONTS = [`700 40px ${SERIF}`, `400 40px ${SANS}`, `500 40px ${SANS}`, `700 40px ${SANS}`];

/** Bricht an Leerzeichen um; `width` misst einen Text. Ein einzelnes zu langes Wort bleibt ganz. */
export function wrapWords(text: string, max: number, width: (s: string) => number): string[] {
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const longer = lines.length ? `${lines.at(-1)} ${word}` : word;
    if (lines.length && width(longer) <= max) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
}

/** Kürzt mit „…“, bis der Text passt. */
export function fitText(text: string, max: number, width: (s: string) => number): string {
  if (width(text) <= max) return text;
  const chars = [...text];
  while (chars.length > 1 && width(`${chars.join('').trimEnd()}…`) > max) chars.pop();
  return `${chars.join('').trimEnd()}…`;
}

/** Was auf dem Bild steht, als Text (für Vorlesen und zum Prüfen). */
export function headlineText(s: SessionState, myName?: string, past?: Pasts): string {
  const { title, detail } = eveningHeadline(s, myName, past);
  const names = imageNames(s, myName);
  const titles = eveningTitles(eveningFacts(s));
  return `${title}. ${detail} ${ranking(s).map((p) => `${names[p]} ${formatPoints(s.totals[p]!)}, ${titles[p]!.name}`).join('; ')}.`;
}

const ranking = (s: SessionState) => s.players.map((_, p) => p).sort((a, b) => s.totals[b]! - s.totals[a]!);

/** Das fertige PNG. `now` ist der Zeitpunkt des Rundenendes; bis 5 Uhr früh steht der Vortag darauf. */
export async function headlineImage(s: SessionState, myName?: string, past?: Pasts, now = new Date()): Promise<File> {
  // Ohne geladene Schriften würde das Bild still mit Ersatzschriften gezeichnet.
  await Promise.all(FONTS.map((f) => document.fonts.load(f, 'Äg0').catch(() => [])));
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d');
  if (!g) throw new Error('Dieser Browser kann keine Bilder zeichnen.');
  const width = (font: string) => (t: string) => {
    g.font = font;
    return g.measureText(t).width;
  };
  const text = (t: string, x: number, y: number, font: string, color = INK, align: CanvasTextAlign = 'left') => {
    g.font = font;
    g.fillStyle = color;
    g.textAlign = align;
    g.fillText(t, x, y);
  };

  const { title, detail } = eveningHeadline(s, myName, past);
  const names = imageNames(s, myName);
  const titles = eveningTitles(eveningFacts(s));
  const curve = eveningCurve(s);
  const day = dayOf(now.toISOString());

  // Schlagzeile so groß wie möglich, höchstens drei Zeilen; ein sehr langer Name verkleinert sie weiter.
  let size = 124;
  let lines: string[];
  for (;;) {
    const w = width(`700 ${size}px ${SERIF}`);
    lines = wrapWords(title, RIGHT - PAD, w);
    if (size <= 44 || (lines.length <= 3 && lines.every((l) => w(l) <= RIGHT - PAD))) break;
    size -= 4;
  }
  const detailFont = `400 42px ${SANS}`;
  const details = wrapWords(detail, RIGHT - PAD, width(detailFont));

  const lineH = Math.round(size * 0.98);
  const headTop = 190;
  const detailTop = headTop + lines.length * lineH + 50;
  const chartTop = detailTop + details.length * 50 + 6;
  const chartH = 330;
  const rowsTop = chartTop + chartH + 34;
  const rowH = 112;
  const H = Math.max(1350, rowsTop + s.players.length * rowH + 40);
  // Bleibt Platz, bekommt ihn die Kurve.
  const spare = H - (rowsTop + s.players.length * rowH + 40);

  canvas.width = W;
  canvas.height = H;
  g.fillStyle = PAPER;
  g.fillRect(0, 0, W, H);
  g.fillStyle = GREEN;
  g.fillRect(0, 0, W, 116);
  text('Doppelkopf', PAD, 78, `700 56px ${SERIF}`, '#d8b46a');
  text(`${dayLabel(day)} · ${s.games.length} Runden`, RIGHT, 74, `500 34px ${SANS}`, '#f3ead7', 'right');

  lines.forEach((l, i) => text(fitText(l, RIGHT - PAD, width(`700 ${size}px ${SERIF}`)), PAD, headTop + (i + 0.72) * lineH, `700 ${size}px ${SERIF}`));
  details.forEach((l, i) => text(l, PAD, detailTop + i * 50, detailFont, SOFT));

  // Punktekurve ohne Beschriftung der Spiele: Hier zählt der Verlauf, die Namen stehen darunter.
  const ys = curve.lines.flatMap((l) => l.map((p) => p.y));
  const hi = Math.max(1, ...ys);
  const lo = Math.min(-1, ...ys);
  const chartBottom = chartTop + chartH + spare;
  const sx = (x: number) => PAD + 14 + (x / (curve.xLabels.length - 1)) * (RIGHT - PAD - 28);
  const sy = (y: number) => chartTop + 14 + ((hi - y) / (hi - lo)) * (chartBottom - chartTop - 28);
  g.strokeStyle = 'rgba(34, 29, 20, 0.35)';
  g.lineWidth = 2;
  g.setLineDash([10, 8]);
  g.beginPath();
  g.moveTo(PAD, sy(0));
  g.lineTo(RIGHT, sy(0));
  g.stroke();
  const order = ranking(s);
  g.lineJoin = 'round';
  // Der Sieger zuletzt, damit seine Linie obenauf liegt.
  for (const p of [...order].reverse()) {
    const style = seriesStyle(p);
    g.strokeStyle = style.color;
    g.lineWidth = p === order[0] ? 8 : 5;
    g.setLineDash(style.dash ? style.dash.split(' ').map((n) => Number(n) * 3) : []);
    g.beginPath();
    curve.lines[p]!.forEach((pt, i) => (i ? g.lineTo(sx(pt.x), sy(pt.y)) : g.moveTo(sx(pt.x), sy(pt.y))));
    g.stroke();
    const end = curve.lines[p]!.at(-1)!;
    marker(p, sx(end.x), sy(end.y), 14);
  }

  function marker(p: number, x: number, y: number, r: number) {
    const path = new Path2D(markerPath(seriesStyle(p).marker, x, y, r));
    g!.setLineDash([]);
    g!.fillStyle = seriesStyle(p).color;
    g!.fill(path);
    g!.strokeStyle = PAPER;
    g!.lineWidth = 3;
    g!.stroke(path);
  }

  order.forEach((p, i) => {
    const y = rowsTop + spare + i * rowH;
    g.fillStyle = 'rgba(34, 29, 20, 0.2)';
    g.fillRect(PAD, y, RIGHT - PAD, 2);
    marker(p, PAD + 18, y + 56, 16);
    const nameFont = `700 42px ${SANS}`;
    const titleFont = `700 40px ${SERIF}`;
    const points = formatPoints(s.totals[p]!);
    const pointsFont = `700 54px ${SANS}`;
    const max = RIGHT - PAD - 56 - width(pointsFont)(points) - 24;
    const t = titles[p]!;
    const tw = width(titleFont)(t.name);
    const name = fitText(names[p]!, max - tw - 28, width(nameFont));
    text(name, PAD + 56, y + 50, nameFont);
    text(t.name, PAD + 56 + width(nameFont)(name) + 28, y + 50, titleFont, GREEN);
    text(fitText(t.detail, max, width(`400 34px ${SANS}`)), PAD + 56, y + 92, `400 34px ${SANS}`, SOFT);
    text(points, RIGHT, y + 74, pointsFont, INK, 'right');
  });

  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  if (!blob) throw new Error('Das Bild ließ sich nicht erzeugen.');
  return new File([blob], `doppelkopf-schlagzeile-${day}.png`, { type: 'image/png' });
}
