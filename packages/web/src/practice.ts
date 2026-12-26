/**
 * Übungsmodus: ein Blatt nach Wunsch (eigene Armut, angebotene Armut, Solo mit passender Gewinnchance) und danach
 * dieselben Karten noch einmal, in anderer Reihenfolge oder vom Platz eines anderen aus. Ohne React und ohne
 * Browser-Speicher; gesucht wird im Web Worker (bot-worker.ts).
 */
import {
  type BotLevel,
  type Card,
  type GameAction,
  type GameConfig,
  type GameState,
  type Reservation,
  type RuleSet,
  type Seat,
  type SoloKind,
  SEATS,
  SOLO_KINDS,
  applyAction,
  armutCardCount,
  botAction,
  cardId,
  createDeck,
  createGame,
  createRng,
  dealHands,
  gameEstimate,
  handSizeFor,
  isTrump,
  shuffle,
  simpleBotAction,
  soloAllowed,
  soloValue,
} from '@doppelkopf/engine';
import { randomBotNames } from './bot-names';
import type { SharedGame } from './share';
import { botMoveSeed } from './bot-seed';
import { actorOf } from './table-logic';

export type PracticeKind = 'solo' | 'armut' | 'angebot' | 'gespeichert' | 'zufall';
export const PRACTICE_KINDS: readonly PracticeKind[] = ['solo', 'armut', 'angebot', 'gespeichert', 'zufall'];

/** Abstand im Uhrzeigersinn: 1 = linker Nachbar, 2 = gegenüber, 3 = rechter Nachbar. */
export type Offset = 1 | 2 | 3;
export const OFFSETS: readonly Offset[] = [1, 2, 3];

/** Gewünschte Gewinnchance: egal, ein Bereich von zehn Prozentpunkten ab `pct` oder mindestens `pct`. */
export interface ChanceWish {
  mode: 'egal' | 'bereich' | 'mindestens';
  pct: number;
}

export interface PracticeWish {
  kind: PracticeKind;
  /** Wer die Armut anbietet; null: egal. */
  from: Offset | null;
  chance: ChanceWish;
  /** Stärke der drei Computer. */
  level: BotLevel;
}

/** Ein Übungsblatt vor dem ersten Zug. */
export interface PracticeDeal {
  game: SharedGame;
  /** Zufall der Computer: Wer dasselbe spielt, bekommt dieselben Antworten. */
  seed: number;
  /** Bestes Solo dieses Blatts und seine Gewinnchance mit dem Meister (0–1). */
  solo?: { kind: SoloKind; win: number };
}

/** Regeln fürs Üben: ein einzelnes Spiel, also ohne Pflichtsolo, Bock und Revanche. */
export function practiceRules(rules: RuleSet): RuleSet {
  const { rematch: _, ...rest } = rules;
  return { ...rest, pflichtsolo: false, bock: false };
}

const configOf = (rules: RuleSet, dealer: Seat = 3): GameConfig => ({ rules, dealer, owesPflichtsolo: [false, false, false, false], forcedSoloist: null });

/** Warum es dieses Blatt mit diesen Regeln nicht gibt, sonst null. */
export function impossible(kind: PracticeKind, rules: RuleSet): string | null {
  if ((kind === 'armut' || kind === 'angebot') && !rules.armut3 && !rules.armut4) return 'In deinen Regeln gibt es keine Armut.';
  if (kind === 'solo' && !soloKinds(rules).length) return 'In deinen Regeln gibt es kein Solo.';
  return null;
}

const soloKinds = (rules: RuleSet): SoloKind[] => SOLO_KINDS.filter((k) => soloAllowed(k, rules));

// ---------- Gewinnchance ----------

/**
 * So oft gewinnt der Meister gegen drei Meister ein Solo, dessen Probespiele (`gameEstimate`) die Chance `est` ergeben.
 * Die Probespiele rechnen mit offenen Karten und sind deshalb zu optimistisch. Gemessen mit scripts/solo-chance.ts;
 * spielt der Meister Soli anders, neu messen.
 */
export function masterChance(est: number): number {
  const e = Math.min(0.995, Math.max(0.005, est));
  return 1 / (1 + Math.exp(CHANCE_SHIFT) * ((1 - e) / e));
}
const CHANCE_SHIFT = 0.86;

/** Verteilungen je Solo: grob für alle, genau für die zwei besten. */
const ROUGH = 8;
const FINE = 100;

/** Das Solo mit der größten Gewinnchance für diese Hand, geschätzt nur aus den eigenen Karten. */
export function bestSolo(g: GameState, seat: Seat, seed: number): { kind: SoloKind; est: number; win: number } | null {
  const rng = createRng(seed);
  const rough = soloKinds(g.config.rules).map((kind) => ({ kind, win: gameEstimate(g, seat, kind, ROUGH, rng).win })).sort((a, b) => b.win - a.win);
  const fine = rough.slice(0, 2).map(({ kind }) => {
    const est = gameEstimate(g, seat, kind, FINE, rng).win;
    return { kind, est, win: masterChance(est) };
  });
  return fine.sort((a, b) => b.win - a.win)[0] ?? null;
}

export function chanceFits(win: number, { mode, pct }: ChanceWish): boolean {
  const p = win * 100;
  return mode === 'egal' || (p >= pct && (mode === 'mindestens' || p < pct + 10));
}

/** Faustwert (`soloValue`), unter bzw. über dem sich die genaue Schätzung für den Wunsch kaum lohnt. */
function valueFits(value: number, { mode, pct }: ChanceWish): boolean {
  if (mode === 'egal') return value >= 5;
  if (pct >= 50) return value >= 7;
  if (pct >= 30) return value >= 6;
  return mode === 'mindestens' || value <= 9;
}

// ---------- Suche ----------

/**
 * Im Übungsmodus sagt jeder Computer seine Armut an. Einsteiger und Geübt melden sie sonst nie, man bekäme von ihnen
 * also keine angeboten; ab Könner entscheidet er selbst (Solo oder Armut).
 */
export function practiceMove(g: GameState, seat: Seat, level: BotLevel): GameAction | null {
  if (g.phase !== 'reservations' || level === 'schwer' || level === 'profi' || level === 'gott') return null;
  return armutCardCount(g.hands[seat]!, g.config.rules) === null ? null : { type: 'declare', seat, reservation: { type: 'armut' } };
}

/** Spielt die Vorbehalte (und die Armut) so, wie es am Tisch kommt, wenn der Mensch `own` meldet. Endet vor seiner Antwort auf eine Armut. */
export function playOpening(start: GameState, human: Seat, own: Reservation, level: BotLevel, seed: number): GameState {
  let g = start;
  while (g.phase !== 'playing' && g.phase !== 'finished' && g.phase !== 'armut-rueckgabe') {
    const seat = actorOf(g)!;
    let a: GameAction | null;
    if (seat !== human) a = practiceMove(g, seat, level) ?? botAction(g, seat, level, createRng(botMoveSeed(seed, g)));
    else if (g.phase === 'reservations') a = { type: 'declare', seat, reservation: own };
    else if (g.phase === 'armut-geben') a = simpleBotAction(g, seat);
    else break;
    if (!a) break;
    g = applyAction(g, a);
  }
  return g;
}

/** Kommt das gewünschte Spiel mit diesem Blatt auch zustande? */
function comesOff(g: GameState, human: Seat, wish: PracticeWish, solo: SoloKind | null, seed: number): boolean {
  const own: Reservation = wish.kind === 'armut' ? { type: 'armut' } : solo ? { type: 'solo', kind: solo } : { type: 'gesund' };
  const end = playOpening(g, human, own, wish.level, seed);
  const c = end.contract;
  if (wish.kind === 'armut') return c?.type === 'armut' && c.poor === human && end.phase === 'armut-rueckgabe';
  if (wish.kind === 'angebot') return end.phase === 'armut-angebot' && end.turn === human && c?.type === 'armut' && c.poor === (human + wish.from!) % 4;
  return c?.type === 'solo' && c.soloist === human;
}

/** Aus wie vielen Möglichkeiten: `k` von `n`. */
const choose = (n: number, k: number): number => (k === 0 ? 1 : (choose(n - 1, k - 1) * n) / k);

/**
 * Zufällige Blätter, in denen jeder Sitz höchstens `most` Trümpfe hat. Jedes solche Blatt kommt gleich oft vor, wie
 * beim Mischen mit Wegwerfen, nur ohne die Wartezeit: Eine Armut von links gibt es sonst nur alle 200.000 Blätter.
 */
export function dealWithTrumps(rules: RuleSet, most: readonly number[], rng: () => number): Card[][] {
  const deck = shuffle(createDeck(rules.withNines), rng);
  const trumps = deck.filter((c) => isTrump(c, 'karo'));
  const side = deck.filter((c) => !isTrump(c, 'karo'));
  const size = handSizeFor(rules);
  const ways: { n: number[]; weight: number }[] = [];
  const fill = (n: number[], left: number, weight: number) => {
    if (n.length === 4) {
      if (left === 0) ways.push({ n, weight });
      return;
    }
    for (let k = 0; k <= Math.min(most[n.length]!, size, left); k++) fill([...n, k], left - k, weight * choose(size, k));
  };
  fill([], trumps.length, 1);
  let x = rng() * ways.reduce((sum, w) => sum + w.weight, 0);
  const { n } = ways.find((w) => (x -= w.weight) < 0) ?? ways[ways.length - 1]!;
  return n.map((k) => [...trumps.splice(0, k), ...side.splice(0, size - k)]);
}

/** Mit mehr Trümpfen nimmt ein Computer die Armut selbst mit, bevor man gefragt wird (siehe `botAction`). */
const passLimit = (level: BotLevel): number => (level === 'leicht' ? 7 : level === 'random' || level === 'random+' ? 12 : 6);

/** Höchstzahl Trümpfe je Sitz für die gewünschte Armut. */
function armutLimits(human: Seat, wish: PracticeWish, from: Offset): number[] {
  if (wish.kind === 'armut') return SEATS.map((s) => (s === human ? 4 : 12));
  // Gefragt wird ab dem linken Nachbarn des Armen: Wer zwischen ihm und dem Menschen sitzt, muss ablehnen.
  return SEATS.map((s) => {
    const off = (s - human + 4) % 4;
    return off === from ? 4 : off > from ? passLimit(wish.level) : 12;
  });
}

const seedFrom = (rng: () => number): number => Math.floor(rng() * 2 ** 31);

/** Die Hand `seat` bleibt, die übrigen Karten werden neu verteilt. */
function redealOthers(hands: readonly (readonly Card[])[], seat: Seat, rng: () => number): Card[][] {
  const rest = shuffle(hands.flatMap((h, s) => (s === seat ? [] : h)), rng);
  return hands.map((h, s) => (s === seat ? h.slice() : rest.splice(0, h.length)));
}

/**
 * Ein Blatt nach Wunsch suchen, höchstens etwa `ms` lang; null: in dieser Zeit keins gefunden, dann mit anderem `seed`
 * weitersuchen. Das Spiel kommt zustande: Kein Computer kommt mit einem eigenen Solo zuvor, und eine Armut nimmt jemand mit.
 */
export function searchDeal(wish: PracticeWish, base: RuleSet, seed: number, ms = 250): PracticeDeal | null {
  const rules = practiceRules(base);
  const config = configOf(rules);
  const rng = createRng(seed);
  const names = randomBotNames(3, ['Du'], rng);
  const human = Math.floor(rng() * 4) as Seat;
  const deal = (hands: readonly (readonly Card[])[], botSeed: number, solo?: PracticeDeal['solo']): PracticeDeal => ({
    game: {
      v: 1,
      config,
      hands: hands.map((h) => h.map(cardId)),
      actions: [],
      names: SEATS.map((s) => (s === human ? 'Du' : names[(s - human + 3) % 4]!)),
      levels: SEATS.map((s) => (s === human ? null : wish.level)),
      human,
    },
    seed: botSeed,
    ...(solo ? { solo } : {}),
  });
  const until = Date.now() + ms;
  do {
    const botSeed = seedFrom(rng);
    if (wish.kind === 'armut' || wish.kind === 'angebot') {
      // „Egal, von wem“: jeder Platz gleich oft.
      const from = wish.from ?? OFFSETS[Math.floor(rng() * 3)]!;
      const hands = dealWithTrumps(rules, armutLimits(human, wish, from), rng);
      const poor = wish.kind === 'armut' ? human : (((human + from) % 4) as Seat);
      if (armutCardCount(hands[poor]!, rules) !== null && comesOff(createGame(config, hands), human, { ...wish, from }, null, botSeed)) return deal(hands, botSeed);
      continue;
    }
    let hands = dealHands(seedFrom(rng), rules);
    if (wish.kind === 'zufall') return deal(hands, botSeed);
    if (!valueFits(Math.max(...soloKinds(rules).map((k) => soloValue(hands[human]!, k))), wish.chance)) continue;
    const g = createGame(config, hands);
    if (wish.chance.mode === 'egal') {
      // „Beliebig“ heißt: ein Blatt, mit dem der Meister ein Solo spielen würde.
      const a = botAction({ ...g, turn: human }, human, 'profi', createRng(botSeed));
      if (a?.type !== 'declare' || a.reservation.type !== 'solo') continue;
    }
    const best = bestSolo(g, human, botSeed);
    if (!best || !chanceFits(best.win, wish.chance)) continue;
    // Die Chance hängt nur an der eigenen Hand: Hat ein Computer selbst ein Solo, bekommen die anderen neue Karten.
    for (let i = 0; i < 20; i++) {
      if (comesOff(createGame(config, hands), human, wish, best.kind, botSeed)) return deal(hands, botSeed, { kind: best.kind, win: best.win });
      hands = redealOthers(hands, human, rng);
    }
  } while (Date.now() < until);
  return null;
}

// ---------- Dieselben Karten noch einmal ----------

/** Jemand anderes kommt heraus; Karten und Plätze bleiben. */
export const withLead = (d: PracticeDeal, lead: Seat): PracticeDeal => ({ ...d, game: { ...d.game, config: { ...d.game.config, dealer: ((lead + 3) % 4) as Seat }, actions: [] } });

/** Wer herauskommt. */
export const leadOf = (d: PracticeDeal): Seat => ((d.game.config.dealer + 1) % 4) as Seat;

/** Platz tauschen: Du bekommst Karten und Platz des anderen, er deine. Wer herauskommt, bleibt am selben Platz. */
export function withSeat(d: PracticeDeal, by: Offset): PracticeDeal {
  const { human } = d.game;
  const other = ((human + by) % 4) as Seat;
  const swap = <T,>(list: readonly T[]): T[] => list.map((x, s) => (s === human ? list[other]! : s === other ? list[human]! : x));
  // Das genannte Solo gehörte zum alten Blatt.
  const { solo: _, ...rest } = d;
  return { ...rest, game: { ...d.game, names: swap(d.game.names), levels: swap(d.game.levels), human: other, actions: [] } };
}

/** Übungsblatt aus einem gespeicherten Spiel: dieselben Karten und derselbe Platz, gegen Computer der gewählten Stärke. */
export const dealFromSaved = (g: SharedGame, level: BotLevel, seed: number): PracticeDeal => ({
  game: { ...g, config: configOf(practiceRules(g.config.rules), g.config.dealer), levels: SEATS.map((s) => (s === g.human ? null : level)), actions: [] },
  seed,
});
