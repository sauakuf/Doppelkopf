import { sumEyes } from './cards.js';
import { isKaroAss, isKreuzBube } from './rules.js';
import type { Accusation, Contract, GameResult, GameState, Party, Play, ScoreItem, Seat, SpecialKey } from './types.js';
import { levelIndex, otherParty } from './types.js';

/** Augen, die eine Partei gegen eine gegnerische Absage der Stufe 1–4 mindestens braucht (TSR 7.1). */
const BREAK_ABSAGE = [0, 90, 60, 30, 0];
/** Augen, die eine Partei für die eigene Absage der Stufe 1–3 braucht; Stufe 4 ("schwarz") verlangt alle Stiche. */
const MEET_ABSAGE = [0, 151, 181, 211, 0];
/** Für (e)/(f): erreichte Augen gegen gegnerische Absage der Stufe 1–4. */
const AGAINST_ABSAGE = [0, 120, 90, 60, 30];
const AGAINST_KEYS = ['', 'gegen-keine90', 'gegen-keine60', 'gegen-keine30', 'gegen-schwarz'];
const ABSAGE_KEYS = ['', 'keine90', 'keine60', 'keine30', 'schwarz'];

interface PartyStats {
  eyes: number;
  tricks: number;
  level: number;
}

/** Hat die Partei ihr Ziel erreicht (TSR 7.1.1 / 7.1.2)? */
function wins(own: PartyStats, opp: PartyStats, party: Party): boolean {
  if (own.level >= 1) {
    return own.level === 4 ? opp.tricks === 0 : own.eyes >= MEET_ABSAGE[own.level]!;
  }
  if (opp.level >= 1) {
    return opp.level === 4 ? own.tricks > 0 : own.eyes >= BREAK_ABSAGE[opp.level]!;
  }
  // Ohne Absagen: Re braucht 121, Kontra 120. Hat nur die Gegenseite angesagt, genügen 120.
  const onlyOppAnnounced = opp.level === 0 && own.level < 0;
  if (party === 're') return own.eyes >= (onlyOppAnnounced ? 120 : 121);
  return own.eyes >= (own.level === 0 && opp.level < 0 ? 121 : 120);
}

/**
 * Höchste Stufe, die eine Partei angesagt hat (-1 = keine Ansage). `parties`: mit diesen Parteien statt der
 * jetzigen (Probespiele mit „Bonn spezial“, in denen die Parteien wechseln).
 */
export const partyLevel = (state: GameState, party: Party, parties?: readonly Party[]): number => state.announcements.filter((a) => (parties ? parties[a.seat] : a.party) === party).reduce((m, a) => Math.max(m, levelIndex(a.level)), -1);

/**
 * Augen, die `party` zum Sieg braucht, nach den bisherigen An- und Absagen (wie `wins`; schwarz
 * näherungsweise als 240 bzw. 1 Auge). Für die Probespiele der Computergegner.
 */
export function goalEyes(state: GameState, party: Party, parties?: readonly Party[]): number {
  const own = partyLevel(state, party, parties);
  const opp = partyLevel(state, otherParty(party), parties);
  if (own >= 1) return own === 4 ? 240 : MEET_ABSAGE[own]!;
  if (opp >= 1) return opp === 4 ? 1 : BREAK_ABSAGE[opp]!;
  if (party === 're') return opp === 0 && own < 0 ? 120 : 121;
  return own === 0 && opp < 0 ? 121 : 120;
}

/** Punkte nach TSR 7.2.2 (a): unter 90/60/30/schwarz, gutgeschrieben der Gegenpartei von `loser`. */
function underItems(loser: PartyStats, beneficiary: Party): ScoreItem[] {
  const items: ScoreItem[] = [];
  const add = (key: string) => items.push({ key, party: beneficiary, points: 1, special: false });
  if (loser.eyes < 90) add('unter90');
  if (loser.eyes < 60) add('unter60');
  if (loser.eyes < 30) add('unter30');
  if (loser.tricks === 0) add('schwarz');
  return items;
}

/** Punkte nach TSR 7.2.2 (e)/(f): von `party` erreichte Augen gegen Absagen der Gegenpartei. */
function againstItems(own: PartyStats, opp: PartyStats, party: Party): ScoreItem[] {
  const items: ScoreItem[] = [];
  for (let l = 1; l <= opp.level; l++) {
    if (own.eyes >= AGAINST_ABSAGE[l]!) items.push({ key: AGAINST_KEYS[l]!, party, points: 1, special: false });
  }
  return items;
}

function specialItems(state: GameState, parties: Party[], winner: Party | null, solo: boolean, complete = true): ScoreItem[] {
  const items: ScoreItem[] = [];
  const scopes = state.config.rules.specials;
  const on = (key: SpecialKey) => scopes[key] === 'alle' || (scopes[key] === 'ohne-soli' && !solo);
  // "Gegen die Kreuz Damen" nur im Normalspiel (TSR 7.2.3).
  if (winner === 'kontra' && !solo) items.push({ key: 'gegen-die-alten', party: 'kontra', points: 1, special: true });
  state.tricks.forEach((t, i) => {
    const winnerParty = parties[t.winner]!;
    const trickNumber = i + 1;
    const add = (key: string, points = 1) => items.push({ key, party: winnerParty, points, special: true, trickNumber });
    // Abgebrochenes Spiel: Es gab keinen letzten Stich (kein Karlchen, kein Fuchs am Schwanz).
    const last = complete && trickNumber === state.tricks.length;
    const winningCard = t.plays.find((p) => p.seat === t.winner)!.card;
    const caught = (p: Play) => parties[p.seat] !== winnerParty;

    if (on('doppelkopf') && t.eyes >= 40) add('doppelkopf');
    for (const p of t.plays) {
      if (!isKaroAss(p.card) || !caught(p)) continue;
      // Hausregel „Fuchs am Schwanz“: im letzten Stich gefangen zählt der Fuchs 2 statt 1.
      if (last && on('fuchsAmSchwanz')) add('fuchs-am-schwanz', 2);
      else if (on('fuchsGefangen')) add('fuchs');
    }
    if (!last) return;
    if (on('karlchen') && isKreuzBube(winningCard)) add('karlchen');
    if (on('karlchenGefangen')) for (const p of t.plays) if (isKreuzBube(p.card) && caught(p)) add('karlchen-gefangen');
  });
  return items;
}

/** Ergebnis, wenn kein Spiel zustande kam (geschmissen). */
export function noGameResult(): GameResult {
  return {
    scoring: 'kein-spiel',
    parties: ['kontra', 'kontra', 'kontra', 'kontra'],
    eyes: { re: 0, kontra: 0 },
    tricks: { re: 0, kontra: 0 },
    winner: null,
    items: [],
    reValue: 0,
    scores: [0, 0, 0, 0],
  };
}

/** true, wenn das Spiel wie ein Solo abgerechnet wird. */
export function isSoloScoring(contract: Contract): boolean {
  return (
    contract.type === 'solo' ||
    contract.type === 'stille-hochzeit' ||
    (contract.type === 'hochzeit' && contract.clarifiedAtTrick !== null && contract.partner === null)
  );
}

/** Wie `isSoloScoring`, auch mit „Bonn spezial“: Wer mit der zweiten Pik Dame allein spielt, zählt wie ein Solist. */
export const scoresAsSolo = (state: GameState): boolean => !!state.bonn || (!!state.contract && isSoloScoring(state.contract));

/** Rechnet ein beendetes Spiel nach TSR 7 ab (Plus-Minus-Wertung). */
export function scoreGame(state: GameState): GameResult {
  const parties = state.parties.map((p) => p ?? 'kontra') as [Party, Party, Party, Party];
  const solo = scoresAsSolo(state);

  const stats = (party: Party): PartyStats => {
    const won = state.tricks.filter((t) => parties[t.winner] === party);
    return {
      eyes: sumEyes(won.flatMap((t) => t.plays.map((p) => p.card))),
      tricks: won.length,
      level: partyLevel(state, party),
    };
  };
  const re = stats('re');
  const kontra = stats('kontra');
  const of = (p: Party) => (p === 're' ? re : kontra);

  const reWins = wins(re, kontra, 're');
  const kontraWins = wins(kontra, re, 'kontra');
  if (reWins && kontraWins) throw new Error('Interner Fehler: beide Parteien gewinnen');
  const winner: Party | null = reWins ? 're' : kontraWins ? 'kontra' : null;

  const items: ScoreItem[] = [];
  if (winner) {
    const loser = otherParty(winner);
    const add = (key: string, points = 1) => items.push({ key, party: winner, points, special: false });
    add('gewonnen');
    items.push(...underItems(of(loser), winner));
    // (b) Ansagen, (c)/(d) Absagen – zählen immer für den Gewinner.
    const rules = state.config.rules;
    for (const p of ['re', 'kontra'] as const) {
      const lvl = of(p).level;
      if (lvl >= 0 && !rules.announcementsDouble) add(`${p}-angesagt`, rules.onePointPerAnnouncement ? 1 : 2);
      for (let l = 1; l <= lvl; l++) add(`${p}-${ABSAGE_KEYS[l]}`);
    }
    items.push(...againstItems(of(winner), of(loser), winner));
    // Hausregel: Re und Kontra verdoppeln jeweils den bisherigen Spielwert.
    if (rules.announcementsDouble) {
      for (const p of ['re', 'kontra'] as const) {
        if (of(p).level < 0) continue;
        const value = items.reduce((sum, it) => sum + it.points, 0);
        add(`${p}-verdoppelt`, value);
      }
    }
  } else {
    // TSR 7.1.3: Keine Partei gewinnt – nur (a), (e), (f) und Sonderpunkte.
    items.push(...underItems(kontra, 're'), ...underItems(re, 'kontra'));
    items.push(...againstItems(re, kontra, 're'), ...againstItems(kontra, re, 'kontra'));
  }
  items.push(...specialItems(state, parties, winner, solo));
  if (state.config.bock) {
    // Bockspiel: jede Partei bekommt ihre Punkte noch einmal.
    for (const p of ['re', 'kontra'] as const) {
      const v = items.filter((it) => it.party === p).reduce((a, it) => a + it.points, 0);
      if (v) items.push({ key: 'bock', party: p, points: v, special: false });
    }
  }

  const reValue = items.reduce((sum, it) => sum + (it.party === 're' ? it.points : -it.points), 0);
  const scores = parties.map((p) => {
    const sign = p === 're' ? 1 : -1;
    const factor = solo && p === 're' ? 3 : 1;
    return sign * factor * reValue + 0; // "+ 0" normalisiert -0 zu 0
  }) as [number, number, number, number];

  return {
    scoring: solo ? 'solo' : 'normal',
    parties,
    eyes: { re: re.eyes, kontra: kontra.eyes },
    tricks: { re: re.tricks, kontra: kontra.tricks },
    winner,
    items,
    reValue,
    ...(state.bonn ? { bonn: { ...state.bonn } } : {}),
    scores,
  };
}

/**
 * Punkte je Sitz, wie sie ohne Hausregeln zum Erhöhen wären: kein Bock, keine Strafen, und jede Ansage zählt genau 1, egal
 * ob sie nach den Regeln 2 bringt oder den Spielwert verdoppelt. So sind Punkte von verschiedenen Tischen vergleichbar.
 */
export function plainScores(result: GameResult): number[] {
  const points = ({ key, points: n }: ScoreItem) => (key === 'bock' ? 0 : /^(re|kontra)-(angesagt|verdoppelt)$/.test(key) ? 1 : n);
  const re = result.items.reduce((sum, it) => sum + (it.party === 're' ? points(it) : -points(it)), 0);
  return result.parties.map((p) => (p === 're' ? (result.scoring === 'solo' ? 3 : 1) * re : -re) + 0);
}

/**
 * Strafwert W für ein Falschbedienen von `culprit` (oder einen falschen Ruf des Rufers), siehe `RevokePenalty`.
 * Gerechnet mit dem Stand im Moment des Rufs.
 */
export function revokeValue(state: GameState, culprit: Seat): number {
  const rules = state.config.rules;
  const parties = state.parties.map((p) => p ?? 'kontra') as Party[];
  const own = parties[culprit]!;
  const opp = otherParty(own);
  if (rules.revokePenalty === 'fest' || rules.revokePenalty === 'fest-weiter') return 1;
  if (rules.revokePenalty === 'ddv') return 4 + Math.max(0, partyLevel(state, opp));
  // „Verloren“: Die Gegenpartei bekommt, was sie für einen Sieg bekäme, ohne Augen-Punkte (unter 90 …).
  let value = 1;
  for (const p of ['re', 'kontra'] as const) {
    const lvl = partyLevel(state, p);
    if (lvl >= 0 && !rules.announcementsDouble) value += rules.onePointPerAnnouncement ? 1 : 2;
    if (lvl >= 1) value += lvl;
  }
  if (rules.announcementsDouble) for (const p of ['re', 'kontra'] as const) if (partyLevel(state, p) >= 0) value *= 2;
  const complete = state.tricks.length === (rules.withNines ? 12 : 10);
  const solo = scoresAsSolo(state);
  for (const it of specialItems(state, parties, null, solo, complete)) value += it.party === opp ? it.points : -it.points;
  value = Math.max(1, value) + 1;
  return state.config.bock ? value * 2 : value;
}

/** Strafen der Rufe „Falsch bedient!“ in die Punkte einrechnen: Der Schuldige zahlt 3×W, die anderen bekommen je W. */
export function withAccusations(result: GameResult, accusations: readonly Accusation[] | undefined): GameResult {
  if (!accusations?.length) return result;
  const scores = [...result.scores] as GameResult['scores'];
  for (const a of accusations) for (let s = 0; s < 4; s++) scores[s] = scores[s]! + (s === a.culprit ? -3 * a.value : a.value);
  return { ...result, scores, accusations: accusations.map((a) => ({ ...a })) };
}

/** Ergebnis eines Spiels, das nach einem berechtigten Ruf „Falsch bedient!“ abgebrochen wurde: Es zählen nur die Strafen. */
export function abortedResult(state: GameState): GameResult {
  const parties = state.parties.map((p) => p ?? 'kontra') as [Party, Party, Party, Party];
  const base: GameResult = {
    scoring: scoresAsSolo(state) ? 'solo' : 'normal',
    parties,
    eyes: { re: 0, kontra: 0 },
    tricks: { re: 0, kontra: 0 },
    winner: null,
    items: [],
    reValue: 0,
    scores: [0, 0, 0, 0],
    aborted: true,
  };
  for (const t of state.tricks) {
    const p = parties[t.winner]!;
    base.eyes[p] += t.eyes;
    base.tricks[p] += 1;
  }
  return withAccusations(base, state.accusations);
}
