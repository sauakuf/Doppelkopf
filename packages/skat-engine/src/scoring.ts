import { sumEyes } from './cards.js';
import { BASE_VALUE, matadors, nullValue } from './rules.js';
import type { BockTrigger, GameResult, GameState, Seat } from './types.js';
import { SEATS } from './types.js';

const triple = <T>(f: (s: Seat) => T): [T, T, T] => [f(0), f(1), f(2)];

function eyesAndTricks(state: GameState): { eyes: [number, number, number]; tricks: [number, number, number] } {
  const eyes = triple((seat) => state.tricks.filter((t) => t.winner === seat).reduce((n, t) => n + t.eyes, 0));
  const tricks = triple((seat) => state.tricks.filter((t) => t.winner === seat).length);
  return { eyes, tricks };
}

/** Prämie je Gegenspieler bei verlorenem Spiel nach Seeger-Fabian. */
export const defenderBonus = (tableSize: 3 | 4): number => (tableSize === 4 ? 30 : 40);

export function eingepasstResult(state: GameState): GameResult {
  return {
    type: 'eingepasst',
    soloist: null,
    declaration: null,
    bid: 0,
    won: false,
    eyes: [0, 0, 0],
    tricks: [0, 0, 0],
    matadors: 0,
    multiplier: 0,
    schneider: false,
    schwarz: false,
    ueberreizt: false,
    value: 0,
    listValue: 0,
    scores: [0, 0, 0],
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
  const soloist = state.soloist!;
  const d = state.declaration!;
  const { eyes, tricks } = eyesAndTricks(state);
  eyes[soloist] += sumEyes(state.discarded);
  const soloEyes = eyes[soloist];
  const soloTricks = tricks[soloist];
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
    m = matadors(cards12, d.kind);
    schneider = soloEyes >= 90 || soloEyes <= 30;
    // Schwarz: eine Partei ohne Stich. Endet ein Null vorzeitig, gibt es das nicht; hier werden immer 10 Stiche gespielt.
    schwarz = soloTricks === 10 || soloTricks === 0;
    multiplier =
      Math.abs(m) + 1 + Number(d.hand) + Number(schneider) + Number(d.schneider) + Number(schwarz) + Number(d.schwarz) + Number(d.ouvert);
    base = BASE_VALUE[d.kind] * multiplier;
    won = soloEyes >= 61 && (!d.schneider || soloEyes >= 90) && (!d.schwarz || soloTricks === 10);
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
  const scores = triple((seat) => {
    if (rules.scoring === 'einfach') return seat === soloist ? listValue : 0;
    if (seat === soloist) return listValue + (won ? 50 : -50);
    return won ? 0 : defenderBonus(state.config.tableSize);
  });

  const events: BockTrigger[] = [];
  if (state.kontra.length >= 1 && !won) events.push('kontra-verloren');
  if (state.kontra.length >= 2) events.push('re');
  if (d.kind !== 'null' && soloEyes === 60) events.push('sechzig');
  if (schneider) events.push('schneider');
  if (schwarz) events.push('schwarz');
  if (d.kind === 'grand' && d.hand) events.push('grand-hand');
  if (ueberreizt) events.push('ueberreizt');

  return {
    type: 'spiel',
    soloist,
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
  const { eyes, tricks } = eyesAndTricks(state);
  // Der Skat gehört dem, der den letzten Stich macht.
  const last = state.tricks[state.tricks.length - 1]!;
  eyes[last.winner] += sumEyes(state.skat);
  const bockFactor = state.config.bockFactor;
  const geschoben = state.schieben.filter((x) => x.geschoben).length;
  const factor = bockFactor * 2 ** geschoben;

  const durchmarsch = rules.ramschDurchmarsch ? (SEATS.find((s) => tricks[s] === 10) ?? null) : null;
  let losers: Seat[] = [];
  let jungfrau: Seat[] = [];
  let listValue: number;
  let scores: [number, number, number];
  if (durchmarsch !== null) {
    listValue = 120 * factor;
    scores = triple((s) => (s === durchmarsch ? listValue : 0));
  } else {
    const max = Math.max(...eyes);
    losers = SEATS.filter((s) => eyes[s] === max);
    jungfrau = rules.ramschJungfrau ? SEATS.filter((s) => tricks[s] === 0) : [];
    listValue = -max * 2 ** jungfrau.length * factor;
    scores = triple((s) => (losers.includes(s) ? listValue : 0));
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
