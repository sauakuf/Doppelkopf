/** Zeichnet das Siegerbild eines Turniers zum Verschicken: Siegertreppchen und Gesamtwertung. */
import { FONTS, GREEN, INK, PAPER, SANS, SERIF, SOFT, fitText } from './headline-image';
import { tableGameName } from './net/stammtisch';
import { formatPoints } from './points';
import { dayLabel, dayOf } from './stammtisch-day';
import { type Turnier, type TurnierRow, dealsPerRound, standings } from './turnier';

const W = 1080;
const PAD = 72;
const RIGHT = W - PAD;
const GOLD = '#d8b46a';
/** Farbe der Stufe je Platz. */
const STEP = ['#d8b46a', '#b9bcc0', '#c08a5a'];
/** Höhe der Stufe je Platz. */
const STEP_H = [300, 220, 165];
/** So viele stehen in der Liste unter dem Treppchen. */
const LIST_MAX = 13;

const dayOfTurnier = (t: Turnier) => dayOf(new Date(t.ended ?? t.created).toISOString());
const facts = (t: Turnier) => `${t.players.length} Spieler · ${t.played.length} ${t.played.length === 1 ? 'Runde' : 'Runden'} zu ${dealsPerRound(t)} Spielen`;
const placed = (r: TurnierRow) => `${r.place}. ${r.name} ${formatPoints(r.points)}`;

/** Wer gewonnen hat, bei völligem Gleichstand alle. */
export const winners = (rows: readonly TurnierRow[]): string => {
  const names = rows.filter((r) => r.place === 1).map((r) => r.name);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} und ${names.at(-1)}` : (names[0] ?? '');
};

/** Was auf dem Bild steht, als Text (für Vorlesen und zum Verschicken). */
export function turnierText(t: Turnier): string {
  const rows = standings(t);
  return `${t.name}: ${winners(rows)} ${rows.filter((r) => r.place === 1).length > 1 ? 'gewinnen' : 'gewinnt'} das Turnier. ${rows.map(placed).join(', ')}.`;
}

export async function turnierImage(t: Turnier): Promise<File> {
  // Ohne geladene Schriften würde das Bild still mit Ersatzschriften gezeichnet.
  await Promise.all(FONTS.map((f) => document.fonts.load(f, 'Äg0').catch(() => [])));
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d');
  if (!g) throw new Error('Dieser Browser kann keine Bilder zeichnen.');
  const width = (font: string) => (s: string) => {
    g.font = font;
    return g.measureText(s).width;
  };
  const text = (s: string, x: number, y: number, font: string, color = INK, align: CanvasTextAlign = 'left', max = Infinity) => {
    const fitted = fitText(s, max, width(font));
    g.font = font;
    g.fillStyle = color;
    g.textAlign = align;
    g.fillText(fitted, x, y);
  };

  const rows = standings(t);
  const list = rows.slice(3);
  const shown = list.length > LIST_MAX ? list.slice(0, LIST_MAX - 1) : list;
  const lines = shown.length + (shown.length < list.length ? 1 : 0);
  const rowH = 62;
  const floor = 1010;
  const H = Math.max(1350, floor + 60 + lines * rowH + 60);

  canvas.width = W;
  canvas.height = H;
  g.fillStyle = PAPER;
  g.fillRect(0, 0, W, H);
  g.fillStyle = GREEN;
  g.fillRect(0, 0, W, 116);
  text(tableGameName(t.game), PAD, 78, `700 56px ${SERIF}`, GOLD);
  text(dayLabel(dayOfTurnier(t)), RIGHT, 74, `500 34px ${SANS}`, '#f3ead7', 'right');

  let size = 96;
  while (size > 52 && width(`700 ${size}px ${SERIF}`)(t.name) > RIGHT - PAD) size -= 4;
  text(t.name, W / 2, 232, `700 ${size}px ${SERIF}`, INK, 'center', RIGHT - PAD);
  text(facts(t), W / 2, 292, `400 38px ${SANS}`, SOFT, 'center', RIGHT - PAD);

  // Treppchen: links der Zweite, in der Mitte der Sieger, rechts der Dritte. Wer gleichauf liegt, steht gleich hoch.
  const stepW = 300;
  [0, 1, 2].forEach((i) => {
    const r = rows[i];
    if (!r) return;
    const cx = W / 2 + [0, -1, 1][i]! * (stepW + 12);
    const top = floor - STEP_H[r.place - 1]!;
    g.fillStyle = STEP[r.place - 1]!;
    g.beginPath();
    g.roundRect(cx - stepW / 2, top, stepW, floor - top, [18, 18, 0, 0]);
    g.fill();
    text(String(r.place), cx, top + 112, `700 110px ${SERIF}`, INK, 'center');
    text(r.name, cx, top - 78, `700 46px ${SANS}`, INK, 'center', stepW - 8);
    text(formatPoints(r.points), cx, top - 26, `700 44px ${SANS}`, r.points < 0 ? INK : GREEN, 'center');
    if (r.place === 1) crown(cx, top - 150);
  });
  g.fillStyle = INK;
  g.fillRect(PAD, floor, RIGHT - PAD, 4);

  /** Krone mit der Unterkante bei `y`. */
  function crown(cx: number, y: number) {
    const p = new Path2D();
    [
      [-62, 0],
      [-76, -78],
      [-36, -42],
      [0, -96],
      [36, -42],
      [76, -78],
      [62, 0],
    ].forEach(([dx, dy], i) => (i ? p.lineTo(cx + dx!, y + dy!) : p.moveTo(cx + dx!, y + dy!)));
    p.closePath();
    g!.fillStyle = GOLD;
    g!.fill(p);
    g!.strokeStyle = '#8a6420';
    g!.lineWidth = 5;
    g!.lineJoin = 'round';
    g!.stroke(p);
  }

  shown.forEach((r, i) => {
    const y = floor + 60 + i * rowH;
    if (i) {
      g.fillStyle = 'rgba(34, 29, 20, 0.2)';
      g.fillRect(PAD, y, RIGHT - PAD, 2);
    }
    text(`${r.place}.`, PAD + 62, y + 44, `500 38px ${SANS}`, SOFT, 'right');
    text(r.name, PAD + 86, y + 44, `700 38px ${SANS}`, INK, 'left', 620);
    text(formatPoints(r.points), RIGHT, y + 44, `700 38px ${SANS}`, INK, 'right');
  });
  if (shown.length < list.length) text(`und ${list.length - shown.length} weitere`, PAD + 86, floor + 60 + shown.length * rowH + 44, `400 34px ${SANS}`, SOFT);

  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  if (!blob) throw new Error('Das Bild ließ sich nicht erzeugen.');
  return new File([blob], `turnier-siegerbild-${dayOfTurnier(t)}.png`, { type: 'image/png' });
}
