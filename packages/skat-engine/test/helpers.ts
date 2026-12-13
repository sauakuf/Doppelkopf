import {
  type Card,
  type Declaration,
  type GameConfig,
  type GameState,
  type RuleSet,
  type Seat,
  type Trick,
  ISKO_RULES,
  createDeck,
  createGame,
  cardId,
  defaultConfig,
  parseCardId,
} from '../src/index.js';

export const C = parseCardId;
export const cards = (ids: string) => ids.trim().split(/\s+/).filter(Boolean).map(parseCardId);

/**
 * Baut 3 Hände und Skat: die angegebenen Karten werden fest verteilt,
 * der Rest wird in Deck-Reihenfolge aufgefüllt (zuerst die Hände, dann der Skat).
 */
export function deal(fixed: Partial<Record<Seat | 'skat', string>>): { hands: Card[][]; skat: Card[] } {
  const hands: Card[][] = [[], [], []];
  let skat: Card[] = [];
  const used = new Set<string>();
  for (const [key, ids] of Object.entries(fixed)) {
    const cs = cards(ids!);
    cs.forEach((c) => used.add(cardId(c)));
    if (key === 'skat') skat = cs;
    else hands[Number(key)]!.push(...cs);
  }
  const rest = createDeck().filter((c) => !used.has(cardId(c)));
  for (const h of hands) while (h.length < 10) h.push(rest.shift()!);
  while (skat.length < 2) skat.push(rest.shift()!);
  return { hands, skat };
}

export function game(fixed: Partial<Record<Seat | 'skat', string>> = {}, config: Partial<GameConfig> = {}, rules: Partial<RuleSet> = {}): GameState {
  const { hands, skat } = deal(fixed);
  return createGame({ ...defaultConfig(2), ...config, rules: { ...ISKO_RULES, ...config.rules, ...rules } }, hands, skat);
}

export const decl = (kind: Declaration['kind'], extra: Partial<Declaration> = {}): Declaration => ({
  kind,
  hand: false,
  schneider: false,
  schwarz: false,
  ouvert: false,
  ...extra,
});

/**
 * Zustand eines beendeten Spiels für Abrechnungstests: Stiche werden nur mit Gewinner und Augen
 * nachgebildet. `soloEyes` umfasst den Skat bzw. die gedrückten Karten (hier: 0 Augen im Skat).
 */
export function finishedState(opts: {
  soloist?: Seat;
  declaration: Declaration;
  bid?: number;
  soloHand: string;
  skat?: string;
  soloEyes: number;
  soloTricks: number;
  kontra?: number;
  config?: Partial<GameConfig>;
}): GameState {
  const soloist = opts.soloist ?? 0;
  const skat = opts.skat ?? 'karo-7 karo-8';
  const base = game({ [soloist]: opts.soloHand, skat } as Partial<Record<Seat | 'skat', string>>, opts.config);
  const other = ((soloist + 1) % 3) as Seat;
  const tricks: Trick[] = [];
  const defenderTricks = 10 - opts.soloTricks;
  // Augen gleichmäßig verteilen; Restaugen an den letzten Stich.
  const split = (total: number, n: number) => Array.from({ length: n }, (_, i) => (i === n - 1 ? total - Math.floor(total / n) * (n - 1) : Math.floor(total / n)));
  split(opts.soloEyes, opts.soloTricks).forEach((e) => tricks.push({ leader: soloist, plays: [], winner: soloist, eyes: e }));
  if (opts.soloTricks === 0 && opts.soloEyes !== 0) throw new Error('Augen ohne Stiche geht nur über den Skat');
  split(120 - opts.soloEyes, defenderTricks).forEach((e) => tricks.push({ leader: other, plays: [], winner: other, eyes: e }));
  return {
    ...base,
    phase: 'finished',
    soloist,
    bid: opts.bid ?? 18,
    declaration: opts.declaration,
    kind: opts.declaration.kind,
    discarded: cards(skat),
    skat: [],
    tricks,
    turn: null,
    currentTrick: null,
    kontra: Array.from({ length: opts.kontra ?? 0 }, (_, i) => ({ seat: (i % 2 === 0 ? other : soloist) as Seat, level: (['kontra', 're', 'bock', 'hirsch'] as const)[i]! })),
  };
}
