import { type Card, sameCard } from '@doppelkopf/skat-engine';
import { calledAce, isTrump, modeOf, power, trumpsOf } from './rules.js';
import { type Contract, type GameResult, type GameState, HAND_SIZE, PLAYERS, SEATS } from './types.js';

/** Grundtarif: Rufspiel, Ramsch, Schneider, Schwarz und jeder Laufende. */
export const BASE = 10;

/** Laufende: die höchsten Trümpfe ohne Lücke auf einer Seite, mindestens drei (Wenz und Geier: zwei). */
export function countLaufende(hands: readonly (readonly Card[])[], party: readonly number[], contract: Contract): number {
  const mode = modeOf(contract);
  const inParty = trumpsOf(mode).map((t) => party.some((s) => hands[s]!.some((c) => sameCard(c, t))));
  let n = 1;
  while (n < inParty.length && inParty[n] === inParty[0]) n++;
  return n >= (mode === 'wenz' || mode === 'geier' ? 2 : 3) ? n : 0;
}

/** Punkte, die jeder Verlierer je Gewinner zahlt, ohne Kontra. */
export function gameValue(contract: Contract, soloValue: number, x: { schneider: boolean; schwarz: boolean; laufende: number; sie: boolean }): number {
  const base = contract.type === 'ruf' ? BASE : soloValue;
  if (x.sie) return base * 4;
  const tout = contract.type !== 'ruf' && !!contract.tout;
  // Beim Tout zählen Schneider und Schwarz nicht extra, dafür alles doppelt.
  const steps = x.laufende + (tout ? 0 : Number(x.schneider) + Number(x.schwarz));
  return (base + steps * BASE) * (tout ? 2 : 1);
}

export const partnerOf = (g: Pick<GameState, 'contract' | 'initialHands'>): number | null => {
  const ace = calledAce(g.contract);
  if (!ace) return null;
  const s = g.initialHands.findIndex((h) => h.some((c) => sameCard(c, ace)));
  return s < 0 ? null : s;
};

export function scoreGame(g: GameState): GameResult {
  const eyes = SEATS.map((s) => g.tricks.reduce((n, t) => n + (t.winner === s ? t.eyes : 0), 0));
  const tricks = SEATS.map((s) => g.tricks.filter((t) => t.winner === s).length);
  const empty: GameResult = {
    type: 'eingepasst', contract: null, declarer: null, partner: null, won: false, eyes, tricks, partyEyes: 0,
    schneider: false, schwarz: false, laufende: 0, sie: false, kontraFactor: 1, value: 0, scores: SEATS.map(() => 0),
  };
  if (g.ramsch) return scoreRamsch(g, empty);
  if (!g.contract || g.declarer === null) return empty;

  const { contract, declarer } = g;
  const partner = partnerOf(g);
  const party = partner === null ? [declarer] : [declarer, partner];
  const partyEyes = party.reduce((n, s) => n + eyes[s]!, 0);
  const partyTricks = party.reduce((n, s) => n + tricks[s]!, 0);
  const tout = contract.type !== 'ruf' && !!contract.tout;
  const won = tout ? partyTricks === HAND_SIZE : partyEyes >= 61;
  // Die Gegner sind mit 30 Augen aus dem Schneider, die Spielerpartei erst mit 31.
  const schneider = partyEyes >= 91 || partyEyes <= 30;
  const schwarz = partyTricks === HAND_SIZE || partyTricks === 0;
  const laufende = countLaufende(g.initialHands, party, contract);
  const sie = contract.type === 'solo' && g.initialHands[declarer]!.every((c) => c.rank === 'D' || c.rank === 'B');
  const kontraFactor = 2 ** g.kontra.length;
  const value = gameValue(contract, g.config.rules.soloValue, { schneider, schwarz, laufende, sie }) * kontraFactor;
  // Allein zahlt oder bekommt man dreifach, zu zweit jeder einfach.
  const scores = SEATS.map((s) => (party.includes(s) ? (won ? 1 : -1) * value * (party.length === 1 ? PLAYERS - 1 : 1) : (won ? -1 : 1) * value));
  return { ...empty, type: 'spiel', contract, declarer, partner, won, partyEyes, schneider, schwarz, laufende, sie, kontraFactor, value, scores };
}

/**
 * Ramsch: Wer die meisten Augen hat, zahlt an alle. Bei Gleichstand verliert, wer mehr Stiche, dann mehr Trümpfe, dann den
 * höheren Trumpf in den Stichen hat. Jede Jungfrau (kein Stich) verdoppelt. Alle Stiche: Durchmarsch, die anderen zahlen.
 */
function scoreRamsch(g: GameState, empty: GameResult): GameResult {
  const { eyes, tricks } = empty;
  const durchmarsch = tricks.indexOf(HAND_SIZE);
  if (durchmarsch >= 0) {
    const value = BASE * 4;
    return { ...empty, type: 'ramsch', won: true, value, scores: SEATS.map((s) => (s === durchmarsch ? 3 * value : -value)), ramsch: { loser: null, durchmarsch, jungfrau: [] } };
  }
  const trumps = SEATS.map((s) => g.tricks.filter((t) => t.winner === s).flatMap((t) => t.plays.map((p) => p.card)).filter((c) => isTrump(c, 'herz')));
  const key = (s: number) => [eyes[s]!, tricks[s]!, trumps[s]!.length, Math.max(0, ...trumps[s]!.map((c) => power(c, 'herz')))];
  const loser = SEATS.slice().sort((a, b) => {
    const [x, y] = [key(a), key(b)];
    const i = x.findIndex((v, k) => v !== y[k]);
    return i < 0 ? 0 : y[i]! - x[i]!;
  })[0]!;
  const jungfrau = SEATS.filter((s) => tricks[s] === 0);
  const value = BASE * 2 ** jungfrau.length;
  return { ...empty, type: 'ramsch', value, scores: SEATS.map((s) => (s === loser ? -3 * value : value)), ramsch: { loser, durchmarsch: null, jungfrau } };
}
