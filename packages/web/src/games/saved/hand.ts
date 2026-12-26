/**
 * Gespeicherte Blätter der Spiele außer Doppelkopf: prüfen, nachspielen, mit damals vergleichen. Jedes Spiel sagt in
 * `KITS`, wie aus dem gespeicherten Blatt wieder sein Tisch wird und was am Ende zu lesen ist. Ohne React und ohne
 * Bilder, denn der Server prüft hiermit, was er speichert.
 */
import {
  type BauernAction,
  type BauernKind,
  type BauernSeat,
  type Card,
  type GameAction as SkatAction,
  type GameConfig,
  type RuleSet as SkatRules,
  type BauernRules,
  cardId,
  createBauernGame,
  createDeck,
  createGame as createSkatGame,
  createSession as createSkatSession,
  defaultBauernConfig,
  formatOf,
  parseCardId,
} from '@doppelkopf/skat-engine';
import { type GameAction as SchafkopfAction, type RuleSet as SchafkopfRules, createGame as createSchafkopfGame, createSession as createSchafkopfSession, defaultConfig as schafkopfConfig } from '@doppelkopf/schafkopf-engine';
import { type Action as StAction, type Card as StCard, type Rules as StRules, cardId as stCardId, cardLabel as stCardLabel, createDeck as createStDeck, createGame as createStGame, suitLabel as stSuitLabel } from '@doppelkopf/stiche-engine';
import { decimal, signed } from '../../format';
import { type CompareRow, type SavedHand, HAND_CHARS_MAX } from '../../saved-hands';
import { type MauAction, type MauCard, type MauDeal, type MauRules, type MauSuit, applyMau, fullDeck, mauId, startMau } from '../maumau/engine';
import { type MauTable, gamePoints, sanitizeMauRules } from '../maumau/mau-table';
import { type RommeAction, type RommeRules, applyRomme, gamePoints as rommePoints, startRomme } from '../romme/engine';
import { type RCard, cardId as rommeId, fullDeck as rommeDeck, label as rommeLabel, parseCard } from '../romme/melds';
import { type RommeTable, sanitizeRommeRules } from '../romme/romme-table';
import { cardLabel as schafkopfCard, contractLabel, resultText as schafkopfResult } from '../schafkopf/labels';
import { type SchafkopfTable, act as schafkopfAct, sanitizeRules as sanitizeSchafkopfRules } from '../schafkopf/table';
import { type Action as SchwimmenAction, type Deal as SchwimmenDeal, type Match, type Rules as SchwimmenRules, applyAction as applySchwimmen, startRound } from '../schwimmen/engine';
import { sanitizeRules as sanitizeSchwimmenRules } from '../schwimmen/table';
import { type SkatDeck, skatCardLabel, suitName } from '../skat/card-names';
import { sanitizeBauernRules } from '../skat/bauern-online';
import { KONTRA_LABEL, bauernResultText, declarationLabel, kindName, resultText as skatResult } from '../skat/labels';
import { sanitizeSkatRules, sanitizeSkatVariant } from '../skat/skat-online';
import { type BauernTable, type SkatTable, bauernAct, skatAct } from '../skat/skat-table';
import { type StTable, sanitizeOptions as sanitizeStOptions, stAct } from '../stiche/st-table';
import { type GameHand, type GameHandSummary, type HandKind, type Move, HAND_KINDS, gameHandId } from './types';

export interface SkatStart { config: GameConfig; hands: Card[][]; skat: Card[] }
export interface BauernStart { rules: BauernRules; dealer: number; hidden: Card[][]; open: Card[][] }
export interface SchafkopfStart { rules: SchafkopfRules; dealer: number; hands: Card[][] }
export interface StStart { rules: StRules; dealer: number; hands: StCard[][]; trumpCard: StCard | null }
export interface MauStart { rules: MauRules; deal: MauDeal }
export interface SchwimmenStart { rules: SchwimmenRules; /** Leben vor diesem Spiel. */ lives: number[]; dealer: number; deal: SchwimmenDeal }
/** Karten als Kennungen (`cardId`). */
export interface RommeStart { rules: RommeRules; deal: { hands: string[][]; stock: string[]; first: string; dealer: number; seed: number } }

export interface HandTrick {
  plays: readonly { seat: number; card: { suit: string; rank: string } }[];
  winner: number;
  /** Fehlt, wo Augen nicht zählen. */
  eyes?: number;
}

/** Was am Ende eines Spiels zu lesen ist, aus Sicht von Platz 0. */
export interface HandView {
  title: string;
  text: string;
  score: string;
  /** Zum Vergleichen: mehr ist besser. */
  value: number;
  rows: [label: string, value: string][];
  /** Nur bei Stichspielen. */
  tricks?: readonly HandTrick[];
}

type Name = (seat: number) => string;

export interface Kit<Table, Action, Start> {
  /** Angaben prüfen und auf das Nötige kürzen. Wirft, wenn etwas nicht passt. `n`: Zahl der Namen. */
  clean: (raw: Start, n: number) => Start;
  /** Tisch vor dem ersten Zug. `levels`: Stärke je Platz, falls Computer ziehen. */
  table: (start: Start, names: string[], levels: string[], seed: number) => Table;
  act: (t: Table, a: Action) => Table;
  over: (t: Table) => boolean;
  /** Der Zug als Partizip: „Kreuz Ass gelegt“. */
  tell: (a: Action, deck: SkatDeck) => string;
  cardLabel: (c: never, deck: SkatDeck) => string;
  view: (t: Table, name: Name, deck: SkatDeck) => HandView;
}

const fail = (text: string): never => {
  throw new Error(text);
};
const whole = (x: unknown, min: number, max: number): number => (Number.isInteger(x) && (x as number) >= min && (x as number) <= max ? (x as number) : fail('Ungültige Zahl'));
/** Genau diese Karten, jede einmal? */
function exactly<C>(cards: readonly C[], deck: readonly C[], id: (c: C) => string) {
  if (cards.map(id).sort().join() !== deck.map(id).sort().join()) fail('Die Karten ergeben kein vollständiges Blatt');
}
const plain = (c: Card): Card => ({ suit: c.suit, rank: c.rank });
const plainHands = (hands: Card[][]): Card[][] => hands.map((h) => h.map(plain));
const list = (parts: readonly string[], or = 'keine') => parts.join(', ') || or;
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const players = (names: readonly string[]) => names.map((name, i) => ({ name, computer: i > 0 }));
/** Punkte aller am Tisch. */
const all = (values: readonly (number | string)[], name: Name) => list(values.map((v, i) => `${name(i)} ${v}`));
const won = (tricks: readonly { winner: number }[], seat = 0) => String(tricks.filter((t) => t.winner === seat).length);
const kontraRow = (g: { kontra: readonly { seat: number; level: 'kontra' | 're' | 'bock' | 'hirsch' }[] }, name: Name): [string, string] => ['Kontra', list(g.kontra.map((k) => `${name(k.seat)}: ${KONTRA_LABEL[k.level]}`), 'keins')];

const skat: Kit<SkatTable, SkatAction, SkatStart> = {
  clean({ config: c, hands, skat: rest }, n) {
    const variant = sanitizeSkatVariant(c.variant);
    const config: GameConfig = {
      rules: sanitizeSkatRules(c.rules) as SkatRules,
      dealer: whole(c.dealer, 0, 4) as GameConfig['dealer'],
      tableSize: whole(c.tableSize, 3, 5),
      bockFactor: whole(c.bockFactor, 1, 1024),
      forceRamsch: c.forceRamsch === true,
      ...(variant === 'normal' ? {} : { variant }),
    };
    if (n !== config.tableSize || config.dealer >= formatOf(config).players) fail('Die Spielerzahl passt nicht');
    return { config, hands: plainHands(hands), skat: rest.map(plain) };
  },
  table({ config, hands, skat: rest }, names, levels, seed) {
    const seats = formatOf(config).players;
    const session = createSkatSession(names, { playerCount: names.length, rounds: 1, rules: config.rules, ...(config.variant ? { variant: config.variant } : {}) }, { firstDealer: names.length > seats ? seats : config.dealer });
    return { session: { ...session, players: players(names) }, next: { config, seatPlayers: hands.map((_, i) => i) }, game: createSkatGame(config, hands, rest), levels: levels.slice(1) as SkatTable['levels'], seed };
  },
  act: skatAct,
  over: (t) => t.game.phase === 'finished',
  tell(a, deck) {
    const cards = (ids: readonly string[]) => list(ids.map((id) => skatCardLabel(parseCardId(id), deck)), 'nichts');
    switch (a.type) {
      case 'bid': return `${a.value} gereizt`;
      case 'hold': return 'das Reizen gehalten';
      case 'pass': return 'gepasst';
      case 'pickup': return 'den Skat aufgenommen';
      case 'schieben': return 'den Skat ungesehen weitergeschoben';
      case 'discard': return `${cards(a.cards)} gedrückt`;
      case 'declare': return `${declarationLabel(a.declaration, deck)} angesagt`;
      case 'kontra': return `${KONTRA_LABEL[a.level]} gesagt`;
      case 'play': return `${cards([a.card])} gelegt`;
    }
  },
  cardLabel: skatCardLabel,
  view({ game: g }, name, deck) {
    const r = g.result!;
    const title = r.type === 'ramsch' ? 'Ramsch' : r.declaration ? declarationLabel(r.declaration, deck) : 'Eingepasst';
    return {
      title,
      text: skatResult(r, name, deck),
      score: signed(r.scores[0]!),
      value: r.scores[0]!,
      rows: [
        ['Spiel', title],
        ['Alleinspieler', r.soloist === null ? '–' : name(r.soloist)],
        ['Gereizt bis', r.bid ? String(r.bid) : '–'],
        kontraRow(g, name),
        ['Ausgang', skatResult(r, name, deck)],
        ['Spielwert', r.type === 'spiel' ? String(r.value) : '–'],
        ['Deine Stiche', won(g.tricks)],
        ['Punkte', all(r.scores.map((x) => signed(x)), name)],
      ],
      tricks: g.tricks,
    };
  },
};

const bauernskat: Kit<BauernTable, BauernAction, BauernStart> = {
  clean({ rules, dealer, hidden, open }, n) {
    exactly([...hidden.flat(), ...open.flat()], createDeck(), cardId);
    if (n !== 2) fail('Bauernskat spielt man zu zweit');
    return { rules: sanitizeBauernRules(rules), dealer: whole(dealer, 0, 1), hidden: plainHands(hidden), open: plainHands(open) };
  },
  table: ({ rules, dealer, hidden, open }, _, levels, seed) => ({
    rules, level: levels[1] as BauernTable['level'], games: 1, totals: [0, 0], history: [], seed,
    game: createBauernGame(defaultBauernConfig(dealer as BauernSeat, rules), { hidden, open }),
  }),
  act: bauernAct,
  over: (t) => t.game.phase === 'finished',
  tell(a, deck) {
    if (a.type === 'declare') return `${kindName(a.kind, deck)} angesagt`;
    if (a.type === 'pass') return 'gepasst';
    return a.type === 'kontra' ? `${KONTRA_LABEL[a.level]} gesagt` : `${skatCardLabel(parseCardId(a.card), deck)} gelegt`;
  },
  cardLabel: skatCardLabel,
  view({ game: g }, name, deck) {
    const r = g.result!;
    const title = r.type === 'eingepasst' ? 'Eingepasst' : kindName(r.kind as BauernKind | 'ramsch', deck);
    // Kontra sagt immer der Gegner des Ansagers.
    const kontra = g.kontra.map((level) => ({ level, seat: level === 'kontra' ? 1 - g.declarer! : g.declarer! }));
    return {
      title,
      text: bauernResultText(r, name, deck),
      score: signed(r.scores[0]),
      value: r.scores[0],
      rows: [
        ['Spiel', title],
        ['Angesagt hat', r.declarer === null ? '–' : name(r.declarer)],
        kontraRow({ kontra }, name),
        ['Ausgang', bauernResultText(r, name, deck)],
        ['Deine Augen', String(r.eyes[0])],
        ['Deine Stiche', won(g.tricks)],
        ['Punkte', all(r.scores.map((x) => signed(x)), name)],
      ],
      tricks: g.tricks,
    };
  },
};

const schafkopf: Kit<SchafkopfTable, SchafkopfAction, SchafkopfStart> = {
  clean({ rules, dealer, hands }, n) {
    exactly(hands.flat(), createDeck(), cardId);
    if (n !== 4) fail('Schafkopf spielt man zu viert');
    return { rules: sanitizeSchafkopfRules(rules), dealer: whole(dealer, 0, 3), hands: plainHands(hands) };
  },
  table({ rules, dealer, hands }, names, levels, seed) {
    return { session: { ...createSchafkopfSession(names, rules, 1, dealer), players: players(names) }, game: createSchafkopfGame(schafkopfConfig(dealer, rules), hands), levels: levels.slice(1) as SchafkopfTable['levels'], seed };
  },
  act: schafkopfAct,
  over: (t) => t.game.phase === 'finished',
  tell(a, deck) {
    if (a.type === 'declare') return `${contractLabel(a.contract, deck)} angesagt`;
    if (a.type === 'pass') return '„weiter“ gesagt';
    return a.type === 'kontra' ? `${KONTRA_LABEL[a.level]} gesagt` : `${schafkopfCard(parseCardId(a.card), deck)} gelegt`;
  },
  cardLabel: schafkopfCard,
  view({ game: g }, name, deck) {
    const r = g.result!;
    const title = r.type === 'ramsch' ? 'Ramsch' : r.contract ? contractLabel(r.contract, deck) : 'Eingepasst';
    return {
      title,
      text: schafkopfResult(r, name, deck),
      score: signed(r.scores[0]!),
      value: r.scores[0]!,
      rows: [
        ['Spiel', title],
        ['Spieler', r.declarer === null ? '–' : [r.declarer, ...(r.partner === null ? [] : [r.partner])].map(name).join(' und ')],
        kontraRow(g, name),
        ['Ausgang', schafkopfResult(r, name, deck)],
        ['Deine Augen', String(r.eyes[0])],
        ['Deine Stiche', won(g.tricks)],
        ['Punkte', all(r.scores.map((x) => signed(x)), name)],
      ],
      tricks: g.tricks,
    };
  },
};

/** Karte des 52er-Blatts; `parseCardId` kennt nur das Skatblatt. */
const stCard = (id: string): StCard => createStDeck().find((c) => stCardId(c) === id) ?? fail('Unbekannte Karte');

const stiche: Kit<StTable, StAction, StStart> = {
  clean({ rules, dealer, hands, trumpCard }, n) {
    if (hands.length !== n) fail('Die Spielerzahl passt nicht');
    const card = (c: StCard) => stCard(stCardId(c));
    return { rules: sanitizeStOptions({ rules }).rules, dealer: whole(dealer, 0, n - 1), hands: hands.map((h) => h.map(card)), trumpCard: trumpCard && card(trumpCard) };
  },
  table({ rules, dealer, hands, trumpCard }, names, levels, seed) {
    const cards = hands[0]!.length;
    return {
      rules, plan: [cards], history: [], totals: names.map(() => 0), standIns: [], seed,
      players: players(names).map((p, i) => ({ ...p, level: levels[i] as StTable['players'][number]['level'] })),
      game: createStGame({ players: names.length, cards, dealer, rules, seed, deal: { hands, trumpCard } }),
    };
  },
  act: stAct,
  over: (t) => !!t.game.scores,
  tell: (a) => (a.type === 'bid' ? `${count(a.tricks, 'Stich', 'Stiche')} angesagt` : `${stCardLabel(stCard(a.card))} gelegt`),
  cardLabel: (c: StCard) => stCardLabel(c),
  view({ game: g }, name) {
    const right = g.bids[0] === g.won[0];
    const text = `${count(g.bids[0]!, 'Stich', 'Stiche')} angesagt, ${g.won[0]} gemacht.`;
    return {
      title: right ? 'Ansage getroffen' : 'Ansage verfehlt',
      text,
      score: count(g.scores![0]!, 'Punkt', 'Punkte').replace('-', '−'),
      value: g.scores![0]!,
      rows: [
        ['Trumpf', g.trumpCard ? stSuitLabel(g.trumpCard.suit) : 'keiner'],
        ['Deine Ansage', String(g.bids[0])],
        ['Deine Stiche', String(g.won[0])],
        ['Ansagen', all(g.bids.map(Number), name)],
        ['Stiche', all(g.won, name)],
        ['Punkte', all(g.scores!.map((x) => String(x).replace('-', '−')), name)],
      ],
      tricks: g.tricks,
    };
  },
};

const mauCard = (id: string, deck: SkatDeck) => skatCardLabel(parseCardId(id.replace(/-b$/, '')), deck);

const maumau: Kit<MauTable, MauAction, MauStart> = {
  clean({ rules, deal }, n) {
    const card = (c: MauCard): MauCard => ({ ...plain(c), ...(c.pack ? { pack: 1 } : {}) });
    const clean: MauStart = { rules: sanitizeMauRules(rules), deal: { hands: deal.hands.map((h) => h.map(card)), stock: deal.stock.map(card), first: card(deal.first), dealer: whole(deal.dealer, 0, n - 1), seed: whole(deal.seed, 0, 2 ** 53) } };
    if (deal.hands.length !== n || n < 2 || n > 6) fail('Die Spielerzahl passt nicht');
    exactly([...clean.deal.hands.flat(), ...clean.deal.stock, clean.deal.first], fullDeck(n), mauId);
    return clean;
  },
  table: ({ rules, deal }, names, levels, seed) => ({
    players: players(names), levels: levels as MauTable['levels'], rules, games: 1, totals: names.map(() => 0), wins: names.map(() => 0), history: [], dealer: deal.dealer, game: startMau(rules, deal), seed, standIns: [],
  }),
  act: (t, a) => ({ ...t, game: applyMau(t.game, a) }),
  over: (t) => t.game.winner !== null,
  tell(a, deck) {
    if (a.type === 'play') return `${mauCard(a.card, deck)} gelegt${a.wish ? ` und ${suitName(a.wish as MauSuit, deck)} gewünscht` : ''}`;
    return a.type === 'draw' ? 'gezogen' : a.type === 'pass' ? 'weitergegeben' : '„Mau“ gesagt';
  },
  cardLabel: skatCardLabel,
  view({ game: g }, name, deck) {
    const points = gamePoints(g);
    const first = g.winner === 0;
    return {
      title: first ? 'Gewonnen' : 'Verloren',
      text: first ? 'Du bist zuerst fertig.' : `${name(g.winner!)} ist zuerst fertig.`,
      score: first ? 'gewonnen' : count(points[0]!, 'Minuspunkt', 'Minuspunkte'),
      value: -points[0]!,
      rows: [
        ['Gewonnen hat', name(g.winner!)],
        ['Übrig bei dir', list(g.hands[0]!.map((c) => skatCardLabel(c, deck)))],
        ['Deine gezogenen Karten', String(g.counts?.drawn[0] ?? 0)],
        ['„Mau“ vergessen', list((g.counts?.forgot ?? []).flatMap((x, i) => (x ? [name(i)] : [])), 'niemand')],
        ['Minuspunkte', all(points, name)],
      ],
    };
  },
};

const schwimmen: Kit<Match, SchwimmenAction, SchwimmenStart> = {
  clean({ rules, lives, dealer, deal }, n) {
    if (lives.length !== n || deal.hands.length !== n || n < 2 || n > 9 || lives.filter((l) => l >= 0).length < 2) fail('Die Spielerzahl passt nicht');
    lives.forEach((l) => whole(l, -1, 5));
    if (deal.second.length !== 3 || deal.hands.some((h, i) => h.length !== (lives[i]! >= 0 ? 3 : 0))) fail('Jeder bekommt drei Karten');
    exactly([...deal.hands.flat(), ...deal.second, ...deal.stock], createDeck(), cardId);
    return { rules: sanitizeSchwimmenRules(rules), lives: [...lives], dealer: whole(dealer, 0, n - 1), deal: { hands: plainHands(deal.hands), second: deal.second.map(plain), stock: deal.stock.map(plain), seed: whole(deal.seed, 0, 2 ** 53) } };
  },
  table: ({ rules, lives, dealer, deal }, names, levels) =>
    startRound({ players: players(names).map((p, i) => ({ ...p, level: levels[i] as Match['players'][number]['level'], lives: lives[i]! })), rules, no: 1, seed: deal.seed, outOrder: [], winner: null }, dealer, deal),
  act: applySchwimmen,
  over: (m) => m.round.phase === 'finished',
  tell(a, deck) {
    const card = (id: string) => skatCardLabel(parseCardId(id), deck);
    const knock = (a.type === 'swap' || a.type === 'all') && a.knock ? ' und geklopft' : '';
    switch (a.type) {
      case 'keep': return 'das eigene Blatt behalten';
      case 'other': return 'das andere Blatt genommen';
      case 'swap': return `${card(a.hand)} gegen ${card(a.middle)} getauscht${knock}`;
      case 'all': return `alle drei Karten getauscht${knock}`;
      case 'pass': return 'geschoben';
      case 'knock': return 'geklopft';
    }
  },
  cardLabel: skatCardLabel,
  view({ round: r }, name, deck) {
    const { kind, by, points, losers } = r.result!;
    const lost = losers.includes(0);
    const mine = `${decimal(points[0]!)} Punkte`;
    return {
      title: lost ? 'Leben verloren' : 'Leben behalten',
      text: `${mine} auf der Hand.`,
      score: `${mine}${lost ? ', ein Leben weg' : ''}`,
      // Das Leben zählt mehr als jede Punktzahl.
      value: points[0]! + (lost ? 0 : 100),
      rows: [
        ['Dein Blatt', list(r.hands[0]!.map((c) => skatCardLabel(c, deck)))],
        ['Beendet durch', kind === 'klopfen' ? `Klopfen von ${by === 0 ? 'dir' : name(by)}` : `${kind === '31' ? '31' : 'Feuer'} bei ${by === 0 ? 'dir' : name(by)}`],
        ['Ein Leben verloren', list(losers.map(name), 'niemand')],
        ['Punkte', list(points.flatMap((p, i) => (r.hands[i]!.length ? [`${name(i)} ${decimal(p)}`] : [])))],
      ],
    };
  },
};

const romme: Kit<RommeTable, RommeAction, RommeStart> = {
  clean({ rules: raw, deal }, n) {
    const rules = sanitizeRommeRules(raw);
    if (deal.hands.length !== n || n < 2 || n > 6) fail('Die Spielerzahl passt nicht');
    exactly([...deal.hands.flat(), ...deal.stock, deal.first], rommeDeck(rules.jokers).map(rommeId), String);
    return { rules, deal: { hands: deal.hands.map((h) => [...h]), stock: [...deal.stock], first: deal.first, dealer: whole(deal.dealer, 0, n - 1), seed: whole(deal.seed, 0, 2 ** 53) } };
  },
  table({ rules, deal }, names, levels, seed) {
    const game = startRomme(rules, { ...deal, hands: deal.hands.map((h) => h.map(parseCard)), stock: deal.stock.map(parseCard), first: parseCard(deal.first) });
    const zero = names.map(() => 0);
    return { players: players(names), levels: levels as RommeTable['levels'], rules, games: 1, totals: zero, wins: zero, history: [], dealer: deal.dealer, game, seed, standIns: [] };
  },
  act: (t, a) => ({ ...t, game: applyRomme(t.game, a) }),
  over: (t) => t.game.winner !== null,
  tell(a) {
    const card = (id: string) => rommeLabel(parseCard(id));
    switch (a.type) {
      case 'draw': return a.from === 'stock' ? 'vom Stapel gezogen' : 'von der Ablage genommen';
      case 'meld': return `${a.melds.map((m) => m.map(card).join(', ')).join(' und ')} ausgelegt`;
      case 'add': return `${card(a.card)} angelegt`;
      case 'swap': return `${card(a.card)} gegen einen Joker getauscht`;
      case 'discard': return `${card(a.card)} abgeworfen`;
    }
  },
  cardLabel: (c: RCard) => rommeLabel(c),
  view({ game: g }, name) {
    const points = rommePoints(g);
    const first = g.winner === 0;
    const hand = g.hand ? ' Alles in einem Zug ausgelegt.' : '';
    return {
      title: first ? 'Gewonnen' : 'Verloren',
      text: `${first ? 'Du bist zuerst fertig.' : `${name(g.winner!)} ist zuerst fertig.`}${hand}`,
      score: first ? 'gewonnen' : count(points[0]!, 'Minuspunkt', 'Minuspunkte'),
      value: -points[0]!,
      rows: [
        ['Gewonnen hat', `${name(g.winner!)}${g.hand ? ' (alles in einem Zug)' : ''}`],
        ['Übrig bei dir', list(g.hands[0]!.map(rommeLabel))],
        ['Ausgelegt haben', list(g.out.flatMap((x, i) => (x ? [name(i)] : [])), 'niemand')],
        ['Minuspunkte', all(points, name)],
      ],
    };
  },
};

/** Außerhalb der einzelnen Spiele sind Tisch, Zug und Anfang nur durchgereichte Werte. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyKit = Kit<any, any, any>;
export const KITS: Record<HandKind, AnyKit> = { skat, bauernskat, schafkopf, stiche, maumau, schwimmen, romme };

export type SavedGameHand = SavedHand<GameHand>;

/** Fester Computer für Texte und Prüfungen, bei denen niemand zieht. */
const NO_LEVELS = (h: GameHand) => h.names.map(() => 'mittel');

export const nameIn = (h: GameHand): Name => (seat) => (seat === 0 ? 'Du' : (h.names[seat] ?? `Platz ${seat + 1}`));

/** Der Tisch nach diesen Zügen (ohne Angabe: wie damals gespielt). Wirft, wenn das Spiel danach nicht zu Ende ist. */
function played(h: GameHand, actions: readonly Move[] = h.actions): unknown {
  const kit = KITS[h.kind];
  const t = actions.reduce((s, a) => kit.act(s, a), kit.table(h.start, h.names, NO_LEVELS(h), 0));
  if (!kit.over(t) || !actions.some((a) => a.seat === 0)) fail('Das Spiel ist nicht zu Ende gespielt');
  return t;
}
/** Was am Ende dieses Spiels zu lesen ist. Wirft, wenn es sich nicht nachspielen lässt. */
export const viewOf = (h: GameHand, actions?: readonly Move[]): HandView => KITS[h.kind].view(played(h, actions), nameIn(h), h.deck);

/** Prüft ein gespeichertes Blatt, indem es alles nachspielt. Wirft, wenn etwas nicht passt. */
export function summarizeHand(s: SavedGameHand): GameHandSummary {
  const h = s.game;
  const { title, text, score } = viewOf(h);
  return { id: s.id, t: s.t, game: h.kind, title, text, score, others: h.names.slice(1), tries: s.tries.map((x) => viewOf(h, x.actions).score) };
}

/** Von außen gekommenes Blatt auf das Nötige kürzen. Wirft, wenn es keins ist. */
export function cleanHand(raw: unknown): GameHand {
  const h = raw as GameHand;
  if (h?.v !== 1 || !HAND_KINDS.includes(h.kind) || !Array.isArray(h.names) || !Array.isArray(h.levels) || !Array.isArray(h.actions) || !h.start) fail('Kein Spiel');
  if (JSON.stringify(h).length > HAND_CHARS_MAX) fail('Das Spiel ist zu groß');
  return {
    v: 1,
    kind: h.kind,
    deck: h.deck === 'deutsch' ? 'deutsch' : 'franzoesisch',
    names: h.names.map((n) => String(n).slice(0, 30)),
    levels: h.names.map((_, i) => (typeof h.levels[i] === 'string' ? h.levels[i]!.slice(0, 20) : null)),
    start: KITS[h.kind].clean(h.start, h.names.length),
    actions: h.actions,
  };
}

/** Lässt sich dieses Blatt speichern? Wirft sonst. */
export async function checkHand(h: GameHand): Promise<GameHand> {
  const clean = cleanHand(h);
  summarizeHand({ id: await gameHandId(clean), t: 0, game: clean, tries: [] });
  return clean;
}

// ---------- Noch einmal spielen ----------

/** Kontra und „Mau“ sind frei: Ob man es sagt, ändert nicht, was die anderen legen. */
const said = (a: Move) => a.type === 'kontra' || a.type === 'mau';
const moves = (actions: readonly Move[]) => actions.filter((a) => a.seat !== 0 || !said(a));
/** Gleicher Zug, egal in welcher Reihenfolge die Angaben (oder gedrückte Karten) stehen. */
const moveKey = (a: unknown): string =>
  Array.isArray(a) ? `[${a.map(moveKey).sort().join()}]` : a && typeof a === 'object' ? `{${Object.entries(a).filter(([, v]) => v !== undefined).sort(([x], [y]) => (x < y ? -1 : 1)).map(([k, v]) => `${k}:${moveKey(v)}`).join()}}` : JSON.stringify(a);

/**
 * Solange man dasselbe spielt wie damals, spielen auch die anderen wie damals: ihr nächster Zug, wenn jetzt einer von
 * ihnen dran war. Danach (null) entscheiden die Computer selbst.
 */
export function scriptedMove(h: GameHand, table: unknown, actions: readonly Move[]): Move | null {
  const done = moves(actions);
  const was = moves(h.actions);
  const next = was[done.length];
  if (!next || next.seat === 0 || !done.every((a, i) => moveKey(a) === moveKey(was[i]))) return null;
  try {
    KITS[h.kind].act(table, next);
    return next;
  } catch {
    return null;
  }
}

// ---------- Vergleich ----------

export interface HandComparison {
  score: { before: string; after: string };
  /** Größer null: diesmal besser. */
  gain: number;
  rows: CompareRow[];
  /** Wo es anders weiterging, als ganzer Satz; null, wenn alles gleich lief. */
  turn: string | null;
  /** Stich für Stich; leer bei Spielen ohne Stiche. */
  tricks: { before: HandTrick | null; after: HandTrick | null; same: boolean }[];
}

export function compareHands(h: GameHand, actions: readonly Move[]): HandComparison {
  const a = viewOf(h);
  const b = viewOf(h, actions);
  const [x, y] = [a.tricks ?? [], b.tricks ?? []];
  return {
    score: { before: a.score, after: b.score },
    gain: b.value - a.value,
    rows: a.rows.map(([label, before], i) => ({ label, before, after: b.rows[i]![1] })),
    turn: turnOf(h, actions, x[0]?.plays.length ?? 0),
    tricks: Array.from({ length: Math.max(x.length, y.length) }, (_, i) => {
      const before = x[i] ?? null;
      const after = y[i] ?? null;
      return { before, after, same: !!before && !!after && moveKey(before.plays.map((p, k) => [k, p.seat, p.card])) === moveKey(after.plays.map((p, k) => [k, p.seat, p.card])) };
    }),
  };
}

/** Die erste Stelle, an der es anders weiterging. `size`: Karten je Stich (0: Spiel ohne Stiche). */
function turnOf(h: GameHand, actions: readonly Move[], size: number): string | null {
  const only = (l: readonly Move[]) => l.filter((a) => !said(a));
  const was = only(h.actions);
  const now = only(actions);
  const i = was.findIndex((a, k) => !now[k] || moveKey(a) !== moveKey(now[k]));
  const p = was[i];
  const q = now[i];
  if (!p || !q) return null;
  const { tell } = KITS[h.kind];
  const have = (seat: number) => (seat === 0 ? 'hast du' : `hat ${nameIn(h)(seat)}`);
  const plays = was.slice(0, i).filter((a) => a.type === 'play').length;
  const where = !size ? `Im ${i + 1}. Zug` : p.type === 'play' && q.type === 'play' ? `Im ${Math.floor(plays / size) + 1}. Stich` : 'Diesmal';
  const [saidNow, saidThen] = [tell(q, h.deck), tell(p, h.deck)];
  if (p.seat !== q.seat) return `${where} ${have(q.seat)} ${saidNow}, damals ${have(p.seat)} ${saidThen}.`;
  // „… Karo 8 gelegt, damals Karo König.“
  const verb = ` ${saidNow.split(' ').at(-1)}`;
  return `${where} ${have(q.seat)} ${saidNow}, damals ${saidThen.endsWith(verb) ? saidThen.slice(0, -verb.length) : saidThen}.`;
}
