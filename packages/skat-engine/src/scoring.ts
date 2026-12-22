import { sumEyes } from './cards.js';
import { formatOf } from './format.js';
import { partnerOf, winAtOf } from './partner.js';
import { BASE_VALUE, matadors, nullValue } from './rules.js';
import type { BockTrigger, GameResult, GameState, Seat } from './types.js';
import { seatsOf } from './types.js';

const perSeat = <T>(state: GameState, f: (s: Seat) => T): T[] => seatsOf(formatOf(state).players).map(f);

function eyesAndTricks(state: GameState): { eyes: number[]; tricks: number[] } {
  const eyes = perSeat(state, (seat) => state.tricks.filter((t) => t.winner === seat).reduce((n, t) => n + t.eyes, 0));
  const tricks = perSeat(state, (seat) => state.tricks.filter((t) => t.winner === seat).length);
  return { eyes, tricks };
}

/**
 * Prämie je Gegenspieler bei verlorenem Spiel nach Seeger-Fabian: 40 zu dritt, 30 zu viert (ISkO).
 * Skat zu fünft: 30, wenn vier spielen, 20, wenn alle fünf spielen (30, wenn der Alleinspieler einen Partner hat).
 */
export const defenderBonus = (tableSize: number, activePlayers = 3, partner = false): number =>
  activePlayers >= 5 && !partner ? 20 : activePlayers >= 4 || tableSize === 4 ? 30 : 40;

export function eingepasstResult(state: GameState): GameResult {
  return {
    type: 'eingepasst',
    soloist: null,
    declaration: null,
    bid: 0,
    won: false,
    eyes: perSeat(state, () => 0),
    tricks: perSeat(state, () => 0),
    matadors: 0,
    multiplier: 0,
    schneider: false,
    schwarz: false,
    ueberreizt: false,
    value: 0,
    listValue: 0,
    scores: perSeat(state, () => 0),
    kontraFactor: 1,
    bockFactor: state.config.bockFactor,
    bockEvents: [],
  };
}

/** Abrechnung eines beendeten Spiels. */
export function scoreGame(state: GameState): GameResult {
  return state.kind === 'ramsch' ? scoreRamsch(state) : scoreSoloGame(state);
}

function scoreSoloGame(state: GameState): GameResult {
  const rules = state.config.rules;
  const f = formatOf(state);
  const soloist = state.soloist!;
  const d = state.declaration!;
  const { eyes, tricks } = eyesAndTricks(state);
  eyes[soloist]! += sumEyes(state.discarded);
  // Mit Partner zählen Augen und Stiche beider zusammen.
  const partner = partnerOf(state);
  const soloEyes = eyes[soloist]! + (partner === null ? 0 : eyes[partner]!);
  const soloTricks = tricks[soloist]! + (partner === null ? 0 : tricks[partner]!);
  const winAt = winAtOf(state);
  const kontraFactor = 2 ** state.kontra.length;
  const bockFactor = state.config.bockFactor;

  let won: boolean;
  let base: number;
  let m = 0;
  let multiplier = 0;
  let schneider = false;
  let schwarz = false;
  if (d.kind === 'null') {
    won = soloTricks === 0;
    base = nullValue(d);
  } else {
    const cards12 = [...state.initialHands[soloist]!, ...state.initialSkat];
    m = matadors(cards12, d.kind, f.suits);
    schneider = soloEyes >= f.totalEyes - f.schneiderAt || soloEyes <= f.schneiderAt;
    // Schwarz: eine Partei ohne Stich. Endet ein Null vorzeitig, gibt es das nicht; hier werden immer alle Stiche gespielt.
    schwarz = soloTricks === f.handSize || soloTricks === 0;
    multiplier =
      Math.abs(m) + 1 + Number(d.hand) + Number(schneider) + Number(d.schneider) + Number(schwarz) + Number(d.schwarz) + Number(d.ouvert);
    base = BASE_VALUE[d.kind] * multiplier;
    won = soloEyes >= winAt && (!d.schneider || soloEyes >= f.totalEyes - f.schneiderAt) && (!d.schwarz || soloTricks === f.handSize);
  }
  let gameValue = base;
  let ueberreizt = false;
  if (d.kind !== 'null' && gameValue < state.bid) {
    // Überreizt: verloren mit dem kleinsten Vielfachen des Grundwerts, das den Reizwert erreicht.
    ueberreizt = true;
    won = false;
    const b = BASE_VALUE[d.kind];
    gameValue = Math.ceil(state.bid / b) * b;
  }
  const value = gameValue * kontraFactor * bockFactor;
  const listValue = won ? value : -2 * value;
  const scores = perSeat(state, (seat) => {
    // Der Partner bekommt die Hälfte (Spielwert abgerundet).
    const half = Math.floor(listValue / 2);
    if (rules.scoring === 'einfach') return seat === soloist ? listValue : seat === partner ? half : 0;
    if (seat === soloist) return listValue + (won ? 50 : -50);
    if (seat === partner) return half + (won ? 25 : -25);
    return won ? 0 : defenderBonus(state.config.tableSize, f.players, partner !== null);
  });

  const events: BockTrigger[] = [];
  if (state.kontra.length >= 1 && !won) events.push('kontra-verloren');
  if (state.kontra.length >= 2) events.push('re');
  if (d.kind !== 'null' && soloEyes === winAt - 1) events.push('sechzig');
  if (schneider) events.push('schneider');
  if (schwarz) events.push('schwarz');
  if (d.kind === 'grand' && d.hand) events.push('grand-hand');
  if (ueberreizt) events.push('ueberreizt');

  return {
    type: 'spiel',
    soloist,
    ...(partner === null ? {} : { partner }),
    declaration: { ...d },
    bid: state.bid,
    won,
    eyes,
    tricks,
    matadors: m,
    multiplier,
    schneider,
    schwarz,
    ueberreizt,
    value,
    listValue,
    scores,
    kontraFactor,
    bockFactor,
    bockEvents: rules.bock ? events.filter((e) => rules.bockTriggers[e]) : [],
  };
}

function scoreRamsch(state: GameState): GameResult {
  const rules = state.config.rules;
  const f = formatOf(state);
  const seats = seatsOf(f.players);
  const { eyes, tricks } = eyesAndTricks(state);
  // Der Skat gehört dem, der den letzten Stich macht.
  const last = state.tricks[state.tricks.length - 1]!;
  eyes[last.winner]! += sumEyes(state.skat);
  const bockFactor = state.config.bockFactor;
  const geschoben = state.schieben.filter((x) => x.geschoben).length;
  const factor = bockFactor * 2 ** geschoben;

  const durchmarsch = rules.ramschDurchmarsch ? (seats.find((s) => tricks[s] === f.handSize) ?? null) : null;
  let losers: Seat[] = [];
  let jungfrau: Seat[] = [];
  let listValue: number;
  let scores: number[];
  if (durchmarsch !== null) {
    listValue = f.totalEyes * factor;
    scores = perSeat(state, (s) => (s === durchmarsch ? listValue : 0));
  } else {
    const max = Math.max(...eyes);
    losers = seats.filter((s) => eyes[s] === max);
    jungfrau = rules.ramschJungfrau ? seats.filter((s) => tricks[s] === 0) : [];
    listValue = -max * 2 ** jungfrau.length * factor;
    scores = perSeat(state, (s) => (losers.includes(s) ? listValue : 0));
  }
  return {
    type: 'ramsch',
    soloist: null,
    declaration: null,
    bid: 0,
    won: false,
    eyes,
    tricks,
    matadors: 0,
    multiplier: 0,
    schneider: false,
    schwarz: false,
    ueberreizt: false,
    value: Math.abs(listValue),
    listValue,
    scores,
    kontraFactor: 1,
    bockFactor,
    ramsch: { losers, jungfrau, durchmarsch, geschoben },
    bockEvents: [],
  };
}
