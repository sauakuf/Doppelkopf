import { type Card, cardId, parseCardId } from './cards.js';
import { applyAction, createGame, currentWinningPlayIndex, legalPlays, trumpScheme } from './game.js';
import { type GameReport, replayReport } from './report.js';
import { isKaroAss, isKreuzDame, isPikDame, isTrump } from './rules.js';
import { knownParty, takesTrick } from './simple-bot.js';
import { type Party, type SchweinLevel, type Seat, type Trick, SEATS, levelIndex } from './types.js';

/** Was ein Sitz in einem Spiel geleistet hat. */
export interface SeatFacts {
  party: Party;
  /** Gewonnen; null, wenn niemand gewonnen hat. */
  won: boolean | null;
  /** Augen der eigenen Partei. */
  eyes: number;
  /** Gefangene Füchse, wie abgerechnet (auch am Schwanz), gezählt für den, der den Stich gemacht hat. */
  foxes: number;
  /** Stiche mit mindestens 40 Augen, wie abgerechnet. */
  doppelkopf: number;
  /** Letzter Stich mit dem Kreuz Buben gewonnen, wie abgerechnet. */
  karlchen: boolean;
  /** Den Kreuz Buben der Gegner im letzten Stich gefangen, wie abgerechnet. */
  karlchenCaught: boolean;
  /** Letzter Stich mit dem eigenen Fuchs gewonnen (Karo Ass als Trumpf, kein Schwein). */
  foxLast: boolean;
  /** Stiche, in denen die eigene Herz 10 die eines Gegners gestochen hat. */
  dullesCaught: number;
  /** Stiche aus vier Assen, außer im Asse-Solo: Dort sind sie Trumpf und fallen oft zusammen. */
  fourAces: number;
  /** Gewonnene Stiche ohne Augen, also vier Neunen, außer im Neunen-Solo. */
  emptyTricks: number;
  /** Als Re in einem normalen Spiel ohne eigene Ansage die Kreuz Dame erst im letzten Stich gelegt. */
  undercover: boolean;
  /** „Bonn spezial“: Den Partner, der als solcher schon bekannt war, mit der zweiten Pik Dame ziehen lassen, statt sie zu überstechen. */
  letGo: boolean;
  /** „Bonn spezial“: Die zweite Pik Dame des bekannten Partners überstochen, obwohl auch eine andere Karte ging. */
  heldBack: boolean;
  /** „Bonn spezial“: Selbst die zweite Pik Dame gelegt und den Stich nicht bekommen. */
  dodged: boolean;
  /** „Bonn spezial“: Durch die zweite Pik Dame allein gespielt, obwohl der Partner schon etwas angesagt hatte. */
  brokeAway: boolean;
  /** Stiche, in denen die eigene Karte die schon gelegte Dulle des Partners gestochen hat (Herz 10 oder Schwein). */
  partnerDulles: number;
  /** Eigene Schweine, die im Spiel gegolten haben. */
  schweine: SchweinLevel[];
  /** Höchste eigene Ansage: 0 = Re/Kontra … 4 = schwarz, -1 = keine. */
  announced: number;
  /** Höchste gegnerische Ansage, auf die der Spieler selbst mit Re oder Kontra geantwortet hat (Stufen wie `announced`). */
  replied: number;
  /** Selbst falsch bedient (Hausregel), egal ob es jemand gemerkt hat. */
  revoked: boolean;
}

export interface RoundFacts {
  /** Schweinestufen, die im Spiel gegolten haben, egal bei wem. */
  schweine: SchweinLevel[];
  /** Je Sitz 0–3. */
  seats: SeatFacts[];
}

/** „Bonn spezial“: was rund um die zweite Pik Dame geschah, je Sitz. */
interface BonnFacts {
  letGo: Seat[];
  heldBack: Seat[];
  dodged: Seat | null;
  brokeAway: Seat | null;
  /** Parteien, bevor die zweite Pik Dame fiel. */
  before: readonly (Party | null)[] | null;
}

function bonnFacts({ config, initialHands, actions }: GameReport, tricks: readonly Trick[]): BonnFacts {
  const out: BonnFacts = { letGo: [], heldBack: [], dodged: null, brokeAway: null, before: null };
  if (!config.rules.bonnSpezial) return out;
  const queens = tricks.flatMap((t, i) => t.plays.filter((p) => isPikDame(p.card)).map((p) => ({ seat: p.seat, card: cardId(p.card), trick: i })));
  const second = queens[1];
  if (!second) return out;
  const { winner } = tricks[second.trick]!;
  let state = createGame(config, initialHands.map((h) => h.map(parseCardId)));
  let partners: Seat[] | null = null;
  for (const a of actions) {
    if (state.tricks.length > second.trick) break;
    if (a.type === 'play' && state.tricks.length === second.trick) {
      const { seat } = a;
      if (a.card === second.card) {
        const mine = state.parties[seat];
        out.before = state.parties;
        // Wer schon allein ist, kann es durch die Pik Dame nicht erst werden.
        if (mine !== null && state.parties.every((p, s) => s === seat || (p !== null && p !== mine))) return out;
        if (winner !== seat) out.dodged = seat;
        else if (mine !== null && state.announcements.some((x) => x.seat !== seat && state.parties[x.seat] === mine)) out.brokeAway = seat;
        partners = SEATS.filter((s) => s !== seat && state.parties[s] !== null && knownParty(state, s, seat) === state.parties[s]);
      } else if (partners?.includes(seat) && state.currentTrick!.plays[currentWinningPlayIndex(state) ?? 0]?.seat === second.seat) {
        const takes = (c: Card) => takesTrick(state, seat, c);
        const legal = legalPlays(state);
        if (takes(parseCardId(a.card))) {
          if (!legal.every(takes)) out.heldBack.push(seat);
        } else if (winner === second.seat && legal.some(takes)) out.letGo.push(seat);
      }
    }
    state = applyAction(state, a);
  }
  return out;
}

/**
 * Besonderheiten eines Spiels aus seinem Bericht, je Sitz. Null, wenn nicht gespielt wurde, das Spiel abgebrochen
 * wurde oder der Bericht aus einer Version mit anderen Regeln stammt und sich nicht mehr nachspielen lässt.
 */
export function roundFacts(report: GameReport): RoundFacts | null {
  const { result } = report;
  if (result.scoring === 'kein-spiel' || result.aborted) return null;
  let state;
  try {
    state = replayReport(report);
  } catch {
    return null;
  }
  const made = (seat: Seat, ...keys: string[]) => result.items.filter((it) => keys.includes(it.key) && it.trickNumber && state.tricks[it.trickNumber - 1]?.winner === seat).length;
  const calls = report.actions.flatMap((a) => (a.type === 'announce' ? [a] : []));
  const foesBefore = (seat: Seat) => {
    const own = calls.findIndex((a) => a.seat === seat && a.level === 're-kontra');
    return calls.slice(0, Math.max(0, own)).reduce((m, a) => (result.parties[a.seat] !== result.parties[seat] ? Math.max(m, levelIndex(a.level)) : m), -1);
  };
  const won = (seat: Seat, test: (t: Trick) => boolean) => state.tricks.filter((t) => t.winner === seat && test(t)).length;
  const isDulle = (c: Card) => c.suit === 'herz' && c.rank === '10' && isTrump(c, trumpScheme(state));
  const dulleCaught = ({ plays, winner }: Trick) => {
    const [first, second] = plays.filter((p) => isDulle(p.card));
    return second?.seat === winner && result.parties[first!.seat] !== result.parties[winner];
  };
  const bonn = bonnFacts(report, state.tricks);
  /** Bis zur zweiten Pik Dame gelten noch die alten Parteien. */
  const partiesIn = (t: Trick) => (result.bonn && bonn.before && state.tricks.indexOf(t) < result.bonn.trick ? bonn.before : result.parties);
  const partnerDulle = (t: Trick) => {
    const parties = partiesIn(t);
    const own = t.plays.findIndex((p) => p.seat === t.winner);
    return parties[t.winner] !== null && t.plays.slice(0, own).some((p) => isDulle(p.card) && parties[p.seat] === parties[t.winner]);
  };
  const last = state.tricks.at(-1);
  const fox = last?.plays.find((p) => p.seat === last.winner && isKaroAss(p.card) && isTrump(p.card, trumpScheme(state)) && !state.schweine.some((s) => s.suit === p.card.suit && s.rank === p.card.rank));
  return {
    schweine: state.schweine.map((s) => s.level),
    seats: SEATS.map((seat) => {
      const party = result.parties[seat];
      return {
        party,
        won: result.winner === null ? null : result.winner === party,
        eyes: result.eyes[party],
        foxes: made(seat, 'fuchs', 'fuchs-am-schwanz'),
        doppelkopf: made(seat, 'doppelkopf'),
        karlchen: made(seat, 'karlchen') > 0,
        karlchenCaught: made(seat, 'karlchen-gefangen') > 0,
        foxLast: fox?.seat === seat,
        dullesCaught: won(seat, dulleCaught),
        fourAces: trumpScheme(state) === 'asse' ? 0 : won(seat, (t) => t.plays.every((p) => p.card.rank === 'A')),
        emptyTricks: trumpScheme(state) === 'neunen' ? 0 : won(seat, (t) => t.eyes === 0),
        // „Bonn spezial“ macht auch andere zu Re.
        undercover: state.contract?.type === 'normal' && !result.bonn && !calls.some((a) => a.seat === seat) && !!last?.plays.some((p) => p.seat === seat && isKreuzDame(p.card)),
        letGo: bonn.letGo.includes(seat),
        heldBack: bonn.heldBack.includes(seat),
        dodged: bonn.dodged === seat,
        brokeAway: bonn.brokeAway === seat,
        partnerDulles: won(seat, partnerDulle),
        schweine: state.schweine.filter((s) => s.holder === seat).map((s) => s.level),
        announced: report.actions.reduce((m, a) => (a.type === 'announce' && a.seat === seat ? Math.max(m, levelIndex(a.level)) : m), -1),
        replied: foesBefore(seat),
        revoked: !!state.revokes?.some((r) => r.seat === seat),
      };
    }),
  };
}
