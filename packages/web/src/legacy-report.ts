import { type Contract, type SessionState, type SoloKind, type StatMode, roundPoints } from '@doppelkopf/engine';
import type { ArchivedRound, GameDigest } from './persist';

/**
 * Legacy-Spielbericht: die Punktetabelle des alten Doppelkopf-Programms als Text mit Tabulatoren.
 *
 *   Punkte  Solo                 Anna  Ben  Cleo  Dirk
 *   2       Gesund               2     2    -2    -2
 *   2       Reines Farbsolo Pik  0     8    -4    -4
 *   …
 *   44                           14    10   -40   16
 *
 * Je Spiel eine Zeile: Spielwert (Punkte je Gegenspieler, beim Solo ohne Verdreifachung), Spielart und der
 * laufende Stand aller Teilnehmer. Die letzte Zeile hat keine Spielart: Summe der Spielwerte und Endstand.
 * Gaben ohne Spiel (geschmissen, Armut nicht mitgenommen) stehen nicht darin.
 */
export interface LegacyReport {
  players: string[];
  rows: LegacyRow[];
  /** Endstand je Teilnehmer (letzte Zeile). */
  totals: number[];
}

export interface LegacyRow {
  /** Spielwert; null bei Zeilen, die kein Spiel sind (Pflichtsolo-Ausgleich). */
  punkte: number | null;
  spiel: string;
  /** Laufender Stand nach dieser Zeile. */
  standing: number[];
}

/** Spielarten, wie das alte Programm sie schreibt (ohne Umlaute, damit jede Kodierung passt). */
const SOLO: Record<SoloKind, string> = {
  normal: 'Trumpfsolo',
  karo: 'Farbsolo Karo',
  herz: 'Farbsolo Herz',
  pik: 'Farbsolo Pik',
  kreuz: 'Farbsolo Kreuz',
  'rein-karo': 'Reines Farbsolo Karo',
  'rein-herz': 'Reines Farbsolo Herz',
  'rein-pik': 'Reines Farbsolo Pik',
  'rein-kreuz': 'Reines Farbsolo Kreuz',
  damen: 'Damensolo',
  buben: 'Bubensolo',
  'buben-damen': 'Buben-Damen-Solo',
  koehler: 'Koehler',
  fleischlos: 'Fleischloser',
  asse: 'Assesolo',
  zehnen: 'Zehnensolo',
  koenige: 'Koenigssolo',
  neunen: 'Neunensolo',
};

/** Soloart zu einem Namen aus einem Bericht; null, wenn sie nicht zu erkennen ist. */
export function soloKindOf(label: string): SoloKind | null {
  const plain = (t: string) => t.toLowerCase().replace(/ö/g, 'oe').replace(/[^a-z]/g, '');
  const l = plain(label);
  const hit = (Object.keys(SOLO) as SoloKind[]).find((k) => plain(SOLO[k]) === l);
  return hit ?? (l.startsWith('fleischlos') ? 'fleischlos' : null);
}

const PENALTY_LABEL = 'Pflichtsolo-Ausgleich';

/** Spielart im Legacy-Format; '' für Gaben ohne Spiel. */
export function legacyLabel(c: Contract): string {
  switch (c.type) {
    case 'normal':
      return 'Gesund';
    case 'hochzeit':
      return 'Hochzeit';
    case 'stille-hochzeit':
      return 'Stille Hochzeit';
    case 'armut':
      return `Armut (${c.cardCount})`;
    case 'solo':
      return SOLO[c.kind];
    case 'geschmissen':
      return '';
  }
}

/** Spielwert eines Spiels: was ein Gegenspieler bekommt bzw. zahlt (kleinster Betrag ungleich 0). */
function legacyValue(scores: readonly number[]): number {
  const abs = scores.map((n) => Math.abs(n)).filter((n) => n > 0);
  return abs.length ? Math.min(...abs) : 0;
}

/** Baut den Bericht aus Punkten je Spiel. `kinds[i] === ''` heißt: kein Spiel, keine Zeile. */
function build(players: string[], kinds: readonly string[], scores: readonly number[][], totals: readonly number[]): LegacyReport {
  const running = players.map(() => 0);
  const rows: LegacyRow[] = [];
  kinds.forEach((spiel, i) => {
    const row = scores[i] ?? [];
    players.forEach((_, p) => (running[p]! += row[p] ?? 0));
    if (!spiel) return;
    rows.push({ punkte: legacyValue(row), spiel, standing: running.map(roundPoints) });
  });
  // Pflichtsolo-Ausgleich (oder anderes, das nur im Endstand steckt) als eigene Zeile ohne Spielwert.
  const rest = players.map((_, p) => roundPoints((totals[p] ?? 0) - running[p]!));
  if (rest.some((n) => n !== 0)) rows.push({ punkte: null, spiel: PENALTY_LABEL, standing: totals.map(roundPoints) });
  return { players, rows, totals: totals.map(roundPoints) };
}

/** Legacy-Bericht einer Spielrunde. Teilnehmer in Tischreihenfolge, `me` heißt `myName`. */
export function sessionToLegacy(s: SessionState, myName = 'Ich', me = 0): LegacyReport {
  const players = s.players.map((p, i) => (i === me ? myName : p.name));
  const scores = s.games.map((g) => {
    const row = s.players.map(() => 0);
    g.seatPlayers.forEach((p, seat) => (row[p]! += g.report.result.scores[seat]!));
    return row;
  });
  return build(players, s.games.map((g) => legacyLabel(g.report.contract)), scores, s.totals);
}

/** Legacy-Bericht einer gespeicherten Runde; null bei älteren Einträgen ohne Spielarten. */
export function archivedToLegacy(a: ArchivedRound): LegacyReport | null {
  if (!a.kinds || !a.scores || a.kinds.length !== a.scores.length) return null;
  return build(
    a.players.map((p, i) => (i === 0 && a.myName ? a.myName : p.name)),
    a.kinds,
    a.scores,
    a.players.map((p) => p.total),
  );
}

const num = (n: number) => String(roundPoints(n)).replace('.', ',');

/** Als Text mit Tabulatoren, wie das alte Programm ihn schreibt. */
export function formatLegacy(r: LegacyReport): string {
  const sum = r.rows.reduce((a, row) => a + (row.punkte ?? 0), 0);
  const lines = [
    ['Punkte', 'Solo', ...r.players],
    ...r.rows.map((row) => [row.punkte === null ? '' : num(row.punkte), row.spiel, ...row.standing.map(num)]),
    [num(sum), '', ...r.totals.map(num)],
  ];
  return lines.map((l) => l.join('\t')).join('\n') + '\n';
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Dateiname wie beim alten Programm: Spielbericht-2024_12_12-21_46_18-Internet.txt */
export function legacyFilename(when: Date, online: boolean): string {
  const d = `${when.getFullYear()}_${pad(when.getMonth() + 1)}_${pad(when.getDate())}`;
  const t = `${pad(when.getHours())}_${pad(when.getMinutes())}_${pad(when.getSeconds())}`;
  return `Spielbericht-${d}-${t}-${online ? 'Internet' : 'Lokal'}.txt`;
}

/** Zeitpunkt aus dem Dateinamen (Ortszeit), sonst null. */
export function dateFromLegacyFilename(name: string): Date | null {
  const m = /(\d{4})_(\d{2})_(\d{2})-(\d{2})_(\d{2})_(\d{2})/.exec(name);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number) as [number, number, number, number, number, number];
  const date = new Date(y, mo - 1, d, h, mi, s);
  return Number.isNaN(date.getTime()) ? null : date;
}

const parseNum = (t: string): number | null => {
  const v = t.trim().replace(',', '.');
  if (!/^[+\-−]?\d+(\.\d+)?$/.test(v)) return null;
  return Number(v.replace('−', '-'));
};

/** Liest einen Legacy-Bericht. Wirft mit einer verständlichen Meldung, wenn der Text keiner ist. */
export function parseLegacy(text: string): LegacyReport {
  const lines = text
    .replace(/^\ufeff/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim() !== '');
  const head = lines[0]?.split('\t');
  if (!head || head.length < 6 || head[0]!.trim() !== 'Punkte') {
    throw new Error('Das ist kein Legacy-Spielbericht: Die erste Zeile muss mit „Punkte“ und „Solo“ beginnen, getrennt durch Tabulatoren.');
  }
  const players = head.slice(2).map((n) => n.trim());
  if (players.some((n) => !n)) throw new Error('In der Kopfzeile fehlt ein Spielername.');
  const rows: LegacyRow[] = [];
  let totals: number[] | null = null;
  lines.slice(1).forEach((line, i) => {
    const cells = line.split('\t');
    const standing = players.map((_, p) => parseNum(cells[p + 2] ?? ''));
    if (standing.some((n) => n === null)) throw new Error(`Zeile ${i + 2}: Es fehlt ein Punktestand.`);
    const spiel = (cells[1] ?? '').trim();
    const punkte = parseNum(cells[0] ?? '');
    if (!spiel) {
      totals = standing as number[];
      return;
    }
    if (totals) throw new Error(`Zeile ${i + 2}: Nach der Summenzeile darf kein Spiel mehr folgen.`);
    rows.push({ punkte, spiel, standing: standing as number[] });
  });
  if (rows.length === 0) throw new Error('Der Bericht enthält kein Spiel.');
  return { players, rows, totals: totals ?? rows[rows.length - 1]!.standing };
}

/** Punkte je Zeile aus dem laufenden Stand. */
export function legacyScores(r: LegacyReport): number[][] {
  let prev = r.players.map(() => 0);
  return r.rows.map((row) => {
    const d = row.standing.map((n, p) => roundPoints(n - prev[p]!));
    prev = row.standing;
    return d;
  });
}

/** Grobe Spielart aus dem Legacy-Namen, aus Sicht eines Teilnehmers mit `points` bei Spielwert `value`. */
function modeOf(spiel: string, points: number, value: number | null): StatMode | null {
  const s = spiel.toLowerCase();
  if (s.startsWith('gesund') || s.startsWith('normal')) return 'normal';
  if (s.startsWith('stille hochzeit') || /solo|fleischlos|k(oe|ö)hler/.test(s)) {
    return value && Math.abs(points) > value * 1.5 ? 'solo-solist' : 'solo-gegner';
  }
  if (s.startsWith('hochzeit')) return 'hochzeit';
  // Armut: wer arm war und wer mitgenommen hat, steht nicht im Bericht.
  return null;
}

/**
 * Macht aus einem Legacy-Bericht eine gespeicherte Runde für den Verlauf. `me` ist der Teilnehmer,
 * der du bist; er kommt an die erste Stelle und heißt „Du“.
 */
export function legacyToArchived(r: LegacyReport, me: number, endedAt: Date, online = false): ArchivedRound {
  const order = [me, ...r.players.map((_, p) => p).filter((p) => p !== me)];
  const scores = legacyScores(r);
  const games = r.rows.filter((row) => row.spiel !== PENALTY_LABEL);
  const gameScores = scores.filter((_, i) => r.rows[i]!.spiel !== PENALTY_LABEL);
  const me0: GameDigest[] = games.map((row, i) => {
    const pts = gameScores[i]![me]!;
    return { mode: modeOf(row.spiel, pts, row.punkte), won: pts > 0, points: pts, announced: false };
  });
  return {
    endedAt: endedAt.toISOString(),
    games: games.length,
    endedEarly: false,
    players: order.map((p) => ({ name: p === me ? 'Du' : r.players[p]!, total: r.totals[p]! })),
    me: me0,
    scores: gameScores.map((row) => order.map((p) => row[p]!)),
    kinds: games.map((row) => row.spiel),
    imported: true,
    myName: r.players[me],
    online,
  };
}
