import { type GameState, SEATS, type SessionGame, type SessionState, type SoloKind, isStandingIn, cardId, levelIndex, roundsBegun } from '@doppelkopf/engine';
import { soloKindOf } from './legacy-report';
import { type ArchivedRound, type GameDigest, loadArchive } from './persist';
import { readJson, writeJson } from './storage';

/**
 * Daten für den Jahresrückblick: jede Partie (Spielrunde) dieses Geräts, gegen Computer und online, mit allem, was
 * die Auswertung braucht (Runde, Spielart, Parteien, Ansagen, Punkte), aber ohne Karten. Geschrieben wird nach
 * jedem Spiel, damit auch abgebrochene Partien zählen. Partien von vor dieser Aufzeichnung kommen aus dem Archiv
 * (`doppelkopf.rounds.v1`) und aus eingelesenen Spielberichten; was dort fehlt, ist erschlossen (`est`).
 */
export interface YearRound {
  /** Kennzeichen der Partie (aus dem ersten Blatt bzw. dem Inhalt des Berichts). */
  id: string;
  /** Beginn der Aufzeichnung (ISO). Die Spiele zählen ihre Zeit in Sekunden ab hier. */
  t: string;
  /** Teilnehmer in Tischreihenfolge; `me` ist der eigene Platz. */
  names: string[];
  me: number;
  /** Je Teilnehmer: Stärke des Computers, '?' für Computer unbekannter Stärke, null für Menschen. */
  bots: (string | null)[];
  /** Runden der Partie (vorgesehen, bei vorzeitigem Ende die gespielten). */
  rounds: number;
  games: YearGame[];
  /** Zu Ende gespielt; dann mit Endstand. */
  done?: boolean;
  totals?: number[];
  /** Vom Computer vertretene Spiele je Teilnehmer (Zwischenstand, um neue zu erkennen). */
  stood?: number[];
  /** Aus Archiv oder Spielbericht: Runde, Solospieler, Parteien und Pflichtsolo sind erschlossen. */
  est?: 'archiv' | 'bericht';
}

export type YearKind = 'normal' | 'hochzeit' | 'armut' | 'stille' | 'solo' | 'kein';

export interface YearGame {
  /** Sekunden seit Beginn der Aufzeichnung der Partie. */
  s: number;
  /** Runde innerhalb der Partie, ab 1. */
  r: number;
  k: YearKind;
  /** Art des Solos (fehlt, wenn unbekannt) und Solospieler (Teilnehmer). */
  solo?: SoloKind;
  by?: number;
  pflicht?: boolean;
  /** Punkte je Teilnehmer, null = ausgesetzt oder unbekannt. */
  pts: (number | null)[];
  /** Teilnehmer der Re-Partei (bei erschlossenen Spielen: der einen Partei); fehlt, wenn unbekannt. */
  re?: number[];
  /** Sieger: 're', 'kontra', niemand (null); fehlt, wenn unbekannt. */
  win?: 're' | 'kontra' | null;
  /** Höchste eigene Ansage je Teilnehmer: 0 = Re/Kontra … 4 = schwarz, -1 = angesagt, Stufe unbekannt. */
  ann?: [player: number, level: number][];
  /** Teilnehmer, für die (zeitweise) ein Computer gespielt hat. */
  bot?: number[];
}

const KEY = 'doppelkopf.year.v1';
/** So viele Partien bleiben höchstens gespeichert (je nach Länge einige Kilobyte). */
const MAX_ROUNDS = 600;

export function loadYearRounds(): YearRound[] {
  const raw = readJson<unknown>(KEY);
  return Array.isArray(raw) ? (raw as YearRound[]).filter((r) => r && typeof r.id === 'string' && Array.isArray(r.names) && Array.isArray(r.games)) : [];
}

/** Partien dazulegen (gleiches Kennzeichen ersetzt). Gibt false zurück, wenn der Speicher sie nicht annahm. */
export function putYearRounds(add: readonly YearRound[]): boolean {
  const ids = new Set(add.map((r) => r.id));
  const all = [...loadYearRounds().filter((r) => !ids.has(r.id)), ...add].sort((a, b) => a.t.localeCompare(b.t)).slice(-MAX_ROUNDS);
  writeJson(KEY, all);
  const kept = new Set(loadYearRounds().map((r) => r.id));
  return add.every((r) => kept.has(r.id));
}

/** Kurzes Kennzeichen eines Textes (FNV-1a, zweimal mit anderem Startwert). */
export function textId(text: string): string {
  const h = (seed: number) => {
    let x = seed;
    for (let i = 0; i < text.length; i++) x = Math.imul(x ^ text.charCodeAt(i), 16777619);
    return (x >>> 0).toString(36);
  };
  return h(2166136261) + h(1540483477);
}

/** Dieselbe Partie hat auf dem Gerät immer dasselbe Kennzeichen, auch nach Neuladen, „Doch weiterspielen“ und wenn jemand dazukommt. */
export const sessionId = (s: SessionState): string => idFrom(s, s.games[0]?.report.initialHands);
const idFrom = (s: SessionState, first: string[][] | undefined) => textId(JSON.stringify([s.players.length - (s.joined ?? []).filter((j) => j?.missed !== undefined).length, first]));

/** `sessionId`, die auch schon gilt, wenn das erste Spiel `g` zu Ende, aber noch nicht eingetragen ist. */
export const partyIdOf = (s: SessionState, g: GameState): string => (s.games.length ? sessionId(s) : idFrom(s, g.initialHands.map((h) => h.map(cardId))));

/**
 * Runde (ab 1) jedes Spiels: Geschmissenes zählt nicht mit, angehängte Pflichtsoli gehören zur letzten Runde. `joined`:
 * Wer auf einem zusätzlichen Platz dazukam, zählt erst ab dann, und seine verpassten Gaben gelten als erledigt.
 */
function roundNumbers(played: readonly boolean[], players: number, rounds: number, joined: SessionState['joined'] = []): number[] {
  const added = joined.flatMap((j) => (j?.missed === undefined ? [] : [{ games: j.games, missed: j.missed }]));
  let done = 0;
  return played.map((p, i) => {
    const later = added.filter((j) => j.games > i).length;
    const missed = added.reduce((sum, j) => sum + (j.games > i ? 0 : j.missed), 0);
    const r = Math.min(rounds, Math.floor((done + missed) / (players - later)) + 1);
    if (p) done++;
    return r;
  });
}

function yearGame({ report, seatPlayers }: SessionGame, players: number, r: number, s: number): YearGame {
  const { contract: c, result, actions } = report;
  const pts: (number | null)[] = Array.from({ length: players }, () => null);
  if (result.scoring === 'kein-spiel' || c.type === 'geschmissen') return { s, r, k: 'kein', pts };
  for (const seat of SEATS) pts[seatPlayers[seat]] = result.scores[seat];
  const level = new Map<number, number>();
  for (const a of actions) if (a.type === 'announce') level.set(seatPlayers[a.seat], Math.max(level.get(seatPlayers[a.seat]) ?? 0, levelIndex(a.level)));
  return {
    s,
    r,
    k: c.type === 'stille-hochzeit' ? 'stille' : c.type,
    ...(c.type === 'solo' ? { solo: c.kind, by: seatPlayers[c.soloist], pflicht: c.pflicht } : c.type === 'stille-hochzeit' ? { by: seatPlayers[c.soloist] } : {}),
    pts,
    re: SEATS.filter((seat) => result.parties[seat] === 're').map((seat) => seatPlayers[seat]),
    win: result.winner,
    ...(level.size ? { ann: [...level] } : {}),
  };
}

/** Partie aus der laufenden oder beendeten Spielrunde; `old` ist ihr bisheriger Eintrag (Zeiten bleiben erhalten). */
export function sessionToYear(s: SessionState, me: number, old: YearRound | null, now = new Date()): YearRound {
  const n = s.players.length;
  const t = old?.t ?? now.toISOString();
  const rounds = s.endedEarly ? Math.max(1, roundsBegun(s)) : s.settings.rounds;
  const numbers = roundNumbers(s.games.map((g) => g.report.contract.type !== 'geschmissen'), n, rounds, s.joined);
  const before = old?.games.length ?? 0;
  const seconds = Math.max(0, Math.round((now.getTime() - Date.parse(t)) / 1000));
  const stood = s.players.map((_, i) => s.standInGames?.[i] ?? 0);
  const games = s.games.map((g, i) => {
    const y = yearGame(g, n, numbers[i]!, old?.games[i]?.s ?? seconds);
    if (y.k === 'kein') return y;
    // Neue vertretene Spiele: Seit dem letzten Eintrag ist der Zähler gestiegen, das waren die jüngsten Spiele.
    // Wer erst später eingestiegen ist: Davor hat der Computer gespielt.
    const byBot = (x: number, p: number) => {
      const j = s.joined?.[p];
      return (!!j && i < j.games) || s.games.length - i <= x - Math.max(old?.stood?.[p] ?? 0, j?.stood ?? 0);
    };
    const bot = i < before ? old!.games[i]!.bot : stood.flatMap((x, p) => (y.pts[p] !== null && byBot(x, p) ? [p] : []));
    return bot?.length ? { ...y, bot } : y;
  });
  return {
    id: old?.id ?? sessionId(s),
    t,
    names: s.players.map((p) => p.name),
    me,
    bots: s.players.map((p, i) => (p.computer && !isStandingIn(s, i) ? (p.level ?? '?') : null)),
    rounds,
    games,
    ...(s.finished ? { done: true, totals: s.totals } : {}),
    ...(stood.some(Boolean) ? { stood } : {}),
  };
}

/**
 * Stand einer Partie festhalten, wenn es etwas Neues gibt. `knownOnly`: nur, wenn die Partie schon aufgezeichnet wird
 * (nach dem Laden der Seite, damit eine längst beendete Partie nicht mit heutigem Datum auftaucht).
 */
export function logSession(s: SessionState, me: number, knownOnly = false, now = new Date()): void {
  if (!s.games.length || me < 0 || s.replay) return;
  const id = sessionId(s);
  const old = loadYearRounds().find((r) => r.id === id) ?? null;
  if (!old && knownOnly) return;
  if (old && old.games.length >= s.games.length && (!s.finished || old.done)) return;
  putYearRounds([sessionToYear(s, me, old, now)]);
}

// ---------------------------------------------------------------------------
// Ältere Partien aus dem Archiv und aus Spielberichten
// ---------------------------------------------------------------------------

function kindOf(label: string | undefined, me: GameDigest | undefined): { k: YearKind; solo?: SoloKind } {
  if (label === undefined) {
    // Ältere Einträge: Nur die eigene Rolle ist bekannt.
    const m = me?.mode;
    if (!m) return { k: 'kein' };
    return { k: m.startsWith('solo') ? 'solo' : m.startsWith('armut') ? 'armut' : (m as 'normal' | 'hochzeit') };
  }
  const l = label.toLowerCase();
  if (!l) return { k: 'kein' };
  if (l.startsWith('stille')) return { k: 'stille' };
  if (l.startsWith('hochzeit')) return { k: 'hochzeit' };
  if (l.startsWith('armut')) return { k: 'armut' };
  if (l.startsWith('gesund') || l.startsWith('normal')) return { k: 'normal' };
  const solo = soloKindOf(label);
  return { k: 'solo', ...(solo ? { solo } : {}) };
}

/** Solospieler aus den Punkten: Er gewinnt oder verliert als Einziger, und zwar das Dreifache. */
function soloistOf(pts: readonly (number | null)[]): number | undefined {
  const alone = [1, -1].map((sign) => pts.flatMap((x, i) => (x && Math.sign(x) === sign ? [i] : []))).filter((a) => a.length === 1);
  return alone.length === 1 && pts.filter((x) => x).length === 4 ? alone[0]![0] : undefined;
}

/**
 * Partie aus einem Archiveintrag. Dort stehen nur Punkte und Spielart: Partner sind, wer dieselben Punkte bekam, die
 * Runde folgt aus der Nummer des Spiels, das erste Solo eines Spielers gilt als Pflichtsolo. Ansagen sind nur für
 * den eigenen Platz bekannt (bei eingelesenen Berichten gar nicht).
 */
export function archivedToYear(a: ArchivedRound): YearRound {
  const n = a.players.length;
  const count = a.scores?.length ?? a.me?.length ?? 0;
  const kinds = Array.from({ length: count }, (_, i) => kindOf(a.kinds?.[i], a.me?.[i]));
  const rounds = Math.max(1, Math.ceil(kinds.filter((x) => x.k !== 'kein').length / n));
  const numbers = roundNumbers(kinds.map((x) => x.k !== 'kein'), n, rounds);
  const hadSolo = new Set<number>();
  const games = kinds.map((kind, i): YearGame => {
    const mine = a.me?.[i];
    const row = a.scores?.[i];
    const base = { s: 0, r: numbers[i]! };
    if (kind.k === 'kein') return { ...base, k: 'kein', pts: a.players.map(() => null) };
    // Ab fünf am Tisch steht bei Aussetzenden 0; wer genau aussetzte, zeigen nur Spiele mit vier Punktzahlen.
    const four = !!row && (n === 4 || row.filter((x) => x !== 0).length === 4);
    const pts = a.players.map((_, p) => (row && four ? (n > 4 && row[p] === 0 ? null : row[p]!) : p === 0 && mine?.mode ? mine.points : null));
    const by = kind.k === 'solo' || kind.k === 'stille' ? (soloistOf(pts) ?? (mine?.mode === 'solo-solist' ? 0 : undefined)) : undefined;
    const plus = pts.flatMap((x, p) => (x !== null && x > 0 ? [p] : []));
    const minus = pts.flatMap((x, p) => (x !== null && x < 0 ? [p] : []));
    const known = plus.length + minus.length === 4;
    const re = by !== undefined ? [by] : known ? plus : undefined;
    let win: YearGame['win'];
    if (re) {
      // Das eigene Ergebnis steht im Archiv; sonst hat gewonnen, wer Pluspunkte bekam.
      const meRe = re.includes(0);
      if (!a.imported && mine?.mode) win = mine.won === meRe ? 're' : 'kontra';
      else if (pts[re[0]!]) win = pts[re[0]!]! > 0 ? 're' : 'kontra';
    }
    const pflicht = kind.k === 'solo' && by !== undefined && !hadSolo.has(by);
    if (pflicht) hadSolo.add(by!);
    return {
      ...base,
      ...kind,
      ...(by !== undefined ? { by } : {}),
      ...(kind.k === 'solo' && by !== undefined ? { pflicht } : {}),
      pts,
      ...(re ? { re } : {}),
      ...(win !== undefined ? { win } : {}),
      ...(!a.imported && mine?.announced ? { ann: [[0, -1]] as [number, number][] } : {}),
    };
  });
  return {
    id: 'a' + textId(JSON.stringify([a.players, a.scores ?? a.me, a.imported ? 0 : a.endedAt])),
    t: a.endedAt,
    names: a.players.map((p, i) => (i === 0 ? (a.myName ?? p.name) : p.name)),
    me: 0,
    bots: a.players.map((_, i) => (i === 0 || a.imported ? null : '?')),
    rounds,
    games,
    done: true,
    totals: a.players.map((p) => p.total),
    est: a.imported ? 'bericht' : 'archiv',
  };
}

/** Punkte aller Spiele als Text, um dieselbe Partie in zwei Quellen zu erkennen. */
const scoreText = (r: YearRound) => r.games.map((g) => r.names.map((_, i) => g.pts[i] ?? 0).join(',')).join('|');

/** Aufgezeichnete Partien plus das, was nur im Archiv steht; keine Partie zählt doppelt. */
export function mergeRounds(logged: readonly YearRound[], archive: readonly ArchivedRound[]): YearRound[] {
  const out = [...logged];
  const texts = logged.map(scoreText);
  for (const a of archive) {
    if (!a.scores?.length && !a.me?.length) continue;
    const r = archivedToYear(a);
    const end = Date.parse(a.endedAt);
    const text = scoreText(r);
    const twice = logged.some(
      (l, i) => l.id === r.id || (l.names.length === r.names.length && ((!l.est && l.games.some((g) => Math.abs(Date.parse(l.t) + g.s * 1000 - end) < 5000)) || (r.games.length >= 4 && texts[i]!.includes(text)))),
    );
    if (!twice) out.push(r);
  }
  return out.sort((x, y) => x.t.localeCompare(y.t));
}

export const allRounds = (): YearRound[] => mergeRounds(loadYearRounds(), loadArchive());
