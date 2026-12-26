/**
 * Zeichnung des Bretts, schräg von oben gesehen: ein Stern mit einem Arm je Spieler (zu zweit das Brett für vier). Die Laufbahn
 * knickt alle vier Felder, damit sich Züge in Viererschritten zählen lassen: 0 ist der Start an der Armspitze, 4 und 12 sind
 * die Schultern des Arms, 8 liegt innen zwischen zwei Armen. Vom Start führen die vier Zielfelder nach innen.
 * Einheit ist ein Feldabstand, die Mitte ist (0, 0), und `pov` sitzt unten. In der Höhe ist alles mit `TILT` gestaucht;
 * die Figuren stehen aufrecht darauf.
 */
import { GOALS, HOME, spacing, startOf, toStart, trackLength } from './engine';

export interface Point {
  x: number;
  y: number;
}
/** Felder je Arm und auf jeder Geraden. */
const ARM = 16;
export const LEG = 4;
/** So flach liegt das Brett: Ein Kreis darauf erscheint als Ellipse mit dieser Höhe. */
export const TILT = 0.8;
/** Höhe einer Figur über ihrem Feld. */
export const PAWN_HEIGHT = 1.2;

/**
 * Form je Zahl der Arme: `tip` ist der Abstand des Starts von der Mitte, `slope` der Winkel, mit dem die Armspitze abfällt,
 * `home` der Abstand des Zwingers. Bei fünf und sechs Armen liegen die Zwinger innen, dort ist Platz, und die Felder bleiben groß.
 */
const FORMS: Record<number, { tip: number; slope: number; home: number }> = {
  3: { tip: 7.25, slope: 30, home: 6.3 },
  4: { tip: 7.85, slope: 15, home: 8.94 },
  5: { tip: 10.3, slope: 20, home: 3.55 },
  6: { tip: 11.8, slope: 20, home: 4.88 },
};

export interface Geometry {
  track: Point[];
  /** Je Platz die Zielfelder, das erste liegt am Start. */
  goals: Point[][];
  /** Je Platz Mitte des Zwingers und seine Plätze. */
  homes: { center: Point; radius: number; slots: Point[] }[];
  viewBox: string;
  /** Breite durch Höhe. */
  ratio: number;
}

export function geometry(players: number, pawnsEach: number, pov = 0, goalCells = GOALS): Geometry {
  const arms = players === 2 ? 4 : players;
  const step = (2 * Math.PI) / arms;
  const { tip, slope, home } = FORMS[arms]!;
  const armOf = (seat: number) => startOf(seat, players) / ARM;
  // Auf dem Bildschirm zeigt y nach unten: Größere Winkel laufen im Uhrzeigersinn, 90° ist unten.
  const angle = (arm: number) => Math.PI / 2 + (arm - armOf(pov)) * step;
  const flat = (p: Point): Point => ({ x: p.x, y: p.y * TILT });
  const at = (a: number, out: number, side: number): Point => flat({ x: Math.cos(a) * out - Math.sin(a) * side, y: Math.sin(a) * out + Math.cos(a) * side });

  // Ein halber Arm von der Spitze über die Schulter bis zum inneren Knick auf der Grenze zum nächsten Arm.
  const fall = (slope * Math.PI) / 180;
  const shoulder = { out: tip - LEG * Math.sin(fall), side: LEG * Math.cos(fall) };
  const along = shoulder.out * Math.cos(step / 2) + shoulder.side * Math.sin(step / 2);
  const inner = along - Math.sqrt(along ** 2 - shoulder.out ** 2 - shoulder.side ** 2 + LEG ** 2);
  const corners = [{ out: tip, side: 0 }, shoulder, { out: inner * Math.cos(step / 2), side: inner * Math.sin(step / 2) }];
  const track = Array.from({ length: arms * ARM }, (_, i) => {
    const arm = Math.floor((i + ARM / 2 - 1) / ARM);
    const o = i - arm * ARM;
    const leg = Math.min(1, Math.floor(Math.abs(o) / LEG));
    const [a, b] = [corners[leg]!, corners[leg + 1]!];
    const k = Math.abs(o) / LEG - leg;
    return at(angle(arm), a.out + (b.out - a.out) * k, Math.sign(o) * (a.side + (b.side - a.side) * k));
  });
  const seats = Array.from({ length: players }, (_, s) => angle(armOf(s)));
  const goals = seats.map((a) => Array.from({ length: goalCells }, (_, i) => at(a, tip - 1 - i, 0)));
  const homes = seats.map((a) => {
    const center = at(a - step / 2, home, 0);
    const d = 0.76;
    const slots = (pawnsEach === 2 ? [[-d, 0], [d, 0]] : pawnsEach === 3 ? [[-d, -d], [d, -d], [0, d]] : [[-d, -d], [d, -d], [-d, d], [d, d], [0, 0]]).slice(0, pawnsEach);
    // Fünf Figuren stehen wie auf einem Würfel, etwas weiter auseinander.
    const k = pawnsEach > GOALS ? 1.12 : 1;
    return { center, radius: pawnsEach > GOALS ? 1.95 : 1.8, slots: slots.map(([x, y]) => ({ x: center.x + x! * k, y: center.y + y! * k * TILT })) };
  });
  const edge = [...track.map((p) => ({ ...p, r: 0.75, up: PAWN_HEIGHT + 0.2 })), ...homes.map((h) => ({ ...h.center, r: h.radius + 0.2, up: 0 }))];
  const x0 = Math.min(...edge.map((p) => p.x - p.r));
  const x1 = Math.max(...edge.map((p) => p.x + p.r));
  const y0 = Math.min(...edge.map((p) => p.y - Math.max(p.r * TILT, p.up)));
  const y1 = Math.max(...edge.map((p) => p.y + p.r * TILT));
  const f = (x: number) => Number(x.toFixed(3));
  return { track, goals, homes, viewBox: [x0, y0, x1 - x0, y1 - y0].map(f).join(' '), ratio: (x1 - x0) / (y1 - y0) };
}

export function pointOf(g: Geometry, seat: number, pawn: number, pos: number): Point {
  if (pos === HOME) return g.homes[seat]!.slots[pawn]!;
  const L = g.track.length;
  return pos >= L ? g.goals[seat]![pos - L]! : g.track[pos]!;
}

/** Alle Felder eines Zuges von `from` bis `to`, für die Spur auf dem Brett. */
export function pathCells(players: number, seat: number, from: number, to: number, by: number): number[] {
  const L = trackLength(players);
  if (from === HOME || by === 0) return [from, to];
  if (from >= L) return Array.from({ length: by + 1 }, (_, i) => from + i);
  const home = to >= L ? toStart(from, seat, players) : Infinity;
  return Array.from({ length: Math.abs(by) + 1 }, (_, i) => (i <= home ? (from + Math.sign(by) * i + L) % L : L + i - home - 1));
}

export const isStartCell = (cell: number, players: number): boolean => cell % spacing(players) === 0;
