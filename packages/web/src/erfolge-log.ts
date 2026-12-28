/** Zählt für die Erfolge mit: nach jedem beendeten Spiel, gegen Computer und online, in allen Spielen. */
import { useEffect, useRef } from 'react';
import { type SessionState, isStandingIn, roundFacts } from '@doppelkopf/engine';
import type { SessionState as SkatSession, SkatBotLevel } from '@doppelkopf/skat-engine';
import { type ErfolgeState, type PartyMark, bump, freshState, loadErfolge, mark, put, raise, readErfolge, saveErfolge, syncSoon } from './erfolge-store';
import { ME, type Party, type StatGame, type Tally, loadParties } from './games/party-stats';
import { loadSkatArchive } from './games/skat/skat-stats';
import { type YearRound, allRounds, sessionId, textId } from './year';

/** So viele Spiele muss eine Partie haben, damit die Halbzeit zählt. */
const HALF_MIN = 4;

const pad = (n: number) => String(n).padStart(2, '0');
/** Tag in Ortszeit. */
const dayOf = (t: Date) => `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
/** Mitspieler nur als Kürzel: Zum Zählen reicht es, und kein Name geht an den Server. */
const friendIds = (names: readonly string[]) => names.map((n) => textId(n.trim().toLowerCase()));

const isLast = (standing: readonly number[], me: number) => standing.length > 2 && standing.every((x, i) => i === me || x > standing[me]!);
/** Größter Rückstand auf den Führenden nach einem der Spiele, in Doppelkopf-Punkten: `unit` Punkte zählen als einer. */
function deficit(games: Parameters<typeof standingAfter>[0], players: number, me: number, unit = 1): number {
  const sum = Array.from({ length: players }, () => 0);
  let max = 0;
  for (const g of games) {
    g.seatPlayers.forEach((p, seat) => (sum[p]! += g.report.result.scores[seat] ?? 0));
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

function countRounds(s: ErfolgeState, n: number, now: Date, friends: readonly string[]): void {
  if (n <= 0) return;
  bump(s, 'runden', n);
  put(s, 'tage', [dayOf(now)]);
  put(s, 'freunde', friendIds(friends));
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

/** Stand einer Doppelkopf-Runde. `first`: gleich nach dem Laden der Seite oder dem Betreten des Tisches. */
export function logErfolge(session: SessionState, me: number, first: boolean, now = new Date()): void {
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
  for (const g of games.slice(m.n).reverse()) {
    const seat = g.seatPlayers.indexOf(me);
    const { contract: c, result } = g.report;
    if (seat < 0 || result.scoring === 'kein-spiel') continue;
    if (skip-- > 0) continue;
    rounds++;
    const f = roundFacts(g.report);
    if (!f) continue;
    const mine = f.seats[seat]!;
    wins.unshift(mine.won === true);
    bump(s, 'fuechse', mine.foxes);
    if (mine.foxes >= 2) bump(s, 'beideFuechse');
    m.foxes = (m.foxes ?? 0) + mine.foxes;
    bump(s, 'doppelkopf', mine.doppelkopf);
    if (mine.foxLast) bump(s, 'gans');
    bump(s, 'dullen', mine.dullesCaught);
    bump(s, 'vierAsse', mine.fourAces);
    bump(s, 'nullStiche', mine.emptyTricks);
    if (mine.karlchenCaught) bump(s, 'hausverbot');
    // Wer allein gegen drei spielt, bekommt den dreifachen Spielwert.
    const alone = f.seats.filter((x) => x.party === mine.party).length === 1;
    raise(s, 'zahltag', Math.floor(result.scores[seat]! / (alone ? 3 : 1)));
    for (const p of mine.schweine) bump(s, p === 'wildsau' ? 'wildsau-gehabt' : p);
    if (mine.karlchen) m.karlchen = (m.karlchen ?? 0) + 1;
    if (f.schweine.length === 4) bump(s, 'wildsau');
    if (mine.won) {
      // Gerade so gewonnen, auch mit einer Absage der eigenen Partei: keine 90, 60, 30 mit 151, 181, 211 Augen.
      const level = Math.max(...f.seats.filter((x) => x.party === mine.party).map((x) => x.announced));
      if (mine.eyes === 120 || mine.eyes === 121 || (level >= 1 && level <= 3 && mine.eyes === 121 + 30 * level)) bump(s, 'punktlandung');
      // „Bonn spezial“: Hat die zweite Pik Dame eines anderen das Solo gekippt, war es kein Solosieg.
      const kept = !result.bonn || result.bonn.seat === seat;
      const solo = kept && c.type === 'solo' && c.soloist === seat;
      if (solo) {
        wonSolo(s, c.kind);
        m.soli = (m.soli ?? 0) + 1;
        if (mine.eyes === 121) bump(s, 'eiskalt');
      }
      if (kept && c.type === 'stille-hochzeit' && c.soloist === seat) bump(s, 'stille');
      if (mine.undercover) bump(s, 'undercover');
      // Wer schon vorher allein war, ist es nicht erst durch die Pik Dame geworden.
      const alreadyAlone = ((c.type === 'solo' || c.type === 'stille-hochzeit') && c.soloist === seat) || (c.type === 'hochzeit' && c.hochzeiter === seat && c.partner === null && (c.clarifiedAtTrick ?? 99) < (result.bonn?.trick ?? 0));
      if (result.bonn?.seat === seat && !alreadyAlone) bump(s, 'bonn');
      if (c.type === 'hochzeit' && mine.party === 're') bump(s, 'hochzeit');
      if (c.type === 'armut' && c.partner === seat) bump(s, 'samariter');
      raise(s, 'erwidert', mine.replied + 1);
      if (f.seats.some((x) => x.party !== mine.party && x.announced >= 1)) bump(s, 'spielverderber');
      wonAnnounced(s, mine.announced, solo);
    } else if (mine.won === false) {
      if (mine.eyes === 120) bump(s, 'daneben');
      if (c.type === 'armut' && c.poor === seat && c.partner !== null) bump(s, 'armut');
    }
  }
  for (const won of wins) {
    s.run = won ? (s.run ?? 0) + 1 : 0;
    raise(s, 'lauf', s.run);
  }
  raise(s, 'fuechse', m.foxes ?? 0);
  raise(s, 'karlchen', m.karlchen ?? 0);
  raise(s, 'solist', m.soli ?? 0);
  countRounds(s, rounds, now, humans.map((p) => p.name));
  m.foe = weakest(m.foe, players.flatMap((p, i) => (i === me ? [] : [foeOf(p.computer, p.level)])));
  if (finished && !m.done) {
    // Mit am Tisch, aber jede Runde ausgesetzt (ab fünf Spielern).
    if (games.every((g) => !g.seatPlayers.includes(me))) bump(s, 'zaungast');
    const won = isFirst(session.totals, me);
    if (won && games.length >= HALF_MIN && isLast(standingAfter(games, games.length >> 1, players.length), me)) bump(s, 'unten');
    if (won) raise(s, 'phoenix', deficit(games, players.length, me));
    if (!session.endedEarly) countNight(s, first, now);
    if (won && !session.endedEarly) {
      if (m.foe === GOTT) bump(s, 'halbgott');
      if (m.foe === PROFI) bump(s, 'superhuman');
    }
  }
  finish(s, id, { ...m, n: games.length, stood, done: m.done || finished });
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

type SkatResult = SkatSession['games'][number]['report']['result'];
function wonSkat(s: ErfolgeState, r: SkatResult): void {
  const d = r.declaration;
  if (!d) return;
  if (d.hand) bump(s, 'hand');
  if (d.kind === 'null' && d.ouvert) bump(s, 'ouvert');
  if (d.kind === 'grand' && r.matadors >= 4) bump(s, 'grand4');
  if (d.schneider) bump(s, 'schneider');
  raise(s, 'gereizt', r.bid);
}

/** Stand einer Skatliste. */
export function logSkatErfolge(session: SkatSession, me: number, levels: readonly SkatBotLevel[], first: boolean, online: boolean, now = new Date()): void {
  const s = initErfolge();
  const { games, players, finished } = session;
  if (me < 0 || !games.length) return;
  const { initialHands, initialSkat } = games[0]!.report;
  const id = 'skat:' + textId(JSON.stringify([initialHands, initialSkat]));
  const m = markOf(s, id, games.length, first && (finished || online), finished);
  if (!m) return;
  let rounds = 0;
  for (const g of games.slice(m.n)) {
    const r = g.report.result;
    const seat = g.seatPlayers.indexOf(me);
    if (seat < 0 || r.type === 'eingepasst') continue;
    rounds++;
    if (r.type === 'spiel' && r.soloist === seat && r.won) wonSkat(s, r);
  }
  countRounds(s, rounds, now, players.filter((p, i) => i !== me && !p.computer).map((p) => p.name));
  m.foe = weakest(m.foe, players.flatMap((p, i) => (i === me ? [] : [foeOf(p.computer, levels[i - 1])])));
  if (finished && !m.done) countNight(s, first, now);
  if (finished && !m.done && isFirst(session.totals, me)) {
    raise(s, 'phoenix', deficit(games, players.length, me, SKAT_UNIT));
    if (games.length >= HALF_MIN && isLast(standingAfter(games, games.length >> 1, players.length), me)) bump(s, 'unten');
    if (m.foe === GOTT) bump(s, 'skatGott');
    if (m.foe === PROFI) bump(s, 'superhuman');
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
  else if (players > 2) bump(s, 'dog-allein');
  put(s, 'dog-zahl', [String(players)]);
}

/** Stand einer Partie Schafkopf, Mau-Mau, „Stiche ansagen“, Schwimmen, Rommé oder Dog. */
export function logPartyErfolge(p: Party, first: boolean, online: boolean, now = new Date()): void {
  const s = initErfolge();
  const me = p.keys.indexOf(ME);
  if (!p.id || me < 0 || !p.games) return;
  // Wer bei Schwimmen ausgeschieden ist, spielt die übrigen Spiele nicht mehr mit.
  const played = p.tally[me]?.spiele ?? 0;
  const m = markOf(s, p.id, p.games, first && (p.done || online), p.done, played);
  if (!m) return;
  countRounds(s, played - (m.stood ?? 0), now, p.keys.filter((k, i) => i !== me && !k.startsWith('Computer (')));
  if (p.exact) raise(s, 'hellseher', p.exact);
  if (p.dog && p.done && !m.done) countDog(s, p.tally[me]!, p.keys.length);
  if (p.standing) m.behind = Math.max(m.behind ?? 0, Math.max(...p.standing) - p.standing[me]!);
  if (p.done && !m.done) countNight(s, first, now);
  if (p.done && !m.done && p.unit && p.tally[me]?.erster) raise(s, 'phoenix', Math.floor((m.behind ?? 0) / p.unit));
  if (p.standing) m.last = (m.last ?? '').padEnd(p.games - 1, '?').slice(0, p.games - 1) + (isLast(p.standing, me) ? '1' : '0');
  if (p.done && !m.done && p.games >= HALF_MIN && p.tally[me]?.erster && m.last?.[(p.games >> 1) - 1] === '1') bump(s, 'unten');
  finish(s, p.id, { ...m, n: p.games, stood: played, done: m.done || p.done });
}

/** Ein weiteres Spiel ohne eigene Aufzeichnung der Partie (Bauernskat). */
export function logRound(friend: string | null, now = new Date()): void {
  const s = initErfolge();
  countRounds(s, 1, now, friend === null ? [] : [friend]);
  saveErfolge(s);
  syncSoon();
}

/** Zählt am Bauernskat-Tisch jedes Spiel, das ab dem Öffnen dazukommt. `friend`: Name des Gegners, null beim Computer. */
export function useRoundLog(played: number, friend: string | null): void {
  const seen = useRef(played);
  useEffect(() => {
    if (played > seen.current) logRound(friend);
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
  const friends = r.names.filter((_, i) => i !== r.me && r.bots[i] === null);
  let soli = 0;
  for (const g of r.games) {
    if (g.k === 'kein' || g.pts[r.me] == null || g.bot?.includes(r.me)) continue;
    countRounds(s, 1, new Date(Date.parse(r.t) + g.s * 1000), friends);
    if (!g.re || !g.win || (g.win === 're') !== g.re.includes(r.me)) continue;
    if (g.k === 'solo' && g.by === r.me && g.solo) wonSolo(s, g.solo);
    if (g.k === 'stille' && g.by === r.me) bump(s, 'stille');
    const solo = g.k === 'solo' && g.by === r.me;
    if (solo) soli++;
    wonAnnounced(s, g.ann?.find(([p]) => p === r.me)?.[1] ?? -1, solo);
  }
  raise(s, 'solist', soli);
  mark(s, r.id, { n: r.games.length, stood: r.stood?.[r.me], soli, done: r.done });
}

function fromSkatArchive(s: ErfolgeState): void {
  for (const l of loadSkatArchive()) {
    const me = l.keys.indexOf(ME);
    if (me < 0) continue;
    const friends = l.keys.filter((_, i) => i !== me && !l.computer[i]);
    l.games.forEach((g, i) => {
      if (g.type === 'eingepasst' || !g.seats.includes(me)) return;
      countRounds(s, 1, new Date(l.t), friends);
      if (g.type !== 'spiel' || g.soloist !== me || !g.won) return;
      // Reizwert, Buben und Ansage stehen nur in den Berichten der jüngsten Listen.
      const full = l.reports?.[i]?.result;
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
    countRounds(s, played, new Date(p.t), p.keys.filter((k, i) => i !== me && !k.startsWith('Computer (')));
    if (game === 'dog' && p.done) countDog(s, p.tally[me]!, p.keys.length);
    mark(s, p.id, { n: p.games, stood: played, done: p.done });
  }
}
