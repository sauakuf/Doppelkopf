/**
 * Zeichnung des Bretts: ein Stern mit einem Arm je Spieler (zu zweit das Brett für vier), jeder Arm 16 Felder lang.
 * In der Mitte der Armspitze liegt der Start, dahinter führen die vier Zielfelder nach innen, neben dem Arm steht der
 * Zwinger. Einheit ist ein Feldabstand, die Mitte ist (0, 0), und `pov` sitzt unten.
 */
import { GOALS, HOME, spacing, startOf, toStart, trackLength } from './engine';

export interface Point {
  x: number;
  y: number;
}
/** Felder je Arm und Länge einer Seite. */
const ARM = 16;
const SIDE = 7;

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

export function geometry(players: number, pawnsEach: number, pov = 0): Geometry {
  const arms = players === 2 ? 4 : players;
  const step = (2 * Math.PI) / arms;
  const tip = 1 / Math.tan(Math.PI / arms) + SIDE;
  const armOf = (seat: number) => startOf(seat, players) / ARM;
  // Auf dem Bildschirm zeigt y nach unten: Größere Winkel laufen im Uhrzeigersinn, 90° ist unten.
  const angle = (arm: number) => Math.PI / 2 + (arm - armOf(pov)) * step;
  const at = (a: number, out: number, side: number): Point => ({ x: Math.cos(a) * out - Math.sin(a) * side, y: Math.sin(a) * out + Math.cos(a) * side });

  const track = Array.from({ length: arms * ARM }, (_, i) => {
    const arm = Math.floor((i + ARM / 2 - 1) / ARM);
    const o = i - arm * ARM;
    return at(angle(arm), tip - Math.max(0, Math.abs(o) - 1), Math.sign(o));
  });
  const seats = Array.from({ length: players }, (_, s) => angle(armOf(s)));
  const goals = seats.map((a) => Array.from({ length: GOALS }, (_, i) => at(a, tip - 1 - i, 0)));
  const away = { 3: 4.6, 4: 6.6, 5: 6.7, 6: 7 }[arms]!;
  const homes = seats.map((a) => {
    const center = at(a - step / 2, away, 0);
    const d = 0.72;
    const slots = [[-d, -d], [d, -d], [-d, d], [d, d], [0, 0]].slice(0, pawnsEach);
    // Fünf Figuren stehen wie auf einem Würfel, etwas weiter auseinander.
    const k = pawnsEach > GOALS ? 1.12 : 1;
    return { center, radius: pawnsEach > GOALS ? 1.95 : 1.8, slots: slots.map(([x, y]) => ({ x: center.x + x! * k, y: center.y + y! * k })) };
  });
  const edge = [...track.map((p) => ({ ...p, r: 0.75 })), ...homes.map((h) => ({ ...h.center, r: h.radius + 0.2 }))];
  const x0 = Math.min(...edge.map((p) => p.x - p.r));
  const x1 = Math.max(...edge.map((p) => p.x + p.r));
  const y0 = Math.min(...edge.map((p) => p.y - p.r));
  const y1 = Math.max(...edge.map((p) => p.y + p.r));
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
