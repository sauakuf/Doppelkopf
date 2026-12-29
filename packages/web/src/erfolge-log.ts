/** Zählt für die Erfolge mit: nach jedem beendeten Spiel, gegen Computer und online, in allen Spielen. */
import { useContext, useEffect, useRef } from 'react';
import { type GameResult, type SessionState, isStandingIn, plainScores, roundFacts } from '@doppelkopf/engine';
import type { SessionState as SkatSession, SkatBotLevel } from '@doppelkopf/skat-engine';
import { type ErfolgeState, type PartyMark, bump, freshState, loadErfolge, mark, put, raise, readErfolge, saveErfolge, syncSoon } from './erfolge-store';
import { ME, type Party, type StatGame, type Tally, loadParties } from './games/party-stats';
import { loadSkatArchive } from './games/skat/skat-stats';
import { AccountsContext } from './table-accounts';
import type { Table } from './table-logic';
import { type YearRound, allRounds, partyIdOf, sessionId, textId } from './year';

/** So viele Spiele muss eine Partie haben, damit „Von ganz unten“ und „Phönix“ zählen … */
const COMEBACK_MIN = 10;
/** … und so viele für einen Sieg gegen lauter Computer der stärksten Stufen. */
const STRONG_MIN = 16;
const SKAT_STRONG_MIN = 12;
/** Über so viele eigene Runden am Stück zählen Füchse, Karlchen und Soli „in einem Spiel“. */
const WINDOW = 16;

const pad = (n: number) => String(n).padStart(2, '0');
/** Tag in Ortszeit. */
const dayOf = (t: Date) => `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
const isLast = (standing: readonly number[], me: number) => standing.length > 2 && standing.every((x, i) => i === me || x > standing[me]!);
type Scored = Parameters<typeof standingAfter>[0][number];
/** Größter Rückstand auf den Führenden nach einem der Spiele: `unit` Punkte zählen als einer, `scores` sind die Punkte je Sitz. */
function deficit<G extends Scored>(games: readonly G[], players: number, me: number, scores: (g: G) => readonly number[], unit = 1): number {
  const sum = Array.from({ length: players }, () => 0);
  let max = 0;
  for (const g of games) {
    const points = scores(g);
    g.seatPlayers.forEach((p, seat) => (sum[p]! += points[seat] ?? 0));
    max = Math.max(max, Math.max(...sum) - sum[me]!);
  }
  return Math.floor(max / unit);
}
/** So viele Punkte zählen bei Skat für „Phönix“ wie einer bei Doppelkopf. */
const SKAT_UNIT = 20;

/** Ganzes Spiel zwischen 3 und 5 Uhr beendet; `first`: Es war schon beim Laden zu Ende. */
const countNight = (s: ErfolgeState, first: boolean, now: Date) => {
  if (!first && (now.getHours() === 3 || now.getHours() === 4)) bump(s, 'nachteule');
};

const isFirst = (standing: readonly number[], me: number) => standing[me] === Math.max(...standing);

/** Zwischenstand nach den ersten `n` Spielen. */
function standingAfter(games: readonly { seatPlayers: readonly number[]; report: { result: { scores: readonly number[] } } }[], n: number, players: number): number[] {
  const sum = Array.from({ length: players }, () => 0);
  for (const g of games.slice(0, n)) g.seatPlayers.forEach((p, seat) => (sum[p]! += g.report.result.scores[seat] ?? 0));
  return sum;
}

/** Gegner nach Stärke: Computer der zwei stärksten Stufen, sonst 0 (auch Menschen). */
const GOTT = 2;
const PROFI = 1;
const foeOf = (computer: boolean, level: string | undefined) => (!computer ? 0 : level === 'gott' ? GOTT : level === 'profi' ? PROFI : 0);
/** Schwächster Gegner einer Partie; bleibt unbekannt, wenn der Anfang fehlt. */
const weakest = (before: number | undefined, foes: readonly number[]) => (before === undefined ? undefined : Math.min(before, ...foes));

function countRounds(s: ErfolgeState, n: number, now: Date, accounts: readonly string[] = []): void {
  if (n <= 0) return;
  bump(s, 'runden', n);
  put(s, 'tage', [dayOf(now)]);
  put(s, 'konten', accounts);
}

/**
 * Bisher Gezähltes einer Partie; null, wenn es nichts Neues gibt. Eine unbekannte Partie, die schon läuft, hat ein
 * anderes Gerät mitgezählt (online) oder das Archiv enthält sie schon (beendet): Hier zählt nur, was noch kommt.
 */
function markOf(s: ErfolgeState, id: string, n: number, elsewhere: boolean, done: boolean, stood = 0): PartyMark | null {
  const old = s.parties[id];
  if (!old && n > 0 && elsewhere) {
    mark(s, id, { n, stood, done });
    saveErfolge(s);
    return null;
  }
  const m = old ?? { n: 0, foe: GOTT };
  return n > m.n || (done && !m.done) ? { ...m } : null;
}

/** Hat der Sitz die Runde gewonnen? Null: Es wurde nicht gespielt, oder sie wurde wegen eines anderen abgebrochen. */
function wonRound(r: GameResult, seat: number): boolean | null {
  if (r.scoring === 'kein-spiel') return null;
  if (r.aborted) return r.accusations?.some((a) => a.culprit === seat) ? false : null;
  return r.winner !== null && r.winner === r.parties[seat];
}

/**
 * Eine laufende Doppelkopf-Runde wird verlassen (neues Spiel, weg vom Online-Tisch): Der „Lauf“ fängt von vorn an, sonst
 * ließe sich jede verlorene Runde rechtzeitig abbrechen. Eine schon gewonnene, nur noch nicht verbuchte schadet nicht.
 */
export function abandonRound(t: Table): void {
  const { game: g, session } = t;
  if (t.human < 0 || session.replay || session.finished || t.pendingVote) return;
  if (g.phase === 'finished' && g.result && wonRound(g.result, t.human) !== false) return;
  const s = initErfolge();
  if (!s.run) return;
  s.run = 0;
  saveErfolge(s);
}

/**
 * Was über eine Partie schon während der Spiele feststehen muss: wie stark die Gegner gerade sind. Ohne `begun` (noch kein
 * Spiel verbucht) wird sie dabei neu angelegt.
 */
export function noteFoes(id: string, begun: boolean, foe: number): void {
  const s = initErfolge();
  const old = s.parties[id];
  if (old ? old.foe === undefined || old.foe <= foe : begun) return;
  mark(s, id, { ...(old ?? { n: 0 }), foe });
  saveErfolge(s);
}
/** In dieser Partie wurde ein Tipp geholt oder eine Karte zurückgenommen. */
export function noteHelp(id: string): void {
  const s = initErfolge();
  const old = s.parties[id];
  if (!old || old.helped) return;
  mark(s, id, { ...old, helped: true });
  saveErfolge(s);
}

const dokoFoe = ({ players }: SessionState, me: number) => Math.min(...players.flatMap((p, i) => (i === me ? [] : [foeOf(p.computer, p.level)])));
export const skatFoe = (players: SkatSession['players'], me: number, levels: readonly SkatBotLevel[]): number => Math.min(...players.flatMap((p, i) => (i === me ? [] : [foeOf(p.computer, levels[i - 1])])));

/** Behält am Doppelkopf-Tisch die Stärke der Computer im Blick, auch wenn sie sich mitten in der Partie ändert. */
export function useFoeWatch(t: Table, me: number, on: boolean): void {
  const foe = dokoFoe(t.session, me);
  const id = on ? partyIdOf(t.session, t.game) : '';
  useEffect(() => {
    if (on) noteFoes(id, t.session.games.length > 0, foe);
  }, [on, id, foe]);
}

/** Stand einer Doppelkopf-Runde. `first`: gleich nach dem Laden der Seite oder dem Betreten des Tisches. `accounts`: Kürzel der Mitspieler mit Spielerkonto. */
export function logErfolge(session: SessionState, me: number, first: boolean, accounts: readonly string[] = [], now = new Date()): void {
  const s = initErfolge();
  if (me < 0 || session.replay || !session.games.length) return;
  const { games, players, finished } = session;
  const humans = players.filter((p, i) => i !== me && (!p.computer || isStandingIn(session, i)));
  const id = sessionId(session);
  const stood = session.standInGames?.[me] ?? 0;
  const m = markOf(s, id, games.length, first && (finished || humans.length > 0), finished, stood);
  if (!m) return;
  // Vertretene Spiele sind die jüngsten, in denen ich am Tisch saß.
  let skip = stood - (m.stood ?? 0);
  let rounds = 0;
  // Gewonnen oder nicht, in der Reihenfolge der Spiele.
  const wins: boolean[] = [];
  /** Füchse, Karlchen und Soli je Runde, ebenso. */
  const rows: number[][] = [];
  let revoked = false;
  for (const g of games.slice(m.n).reverse()) {
    const seat = g.seatPlayers.indexOf(me);
    const { contract: c, result } = g.report;
    if (seat < 0 || result.scoring === 'kein-spiel') continue;
    if (skip-- > 0) continue;
    rounds++;
    // Bei einer Revanche kennt man die Karten schon: Sie zählt nur als gespielte Runde.
    if (g.rematch) {
      if (avenged(games[games.indexOf(g) - 1], g, me)) bump(s, 'revanche');
      continue;
    }
    const f = roundFacts(g.report);
    const mine = f?.seats[seat];
    if (!f || !mine || mine.revoked) {
      if (mine?.revoked) revoked = true;
      // Wer selbst falsch bedient hat, gewinnt so nichts, verliert aber seinen Lauf.
      if (wonRound(result, seat) === false) wins.unshift(false);
      continue;
    }
    wins.unshift(mine.won === true);
    let soli = 0;
    bump(s, 'fuechse', mine.foxes);
    if (mine.foxes >= 2) bump(s, 'beideFuechse');
    bump(s, 'doppelkopf', mine.doppelkopf);
    if (mine.foxLast) bump(s, 'gans');
    bump(s, 'dullen', mine.dullesCaught);
    bump(s, 'vierAsse', mine.fourAces);
    bump(s, 'nullStiche', mine.emptyTricks);
    if (mine.letGo) bump(s, 'ziehenLassen');
    if (mine.heldBack) bump(s, 'zurueckgehalten');
    if (mine.dodged) bump(s, 'dodged');
    bump(s, 'partnerDullen', mine.partnerDulles);
    if (mine.planned) bump(s, 'geplant');
    if (mine.fraud) bump(s, 'betrug');
    if (mine.closing >= 5) bump(s, 'kehraus');
    // Beide Füchse der eigenen Partei verloren: Wer selbst beide hat, hat meistens das Schwein.
    if (f.seats.reduce((sum, x) => sum + (x.party === mine.party ? 0 : x.foxes), 0) >= 2) bump(s, 'gerupft');
    if (c.type === 'hochzeit' && c.hochzeiter === seat && c.dissolved) bump(s, 'altar');
    // Das Paar spielt getrennt, sobald sich einer der beiden mit der zweiten Pik Dame absetzt.
    const couple: number[] = c.type === 'hochzeit' && c.partner !== null ? [c.hochzeiter, c.partner] : [];
    if (result.bonn && couple.includes(seat) && couple.includes(result.bonn.seat)) bump(s, 'rosenkrieg');
    if (mine.karlchenCaught) bump(s, 'hausverbot');
    // Wer schon vorher allein war, ist es nicht erst durch die Pik Dame geworden.
    const alreadyAlone = ((c.type === 'solo' || c.type === 'stille-hochzeit') && c.soloist === seat) || (c.type === 'hochzeit' && c.hochzeiter === seat && c.partner === null && (c.clarifiedAtTrick ?? 99) < (result.bonn?.trick ?? 0));
    const bonn = result.bonn?.seat === seat && !alreadyAlone;
    const stolen = c.type === 'armut' && c.partner !== null && c.partner === result.bonn?.seat;
    // Wer allein gegen drei spielt, bekommt den dreifachen Spielwert.
    raise(s, 'zahltag', plainScores(result)[seat]! / (result.scoring === 'solo' && mine.party === 're' ? 3 : 1));
    // Einzeln, ohne die Stufe darunter, wären die höheren Schweine nur noch Kartenglück.
    const { schweineStacked } = g.report.config.rules;
    for (const p of mine.schweine) if (p === 'schwein' || schweineStacked) bump(s, p === 'wildsau' ? 'wildsau-gehabt' : p);
    if (schweineStacked && f.schweine.length === 4) bump(s, 'wildsau');
    if (mine.won) {
      // Gerade so gewonnen, auch mit einer Absage der eigenen Partei: keine 90, 60, 30 mit 151, 181, 211 Augen.
      const level = Math.max(...f.seats.filter((x) => x.party === mine.party).map((x) => x.announced));
      if (mine.eyes === 120 || mine.eyes === 121 || (level >= 1 && level <= 3 && mine.eyes === 121 + 30 * level)) bump(s, 'punktlandung');
      // „Bonn spezial“: Hat die zweite Pik Dame eines anderen das Solo gekippt, war es kein Solosieg.
      const kept = !result.bonn || result.bonn.seat === seat;
      const solo = kept && c.type === 'solo' && c.soloist === seat;
      if (solo) {
        wonSolo(s, c.kind);
        soli = 1;
        if (mine.eyes === 121) bump(s, 'eiskalt');
      }
      if (kept && c.type === 'stille-hochzeit' && c.soloist === seat) bump(s, 'stille');
      if (mine.undercover) bump(s, 'undercover');
      if (bonn) {
        bump(s, 'bonn');
        if (mine.brokeAway) bump(s, 'koalition');
        if (stolen) bump(s, 'armutGeklaut');
        if (c.type === 'solo') {
          bump(s, 'soloGekippt');
          if (c.kind === 'damen') bump(s, 'damensoloGekippt');
        }
      }
      if (stolen && !bonn) bump(s, 'armutAufgedeckt');
      if (mine.tricks === 0) bump(s, 'trittbrett');
      if (c.type === 'hochzeit' && mine.party === 're') bump(s, 'hochzeit');
      if (c.type === 'armut' && c.partner === seat) bump(s, 'samariter');
      raise(s, 'erwidert', mine.replied + 1);
      if (f.seats.some((x) => x.party !== mine.party && x.announced >= 1)) bump(s, 'spielverderber');
      wonAnnounced(s, mine.announced, solo);
    } else if (mine.won === false) {
      if (mine.eyes === 120) bump(s, 'daneben');
      if (mine.announced >= 1) bump(s, 'absageVerloren');
      if (bonn) {
        bump(s, 'bonnVerloren');
        if (stolen) bump(s, 'armutUmsonst');
        if (c.type === 'solo' && c.kind === 'damen') bump(s, 'damensoloUmsonst');
      }
      if (stolen && c.poor === seat) bump(s, 'armutWeg');
      if (c.type === 'armut' && c.poor === seat && c.partner !== null) bump(s, 'armut');
    }
    rows.unshift([mine.foxes, mine.karlchen ? 1 : 0, soli]);
  }
  for (const won of wins) {
    s.run = won ? (s.run ?? 0) + 1 : 0;
    raise(s, 'lauf', s.run);
  }
  for (const row of rows) {
    m.recent = [...(m.recent ?? []), row].slice(-WINDOW);
    ['fuechse', 'karlchen', 'solist'].forEach((key, k) => raise(s, key, m.recent!.reduce((sum, r) => sum + r[k]!, 0)));
  }
  if (revoked) m.revoked = true;
  countRounds(s, rounds, now, accounts);
  m.foe = weakest(m.foe, [dokoFoe(session, me)]);
  if (finished && !m.done) {
    // Mit am Tisch, aber jede Runde ausgesetzt (ab fünf Spielern).
    if (games.every((g) => !g.seatPlayers.includes(me))) bump(s, 'zaungast');
    if (!session.endedEarly) countNight(s, first, now);
    const played = games.filter((g) => g.report.result.scoring !== 'kein-spiel');
    // Ganz selbst gespielt, von der ersten bis zur letzten Runde und mit sauberen Mitteln.
    const whole = !session.endedEarly && !stood && !session.joined?.[me]?.games && !m.revoked && !games.some((g) => g.rematch);
    if (whole && isFirst(session.totals, me)) {
      if (played.length >= COMEBACK_MIN) {
        if (isLast(standingAfter(played, played.length >> 1, players.length), me)) bump(s, 'unten');
        raise(s, 'phoenix', deficit(played, players.length, me, (g) => plainScores(g.report.result)));
      }
      if (played.length >= STRONG_MIN && !m.helped) {
        if (m.foe === GOTT) bump(s, 'halbgott');
        if (m.foe === PROFI) bump(s, 'superhuman');
      }
    }
  }
  finish(s, id, { ...m, n: games.length, stood, done: m.done || finished });
}

/** Das Spiel davor verloren und die Revanche `g` gewonnen, ohne selbst falsch zu bedienen. */
function avenged(before: SessionState['games'][number] | undefined, g: SessionState['games'][number], me: number): boolean {
  const seat = before ? before.seatPlayers.indexOf(me) : -1;
  if (!before || seat < 0 || wonRound(before.report.result, seat) !== false) return false;
  const mine = roundFacts(g.report)?.seats[g.seatPlayers.indexOf(me)];
  return !!mine && mine.won === true && !mine.revoked;
}

function finish(s: ErfolgeState, id: string, m: PartyMark): void {
  mark(s, id, m);
  saveErfolge(s);
  syncSoon();
}

const wonSolo = (s: ErfolgeState, kind: string) => {
  put(s, 'soli', [kind]);
  if (kind === 'koehler') bump(s, 'koehler');
};
/** Stufen von „Große Klappe“: 1 = keine 90 … 4 = schwarz, 5 = schwarz im eigenen Solo. */
const wonAnnounced = (s: ErfolgeState, level: number, solo: boolean) => raise(s, 'klappe', solo && level >= 4 ? 5 : level);

type SkatReport = SkatSession['games'][number]['report'];
/** So viele Augen braucht man zu fünft normalerweise zum Sieg, allein und mit Partner. Die Hausregeln erlauben auch weniger. */
const FIVE_WIN_AT = { solo: 61, partner: 91 };
function wonSkat(s: ErfolgeState, { config, result: r }: SkatReport): void {
  const d = r.declaration;
  if (!d) return;
  const eyes = r.eyes[r.soloist!]! + (r.partner === undefined ? 0 : r.eyes[r.partner]!);
  const full = config.variant !== 'fuenf-alle-spielen' || d.kind === 'null' || eyes >= (d.ruf ? FIVE_WIN_AT.partner : FIVE_WIN_AT.solo);
  if (d.kind === 'null' && d.ouvert) bump(s, 'ouvert');
  if (d.schneider) bump(s, 'schneider');
  if (!full) return;
  if (d.hand) bump(s, 'hand');
  if (d.kind === 'grand' && r.matadors >= 4) bump(s, 'grand4');
  raise(s, 'gereizt', r.bid);
}
/** Kennzeichen einer Skatliste: die Karten ihres ersten Spiels. */
export const skatPartyId = (hands: readonly string[][], skat: readonly string[]): string => 'skat:' + textId(JSON.stringify([hands, skat]));

/** Stand einer Skatliste. `away`: Nummern der Spiele, in denen (auch) ein Computer für mich gespielt hat. */
export function logSkatErfolge(session: SkatSession, me: number, levels: readonly SkatBotLevel[], first: boolean, online: boolean, { accounts = [], away = [] }: { accounts?: readonly string[]; away?: readonly number[] } = {}, now = new Date()): void {
  const s = initErfolge();
  const { games, players, finished } = session;
  if (me < 0 || !games.length) return;
  const { initialHands, initialSkat } = games[0]!.report;
  const id = skatPartyId(initialHands, initialSkat);
  const m = markOf(s, id, games.length, first && (finished || online), finished);
  if (!m) return;
  let rounds = 0;
  for (const [i, g] of games.entries()) {
    if (i < m.n || away.includes(i)) continue;
    const r = g.report.result;
    const seat = g.seatPlayers.indexOf(me);
    if (seat < 0 || r.type === 'eingepasst') continue;
    rounds++;
    if (!g.rematch && r.type === 'spiel' && r.soloist === seat && r.won) wonSkat(s, g.report);
  }
  countRounds(s, rounds, now, accounts);
  m.foe = weakest(m.foe, [skatFoe(players, me, levels)]);
  if (finished && !m.done) countNight(s, first, now);
  if (finished && !m.done && isFirst(session.totals, me) && !away.length && !games.some((g) => g.rematch)) {
    if (games.length >= COMEBACK_MIN) {
      raise(s, 'phoenix', deficit(games, players.length, me, (g) => g.report.result.scores, SKAT_UNIT));
      if (isLast(standingAfter(games, games.length >> 1, players.length), me)) bump(s, 'unten');
    }
    if (games.length >= SKAT_STRONG_MIN && !m.helped) {
      if (m.foe === GOTT) bump(s, 'skatGott');
      if (m.foe === PROFI) bump(s, 'superhuman');
    }
  }
  finish(s, id, { ...m, n: games.length, done: m.done || finished });
}

/** Diese Zähler aus der Dog-Statistik gehen je Partie in die Erfolge ein, `leer` für eine noch geplante Karte. */
const DOG_COUNTS = ['geschlagen', 'eigene', 'knappHeim', 'meister', 'unberuehrt', 'haarscharf', 'rueckwaerts', 'geholfen', 'leer'] as const;

/** Beendete Partie Dog. */
function countDog(s: ErfolgeState, c: Tally, players: number): void {
  for (const k of DOG_COUNTS) bump(s, `dog-${k}`, c[k] ?? 0);
  raise(s, 'dog-sieben', c.maxSieben ?? 0);
  // Verkürzte Partien wären zu leicht.
  if (!c.erster || c.kurz) return;
  if (c.team) bump(s, 'dog-team');
  else if (players > 2 && !c.leicht) bump(s, 'dog-allein');
  put(s, 'dog-zahl', [String(players)]);
}

/** Stand einer Partie Schafkopf, Mau-Mau, „Stiche ansagen“, Schwimmen, Rommé oder Dog. */
export function logPartyErfolge(p: Party, first: boolean, online: boolean, accounts: readonly string[] = [], now = new Date()): void {
  const s = initErfolge();
  const me = p.keys.indexOf(ME);
  if (!p.id || me < 0 || !p.games) return;
  // Wer bei Schwimmen ausgeschieden ist, spielt die übrigen Spiele nicht mehr mit.
  const played = p.tally[me]?.spiele ?? 0;
  const m = markOf(s, p.id, p.games, first && (p.done || online), p.done, played);
  if (!m) return;
  countRounds(s, played - (m.stood ?? 0), now, accounts);
  if (p.exact) raise(s, 'hellseher', p.exact);
  const whole = p.done && !m.done && !p.partial;
  if (p.dog && whole) countDog(s, p.tally[me]!, p.keys.length);
  if (p.standing) m.behind = Math.max(m.behind ?? 0, Math.max(...p.standing) - p.standing[me]!);
  if (p.done && !m.done) countNight(s, first, now);
  const comeback = whole && p.games >= COMEBACK_MIN && !!p.tally[me]?.erster;
  if (comeback && p.unit) raise(s, 'phoenix', Math.floor((m.behind ?? 0) / p.unit));
  if (p.standing) m.last = (m.last ?? '').padEnd(p.games - 1, '?').slice(0, p.games - 1) + (isLast(p.standing, me) ? '1' : '0');
  if (comeback && m.last?.[(p.games >> 1) - 1] === '1') bump(s, 'unten');
  finish(s, p.id, { ...m, n: p.games, stood: played, done: m.done || p.done });
}

/** Ein weiteres Spiel ohne eigene Aufzeichnung der Partie (Bauernskat). */
export function logRound(accounts: readonly string[], now = new Date()): void {
  const s = initErfolge();
  countRounds(s, 1, now, accounts);
  saveErfolge(s);
  syncSoon();
}

/** Zählt am Bauernskat-Tisch jedes Spiel, das ab dem Öffnen dazukommt. */
export function useRoundLog(played: number): void {
  const accounts = useContext(AccountsContext);
  const seen = useRef(played);
  useEffect(() => {
    if (played > seen.current) logRound(accounts);
    seen.current = played;
  }, [played]);
}

/**
 * Zählt für „Zaungast“ jede Runde, die man als Zuschauer von Anfang bis Ende gesehen hat: Die beim Dazukommen laufende
 * zählt nicht. `played`: beendete Spiele der Partie.
 */
export function useWatchLog(played: number, watching: boolean): void {
  const seen = useRef({ played, start: false });
  useEffect(() => {
    const { played: before, start } = seen.current;
    if (played !== before || !watching) seen.current = { played, start: watching && played !== before };
    if (!watching || !start || played !== before + 1) return;
    const s = initErfolge();
    bump(s, 'zaungast');
    saveErfolge(s);
    syncSoon();
  }, [played, watching]);
}

/** Stand laden; beim ersten Mal zählt mit, was die Aufzeichnungen dieses Geräts hergeben. */
export function initErfolge(now = Date.now()): ErfolgeState {
  if (readErfolge()) return loadErfolge();
  const s = freshState();
  for (const r of allRounds()) fromYear(s, r);
  fromSkatArchive(s);
  for (const game of ['schafkopf', 'maumau', 'stiche', 'schwimmen', 'romme', 'dog'] as const) fromParties(s, game);
  saveErfolge(s, true, now);
  return loadErfolge();
}

/** Aus dem Jahresrückblick. Dort fehlen die Karten, also Füchse, Karlchen, Schweine und Augen. */
function fromYear(s: ErfolgeState, r: YearRound): void {
  // Eingelesene Spielberichte des alten Programms sind keine Spiele in dieser App.
  if (r.est === 'bericht') return;
  let recent: number[][] = [];
  for (const g of r.games) {
    if (g.k === 'kein' || g.pts[r.me] == null || g.bot?.includes(r.me)) continue;
    countRounds(s, 1, new Date(Date.parse(r.t) + g.s * 1000));
    const won = !!g.re && !!g.win && (g.win === 're') === g.re.includes(r.me);
    const solo = won && g.k === 'solo' && g.by === r.me;
    // Füchse und Karlchen stehen im Rückblick nicht.
    recent = [...recent, [0, 0, solo ? 1 : 0]].slice(-WINDOW);
    raise(s, 'solist', recent.reduce((sum, row) => sum + row[2]!, 0));
    if (!won) continue;
    if (g.k === 'solo' && g.by === r.me && g.solo) wonSolo(s, g.solo);
    if (g.k === 'stille' && g.by === r.me) bump(s, 'stille');
    wonAnnounced(s, g.ann?.find(([p]) => p === r.me)?.[1] ?? -1, solo);
  }
  mark(s, r.id, { n: r.games.length, stood: r.stood?.[r.me], recent, done: r.done });
}

function fromSkatArchive(s: ErfolgeState): void {
  for (const l of loadSkatArchive()) {
    const me = l.keys.indexOf(ME);
    if (me < 0) continue;
    l.games.forEach((g, i) => {
      if (g.type === 'eingepasst' || !g.seats.includes(me)) return;
      countRounds(s, 1, new Date(l.t));
      if (g.type !== 'spiel' || g.soloist !== me || !g.won) return;
      // Reizwert, Buben und Ansage stehen nur in den Berichten der jüngsten Listen.
      const full = l.reports?.[i];
      if (full) return wonSkat(s, full);
      if (g.hand) bump(s, 'hand');
      if (g.kind === 'null' && g.ouvert) bump(s, 'ouvert');
    });
  }
}

function fromParties(s: ErfolgeState, game: StatGame): void {
  for (const p of loadParties(game)) {
    const me = p.keys.indexOf(ME);
    if (me < 0) continue;
    const played = p.tally[me]?.spiele ?? 0;
    countRounds(s, played, new Date(p.t));
    if (game === 'dog' && p.done) countDog(s, p.tally[me]!, p.keys.length);
    mark(s, p.id, { n: p.games, stood: played, done: p.done });
  }
}
