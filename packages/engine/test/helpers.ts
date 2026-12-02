import {
  type Card,
  type Contract,
  type GameState,
  type Party,
  type Seat,
  type Trick,
  type AnnouncementLevel,
  createDeck,
  DDV_RULES,
  type RuleSet,
  parseCardId,
  cardId,
  defaultConfig,
  scoreGame,
  sumEyes,
} from '../src/index.js';

export const C = parseCardId;
export const cards = (ids: string) => ids.trim().split(/\s+/).map(parseCardId);

/**
 * Baut 4 Hände: die angegebenen Karten werden fest verteilt, der Rest wird
 * in Deck-Reihenfolge aufgefüllt.
 */
export function handsWith(fixed: Partial<Record<Seat, string>>): Card[][] {
  const hands: Card[][] = [[], [], [], []];
  const used = new Set<string>();
  for (const [seat, ids] of Object.entries(fixed)) {
    for (const c of cards(ids!)) {
      hands[Number(seat)]!.push(c);
      used.add(cardId(c));
    }
  }
  const rest = createDeck().filter((c) => !used.has(cardId(c)));
  for (const h of hands) while (h.length < 12) h.push(rest.shift()!);
  return hands;
}

const PIK: Card[] = cards('pik-A-1 pik-10-1 pik-K-1 pik-D-1 pik-B-1 pik-9-1');

/** Vier Karten (Pik, ohne Sonderpunkt-Karten) mit genau `e` Augen. */
function fourCardsWithEyes(e: number): Card[] {
  for (const a of PIK) for (const b of PIK) for (const c of PIK) for (const d of PIK) {
    if (sumEyes([a, b, c, d]) === e) return [a, b, c, d];
  }
  throw new Error(`Keine 4 Karten mit ${e} Augen`);
}

function distribute(total: number, n: number): number[] {
  if (n === 0) {
    if (total !== 0) throw new Error('Augen ohne Stiche');
    return [];
  }
  const out = Array.from({ length: n }, (_, i) => Math.floor(total / n) + (i < total % n ? 1 : 0));
  // 1 Auge ist mit 4 Karten nicht darstellbar: umverteilen
  for (let i = 0; i < n; i++) if (out[i] === 1 && n > 1) { out[i] = 0; out[(i + 1) % n]! += 1; }
  return out;
}

export interface SyntheticGame {
  contract?: Contract;
  parties?: Party[];
  reEyes: number;
  reTricks: number;
  announcements?: { party: Party; level: AnnouncementLevel }[];
  rules?: RuleSet;
  /** Zusätzliche, explizit gebaute Stiche (zählen in reEyes/reTricks NICHT mit). */
  extraTricks?: Trick[];
}

/**
 * Erzeugt einen künstlichen, beendeten Spielzustand für Abrechnungstests.
 * Die Stiche sind nicht regelkonform gespielt, haben aber die gewünschten Augen.
 */
export function syntheticState(g: SyntheticGame): GameState {
  const parties = g.parties ?? (['re', 're', 'kontra', 'kontra'] as Party[]);
  const reSeat = parties.indexOf('re') as Seat;
  const kontraSeat = parties.indexOf('kontra') as Seat;
  const extra = g.extraTricks ?? [];
  const extraRe = extra.filter((t) => parties[t.winner] === 're');
  const extraKontra = extra.filter((t) => parties[t.winner] === 'kontra');
  const extraEyes = (ts: Trick[]) => ts.reduce((s, t) => s + t.eyes, 0);
  const reCount = g.reTricks - extraRe.length;
  const kontraCount = 12 - g.reTricks - extraKontra.length;
  const kontraEyes = 240 - g.reEyes - extraEyes(extraKontra);

  const mk = (winner: Seat, e: number): Trick => {
    const cs = fourCardsWithEyes(e);
    return { leader: winner, winner, eyes: e, plays: cs.map((card, i) => ({ seat: ((winner + i) % 4) as Seat, card })) };
  };
  const tricks: Trick[] = [
    ...distribute(g.reEyes - extraEyes(extraRe), reCount).map((e) => mk(reSeat, e)),
    ...distribute(kontraEyes, kontraCount).map((e) => mk(kontraSeat, e)),
    ...extra,
  ];
  return {
    config: defaultConfig(0, g.rules ?? DDV_RULES),
    initialHands: [],
    hands: [[], [], [], []],
    phase: 'finished',
    reservations: [],
    contract: g.contract ?? { type: 'normal' },
    armutCards: null,
    schweine: [],
    parties,
    tricks,
    currentTrick: null,
    turn: null,
    announcements: (g.announcements ?? []).map((a) => ({
      seat: parties.indexOf(a.party) as Seat,
      party: a.party,
      level: a.level,
      handSize: 12,
      trickNumber: 1,
      reply: false,
    })),
    result: null,
    actions: [],
  };
}

export const score = (g: SyntheticGame) => scoreGame(syntheticState(g));
export const keys = (r: ReturnType<typeof score>) => r.items.map((i) => `${i.party}:${i.key}`).sort();

import { applyAction, legalPlays, type GameAction, type Reservation } from '../src/index.js';

export const act = (s: GameState, a: GameAction) => applyAction(s, a);

export function declareAll(s: GameState, rs: Partial<Record<Seat, Reservation>> = {}): GameState {
  while (s.phase === 'reservations') {
    const seat = s.turn!;
    s = applyAction(s, { type: 'declare', seat, reservation: rs[seat] ?? { type: 'gesund' } });
  }
  return s;
}

/** Spielt die angegebene Karte für den Spieler am Zug. */
export const playId = (s: GameState, id: string) => applyAction(s, { type: 'play', seat: s.turn!, card: id });

/** Spielt mit "erste erlaubte Karte" weiter, bis `until` gilt oder das Spiel endet. */
export function autoPlay(s: GameState, until: (s: GameState) => boolean = () => false): GameState {
  while (s.phase === 'playing' && !until(s)) s = playId(s, cardId(legalPlays(s)[0]!));
  return s;
}
