/**
 * Der stärkste Computer beim normalen Skat (`profi`, in der App „Großmeister“).
 * - Reizen, Drücken, Ansage: nach der gelernten Gewinnchance aus `skat-eval.ts`, also nach erwarteten Punkten.
 * - Kartenspiel: Die unbekannten Karten werden viele Male passend zum Tischwissen verteilt. Dabei zählen
 *   Verteilungen mehr, die zu Reizen, Ansage und Drücken der anderen passen. Jede Verteilung wird ab der ersten
 *   Karte genau gelöst (`skat-solver.ts`), dazu kommt ein Probespiel nach Faustregeln: Mit offenen Karten sieht
 *   vieles sicher verloren oder gewonnen aus, was am echten Tisch noch offen ist.
 * Fremde Karten schaut er nie an. Gemessen wird mit `bench/duplicate.ts`.
 */
import { type Card, SUITS, cardId, createDeck, eyes, sameCard } from './cards.js';
import { formatOf } from './format.js';
import { calledAce, winAtOf } from './partner.js';
import { checkDeclaration, legalBids, legalKontra, legalPlays } from './game.js';
import { createRng, shuffle } from '@doppelkopf/core';
import { BASE_VALUE, bidValuesOf, matadors, nextBidValue } from './rules.js';
import { rolloutValue } from './skat-bot.js';
import { SOLO_KINDS, type SoloKind, type Stakes, bidOutlook, expectedPoints, forecast, outcome, outlookAt, plansFor, winChance } from './skat-eval.js';
import { Solver, cardKey, kindTables } from './skat-solver.js';
import { type Declaration, type GameAction, type GameState, type Seat, allPlays, allTricks } from './types.js';

/** Stellschrauben, abgestimmt in Vergleichsspielen gegen `schwer`. */
export const PRO = {
  /** Verteilungen je Zug; genau gelöst werden so viele davon, wie `nodes` Suchknoten hergeben, mindestens `min`. */
  rolls: 48,
  nodes: 300_000,
  min: 6,
  /** Höchstens so viele Suchknoten je Frage an den Löser, danach gilt sie als offen. */
  cap: 60_000,
  /** Knapp gewonnen oder verloren zählt nicht ganz so klar: zusätzliche Fragen [Augen über dem Ziel, Gewicht]. */
  soft: [[8, 0.15], [-8, 0.15]] as [number, number][],
  /** Gewicht der Probespiele nach Faustregeln, für Alleinspieler und Gegenspieler. */
  rollS: 1,
  rollD: 1,
  /** So viele Kandidaten je Verteilung, aus denen die passenden bevorzugt gezogen werden. */
  pool: 5,
  /** Kleinstes Gewicht einer Verteilung: Menschen reizen auch einmal anders als erwartet. */
  floor: 0.01,
  /** Wie viele Punkte Unterschied bei Ansage, Drücken und Reizen deutlich ins Gewicht fallen (größer = nachsichtiger). */
  tDecl: 20,
  tDisc: 12,
  tBid: 20,
  /** Mögliche Skats, über die beim Reizen gemittelt wird. */
  skats: 40,
  /** So viele Punkte muss ein Spiel erwarten lassen, damit er mitreizt (Vorhand allein: `passLast`). */
  pass: 0,
  passLast: 0,
  /** So viel besser muss ein Handspiel sein als das Spiel mit Skat. */
  handMargin: 5,
  /** Kontra, wenn höchstens dieser Anteil der Verteilungen für den Alleinspieler reicht; Re ab dieser Gewinnchance. */
  kontra: 0.25,
  re: 0.93,
};

/** Eine angenommene Verteilung (Karten als Zahlen des Lösers). */
export interface World {
  hands: number[][];
  skat: number[];
}

/** Zieht Kartenverteilungen, die zum Tischwissen passen (Zahlen des Lösers). */
function sampler(state: GameState, seat: Seat, rng: () => number): () => World | null {
  const f = formatOf(state);
  const t = kindTables(state.kind!, f);
  const code = (c: Card) => t.codeOf[cardKey(c)]!;
  const plays = allTricks(state);
  const known: Card[] = [...state.hands[seat]!, ...plays.flat().map((p) => p.card)];
  // Das gerufene Ass hat ein Mitspieler: Es liegt weder beim Alleinspieler noch im Skat.
  const ruf = calledAce(state);
  const ace = ruf && !known.some((c) => sameCard(c, ruf)) ? code(ruf) : -1;
  const soloKnows = seat === state.soloist && state.pickedUp;
  if (soloKnows) known.push(...state.discarded);
  const ouvert = !!state.declaration?.ouvert && state.soloist !== null && state.soloist !== seat;
  if (ouvert) known.push(...state.hands[state.soloist!]!);
  const unknown = createDeck(f.suits).filter((c) => !known.some((k) => sameCard(k, c))).map(code);
  const n = f.players;
  const need = Array.from({ length: n }, (_, s) => (s === seat || (ouvert && s === state.soloist) ? 0 : state.hands[s]!.length));
  const voidMask = new Array<number>(n).fill(0);
  for (const ps of plays) {
    if (!ps.length) continue;
    const lead = code(ps[0]!.card) >> 4;
    for (const p of ps.slice(1)) if (code(p.card) >> 4 !== lead) voidMask[p.seat]! |= 1 << lead;
  }
  const fixed = state.hands.map((h, s) => (need[s] ? [] : h.map(code)));
  const knownSkat = soloKnows ? state.discarded.map(code) : null;
  const order = need.map((_, s) => s).filter((s) => need[s]! > 0).sort((a, b) => popc(voidMask[b]!) - popc(voidMask[a]!));
  return () => {
    const pool = unknown.slice();
    for (let attempt = 0; attempt < 60; attempt++) {
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const x = pool[i]!;
        pool[i] = pool[j]!;
        pool[j] = x;
      }
      const hands = fixed.map((h) => h.slice());
      let ok = true;
      if (attempt < 40) {
        let i = 0;
        for (const s of order) for (let k = 0; k < need[s]!; k++) {
          const c = pool[i++]!;
          if (voidMask[s]! >> (c >> 4) & 1) ok = false;
          hands[s]!.push(c);
        }
        const skat = knownSkat ?? pool.slice(i);
        if (ace >= 0 && (skat.includes(ace) || hands[state.soloist!]!.includes(ace))) ok = false;
        if (ok) return { hands, skat };
      } else {
        const rest = pool.slice();
        for (const s of order) for (let k = 0; k < need[s]!; k++) {
          const i = rest.findIndex((c) => !(voidMask[s]! >> (c >> 4) & 1));
          if (i < 0) { ok = false; break; }
          hands[s]!.push(rest.splice(i, 1)[0]!);
        }
        const skat = knownSkat ?? rest;
        if (ace >= 0 && (skat.includes(ace) || hands[state.soloist!]!.includes(ace))) ok = false;
        if (ok) return { hands, skat };
      }
    }
    return null;
  };
}
const popc = (m: number) => { let n = 0; while (m) { m &= m - 1; n++; } return n; };

/** Was jeder beim Reizen gezeigt hat: höchster mitgegangener Wert und der Wert, bei dem er gepasst hat (0 = unbekannt). */
function bidInfo(state: GameState): { reached: number; refused: number }[] {
  const f = formatOf(state);
  const out = state.hands.map((_, s) => ({ reached: state.bidding.reached[s] ?? 0, refused: 0 }));
  let value = 0;
  let asked = false;
  for (const a of state.actions) {
    if (a.type === 'bid') {
      value = a.value;
      asked = true;
    } else if (a.type === 'hold') asked = false;
    else if (a.type === 'pass') {
      out[a.seat]!.refused = asked ? value : (nextBidValue(value, f) ?? 0);
      asked = false;
    }
  }
  return out;
}

const logistic = (x: number) => -Math.log(1 + Math.exp(-x));

/** Wie gut passt eine Kartenverteilung zu Reizen, Ansage und Drücken? Logarithmus eines Gewichts. */
function plausibility(state: GameState, seat: Seat): (w: World) => number {
  const kind = state.kind as SoloKind;
  const t = kindTables(state.kind!, formatOf(state));
  const info = bidInfo(state);
  const played: Card[][] = [[], [], []];
  for (const p of allPlays(state)) played[p.seat]!.push(p.card);
  const solo = state.soloist!;
  const stakes: Stakes = { ...stakesOf(state), bid: state.bid };
  return (w) => {
    let lw = 0;
    for (let s = 0; s < 3; s++) {
      if (s === seat) continue;
      const pos = posOf(state, s);
      const kept = [...played[s]!, ...w.hands[s]!.map((c) => t.cardOf[c]!)];
      if (s === solo) {
        const skat = w.skat.map((c) => t.cardOf[c]!);
        const all = [...kept, ...skat];
        const spitzen = kind === 'null' ? 0 : Math.abs(matadors(all, kind));
        const hand = !state.pickedUp;
        const ev = expectedPoints(kind, outcome(kind, kept, skat, pos), spitzen, hand, stakes);
        lw += logistic(ev / PRO.tDecl);
        if (state.pickedUp) lw += Math.max(-4, (ev - plansFor(all, pos, stakes, [kind])[0]!.ev) / PRO.tDisc);
      } else {
        const o = bidOutlook(kept, pos);
        const { reached, refused } = info[s]!;
        if (reached) lw += logistic(outlookAt(o, reached) / PRO.tBid);
        if (refused) lw += logistic(-outlookAt(o, refused) / PRO.tBid);
      }
    }
    return lw;
  };
}

/** Zieht `n` Verteilungen, passende bevorzugt (aus `PRO.pool`-mal so vielen Kandidaten). */
function likelyWorlds(state: GameState, seat: Seat, n: number, rng: () => number): World[] {
  const draw = sampler(state, seat, rng);
  const out: World[] = [];
  const useful = PRO.pool > 1 && formatOf(state).variant === 'normal' && state.soloist !== null && !state.declaration?.ouvert;
  const want = useful ? n * PRO.pool : n;
  for (let i = 0; i < want; i++) {
    const w = draw();
    if (w) out.push(w);
  }
  if (!useful || out.length <= n) return out;
  const lw = plausibility(state, seat);
  const ls = out.map(lw);
  const top = Math.max(...ls);
  const keyed = out.map((w, i) => ({ w, k: Math.log(rng() + 1e-12) / Math.max(PRO.floor, Math.exp(ls[i]! - top)) }));
  keyed.sort((a, b) => b.k - a.k);
  return keyed.slice(0, n).map((x) => x.w);
}

const solvers = new Map<string, Solver>();

/** Augen, die der Alleinspieler zum Gewinnen braucht: 61, mit angesagtem oder zum Reizwert nötigem Schneider 90, Schwarz alle. */
export function targetEyes(state: GameState, seat: Seat, open = false): number {
  const f = formatOf(state);
  const d = state.declaration!;
  if (d.schwarz) return f.totalEyes;
  let schneider = d.schneider;
  // Überreizt, wenn es beim einfachen Spiel bleibt: Das weiß nur der Alleinspieler, der den Skat kennt
  // (oder wer alle Karten sieht: `open`).
  if (((seat === state.soloist && state.pickedUp) || open) && d.kind !== 'null') {
    const solo = state.soloist!;
    const played = allPlays(state).filter((p) => p.seat === solo);
    const spitzen = Math.abs(matadors([...state.hands[solo]!, ...played.map((p) => p.card), ...state.discarded], d.kind, f.suits));
    schneider ||= BASE_VALUE[d.kind] * (spitzen + 1 + Number(d.hand)) < state.bid;
  }
  return schneider ? f.totalEyes - f.schneiderAt : winAtOf(state);
}

/** Wert je erlaubter Karte, höher ist besser. */
export function proScores(state: GameState, seat: Seat, rng: () => number): { card: Card; score: number }[] {
  return scoreWorlds(state, seat, likelyWorlds(state, seat, PRO.rolls, rng), targetEyes(state, seat), PRO.nodes, PRO.cap);
}

/** Wert je erlaubter Karte über angenommene Verteilungen: genau gelöst, dazu ein Probespiel nach Faustregeln. */
export function scoreWorlds(state: GameState, seat: Seat, worlds: readonly World[], target: number, maxNodes: number, cap: number): { card: Card; score: number }[] {
  const f = formatOf(state);
  const kind = state.kind!;
  const t = kindTables(kind, f);
  const legal = legalPlays(state);
  const codes = legal.map((c) => t.codeOf[cardKey(c)]!);
  const id = `${f.variant}/${kind}`;
  let S = solvers.get(id);
  if (!S) solvers.set(id, (S = new Solver(kind, f.players, f)));
  const solo = state.soloist!;
  const trick = state.currentTrick!.plays.map((p) => t.codeOf[cardKey(p.card)]!);
  // Partner des Alleinspielers: wer das gerufene Ass gelegt hat oder in dieser Verteilung hat.
  const ruf = calledAce(state);
  const ace = ruf ? t.codeOf[cardKey(ruf)]! : -1;
  const shown = ruf ? allPlays(state).find((p) => sameCard(p.card, ruf))?.seat : undefined;
  const partnerIn = (w: World): Seat | null => (!ruf ? null : (shown ?? w.hands.findIndex((h) => h.includes(ace))));
  const total = legal.map(() => 0);
  let nodes = 0;
  let used = 0;
  const base = kind === 'null' ? 0 : BASE_VALUE[kind as Exclude<SoloKind, 'null'>];
  const room = () => Math.min(cap, Math.max(500, 2 * maxNodes - nodes - S!.nodes));
  for (const w of worlds) {
    if (used >= PRO.min && nodes > maxNodes) break;
    const partner = partnerIn(w);
    const mine = seat === solo || seat === partner;
    const have = state.tricks.filter((x) => x.winner === solo || x.winner === partner).reduce((s, x) => s + x.eyes, 0) + w.skat.reduce((sum, c) => sum + t.eyeOf[c]!, 0);
    S.load(w.hands, partner === null ? [solo] : [solo, partner]);
    /** Wie sicher erreicht der Alleinspieler `eyes` Augen, wenn jetzt Karte `c` fällt? 0, 1 oder offen. */
    const reaches = (c: number, goal: number) => {
      const r = S!.after(c, seat, trick, goal - have, room());
      return r === null ? 0.5 : Number(r);
    };
    codes.forEach((c, k) => {
      let v: number;
      if (kind === 'null') v = reaches(c, have);
      else {
        const win = reaches(c, target);
        v = win;
        // Danach nur noch fragen, was offen ist: Wer gewinnt, wird nicht mehr Schneider, wer verliert, spielt keinen.
        for (const [d, weight] of PRO.soft) v += weight * (win === Number(d < 0) ? win : reaches(c, target + d));
        // Eine Gewinnstufe zählt den Grundwert, verloren doppelt; Gewinn gegen Verlust macht grob 200 Punkte aus.
        if (win !== 0) v += (base / 200) * reaches(c, f.totalEyes - f.schneiderAt);
        v += ((2 * base) / 200) * (win === 1 ? 1 : reaches(c, f.schneiderAt + 1));
      }
      total[k]! += mine ? v : -v;
    });
    used++;
    nodes += S.nodes;
  }
  for (let k = 0; k < legal.length; k++) total[k]! /= Math.max(1, used);
  for (const w of worlds) {
    const hands = w.hands.map((h) => h.map((c) => t.cardOf[c]!));
    const skatEyes = w.skat.reduce((sum, c) => sum + t.eyeOf[c]!, 0);
    const partner = partnerIn(w);
    const trust = seat === solo || seat === partner ? PRO.rollS : PRO.rollD;
    legal.forEach((card, k) => (total[k]! += (trust * rolloutValue(state, seat, hands, skatEyes, card, partner)) / 100 / worlds.length));
  }
  return legal.map((card, k) => ({ card, score: total[k]! }));
}

/** Beste Karte; bei Gleichstand die mit weniger Augen. */
export function proCard(state: GameState, seat: Seat, rng: () => number): Card {
  const sc = proScores(state, seat, rng);
  return sc.reduce((a, b) => (b.score > a.score + 1e-9 || (Math.abs(b.score - a.score) <= 1e-9 && eyes(b.card) < eyes(a.card)) ? b : a)).card;
}

// ---------------------------------------------------------------------------
// Reizen, Drücken, Ansage
// ---------------------------------------------------------------------------

export const stakesOf = (state: GameState): Omit<Stakes, 'bid'> => ({ scoring: state.config.rules.scoring, bockFactor: state.config.bockFactor });
export const posOf = (state: GameState, seat: Seat) => (seat - state.config.dealer - 1 + 3) % 3;
/** Fester Zufall je Blatt, damit dieselben Karten immer gleich weit reizen. */
const handRng = (hand: readonly Card[]) => createRng(hand.reduce((n, c) => (n * 31 + cardKey(c)) >>> 0, 7));

/** Reizwert, um den es für den Spieler am Zug gerade geht: halten oder als Nächstes sagen. */
export const bidAtStake = (state: GameState): number | undefined => (state.bidding.awaitingAnswer ? state.bidding.value : legalBids(state)[0]);

/** Empfehlung beim Reizen, nur aus den eigenen zehn Karten. */
export interface BidAdvice {
  /** Der Reizwert, um den es gerade geht. */
  value: number;
  /** Mitgehen (sagen, halten, spielen) oder passen? */
  play: boolean;
  /** Knappe Sache: Beides ist vertretbar. */
  close: boolean;
  /** Erwartete Punkte und Gewinnchance (0–1), wenn man das Spiel bei `value` bekommt. */
  ev: number;
  win: number;
  /** Bis zu diesem Reizwert lohnt es sich (0 = gar nicht). */
  upTo: number;
}

/** Bis zu so vielen erwarteten Punkten Abstand ist die Empfehlung knapp. */
const CLOSE_CALL = 10;

/** Aussichten der eigenen zehn Karten, wenn man das Spiel zu einem Reizwert bekommt: mit Skat oder aus der Hand. */
function prospects(state: GameState, seat: Seat): (bid: number) => { ev: number; win: number } {
  const hand = state.hands[seat]!;
  const fc = forecast(hand, posOf(state, seat), stakesOf(state), handRng(hand), PRO.skats);
  return (bid) => {
    const skat = fc.withSkat(bid);
    const own = fc.handGame(bid);
    return own.ev > skat.ev ? own : skat;
  };
}

/** So viele Punkte muss ein Spiel erwarten lassen, damit es sich lohnt. */
const bidLimit = (state: GameState) => (state.bidding.stage === 3 ? PRO.passLast : PRO.pass);

/**
 * Berichtigte Gewinnchance. Die Schätzung vor dem Reizen ist zu hoch, vor allem bei mittleren Blättern: Sie
 * nimmt je Skat die beste von vielen Drückungen und lernte an schwächeren Gegenspielern. Angepasst an 1.820
 * Zufallsblätter, die der stärkste Computer zu 18 ausgespielt hat (geschätzt 63 %, gewonnen 48 %; 87 % zu 84 %).
 */
export function realWin(win: number): number {
  const p = Math.min(0.99, Math.max(0.01, win));
  return win <= 0 ? 0 : 1 / (1 + Math.exp(0.312 - 0.901 * Math.log(p / (1 - p))));
}

/** Punkte zwischen gewonnen und verloren bei einem üblichen Spielwert (28). */
export const swing = (s: Omit<Stakes, 'bid'>) => (s.scoring === 'einfach' ? 0 : 140) + 3 * 28 * s.bockFactor;

/**
 * Lohnt es sich, weiter zu reizen? Null, wenn `seat` gerade nicht reizt oder es kein normales Skat ist.
 * Der Computer selbst reizt mit der unberichtigten Schätzung etwas mutiger; im Vergleich der Spielstärke
 * machte das keinen Unterschied, eine angezeigte Chance soll aber stimmen.
 */
export function bidAdvice(state: GameState, seat: Seat): BidAdvice | null {
  if (state.phase !== 'bidding' || state.turn !== seat || formatOf(state).variant !== 'normal') return null;
  const value = bidAtStake(state);
  if (value === undefined) return null;
  const raw = prospects(state, seat);
  const at = (bid: number) => {
    const r = raw(bid);
    const win = realWin(r.win);
    return { win, ev: r.ev + (win - r.win) * swing(stakesOf(state)) };
  };
  const limit = bidLimit(state);
  const { ev, win } = at(value);
  let upTo = 0;
  for (const v of bidValuesOf()) {
    if (at(v).ev <= limit) break;
    upTo = v;
  }
  return { value, play: ev > limit, close: Math.abs(ev - limit) < CLOSE_CALL, ev, win, upTo };
}

const plain = (kind: SoloKind, hand: boolean): Declaration => ({ kind, hand, schneider: false, schwarz: false, ouvert: false });

/** Anteil der Verteilungen, in denen ein Null auch dann hält, wenn alle Karten offen liegen. */
function nullSafety(kept: readonly Card[], skat: readonly Card[], pos: number, rng: () => number, n = 60): number {
  // Offensichtlich zu riskant: gar nicht erst rechnen.
  if (nullRiskCount(kept) > 1) return 0;
  const t = kindTables('null');
  const code = (c: Card) => t.codeOf[cardKey(c)]!;
  const rest = createDeck().filter((c) => !kept.some((k) => sameCard(k, c)) && !skat.some((k) => sameCard(k, c)));
  const own = kept.map(code);
  const S = new Solver('null');
  let ok = 0;
  for (let i = 0; i < n; i++) {
    const p = shuffle(rest, rng).map(code);
    S.load([own, p.slice(0, 10), p.slice(10)], [0]);
    if (S.atLeast(0, (3 - pos) % 3)) ok++;
  }
  return ok / n;
}

/** Karten, unter denen zu wenige eigene kleinere liegen. */
function nullRiskCount(hand: readonly Card[]): number {
  const order = ['7', '8', '9', '10', 'B', 'D', 'K', 'A'];
  return SUITS.reduce((n, suit) => {
    const cs = hand.filter((c) => c.suit === suit).map((c) => order.indexOf(c.rank)).sort((a, b) => a - b);
    return n + cs.filter((r, i) => r > 2 * i).length;
  }, 0);
}

/** Kontra bzw. Re: nur wenn das Spiel nach den Stichproben klar verloren (bzw. gewonnen) ist. */
export function proKontra(state: GameState, seat: Seat, rng: () => number): boolean {
  const kind = state.kind!;
  if (kind === 'ramsch') return false;
  if (seat === state.soloist) return winChance(outcome(kind, state.hands[seat]!, state.discarded, posOf(state, seat))) > PRO.re;
  return soloChance(state, seat, rng) < PRO.kontra;
}

/** Anteil der Verteilungen, in denen der Alleinspieler bei offenen Karten gewinnt, aus Sicht eines Gegenspielers. */
export function soloChance(state: GameState, seat: Seat, rng: () => number): number {
  const kind = state.kind!;
  const solo = state.soloist!;
  const t = kindTables(kind);
  const S = new Solver(kind);
  let won = 0;
  const ws = likelyWorlds(state, seat, 40, rng);
  const trick = state.currentTrick!.plays.map((p) => t.codeOf[cardKey(p.card)]!);
  for (const w of ws) {
    S.load(w.hands, [solo]);
    const need = kind === 'null' ? 0 : 61 - w.skat.reduce((n, c) => n + t.eyeOf[c]!, 0);
    if (S.atLeast(need, state.turn!, trick, PRO.cap) !== false) won++;
  }
  return ws.length > 0 ? won / ws.length : 1;
}

/** Reizen, Hand oder Skat, Drücken, Ansage. */
export function proSetup(state: GameState, seat: Seat, rng: () => number): GameAction | null {
  const hand = state.hands[seat]!;
  const pos = posOf(state, seat);
  const stakes: Stakes = { ...stakesOf(state), bid: state.bid };
  switch (state.phase) {
    case 'bidding': {
      const value = bidAtStake(state);
      if (value === undefined || prospects(state, seat)(value).ev <= bidLimit(state)) return { type: 'pass', seat };
      return state.bidding.awaitingAnswer ? { type: 'hold', seat } : { type: 'bid', seat, value };
    }
    case 'skat': {
      const fc = forecast(hand, pos, stakesOf(state), handRng(hand), 80);
      const h = fc.handGame(state.bid);
      if (h.ev > fc.withSkat(state.bid).ev + PRO.handMargin) return { type: 'declare', seat, declaration: plain(h.kind, true) };
      return { type: 'pickup', seat };
    }
    case 'discard':
      return { type: 'discard', seat, cards: plansFor(hand, pos, stakes)[0]!.discard.map(cardId) };
    case 'declare': {
      const all = [...hand, ...state.discarded];
      let best: { d: Declaration; ev: number } | null = null;
      for (const kind of SOLO_KINDS) {
        const d = plain(kind, false);
        if (checkDeclaration(state, seat, d) !== null) continue;
        const ev = expectedPoints(kind, outcome(kind, hand, state.discarded, pos), kind === 'null' ? 0 : Math.abs(matadors(all, kind)), false, stakes);
        if (!best || ev > best.ev) best = { d, ev };
      }
      // Offen gespielt zählt ein Null doppelt so viel: lohnt sich, wenn er auch gegen offene Karten fast immer hält.
      const ouvert: Declaration = { ...plain('null', false), ouvert: true };
      if (checkDeclaration(state, seat, ouvert) === null) {
        const safe = nullSafety(hand, state.discarded, pos, rng);
        const factor = stakes.bockFactor;
        const extra = stakes.scoring === 'einfach' ? [0, 0] : [50, 90];
        const ev = safe * (46 * factor + extra[0]!) - (1 - safe) * (92 * factor + extra[1]!);
        if (!best || ev > best.ev) best = { d: ouvert, ev };
      }
      return { type: 'declare', seat, declaration: best!.d };
    }
    default:
      return null;
  }
}

/**
 * Nächste Aktion des stärksten Computers im normalen Skat. Null, wenn er nichts zu tun hat oder die Lage
 * den Faustregeln überlässt (Ramsch, Schieben).
 */
export function proAction(state: GameState, seat: Seat, rng: () => number): GameAction | null {
  if (state.kind === 'ramsch') return null;
  if (state.phase === 'playing') {
    const k = legalKontra(state, seat);
    if (k.length > 0 && proKontra(state, seat, rng)) return { type: 'kontra', seat, level: k[0]! };
    if (state.turn !== seat) return null;
    const legal = legalPlays(state);
    return { type: 'play', seat, card: cardId(legal.length === 1 ? legal[0]! : proCard(state, seat, rng)) };
  }
  return state.turn === seat ? proSetup(state, seat, rng) : null;
}
