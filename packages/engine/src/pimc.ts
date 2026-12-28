import { createRng, pick, shuffle } from '@doppelkopf/core';
import { type Card, cardId, createDeck, distinctFaces, eyes, sameCard, sameFace } from './cards.js';
import { aloneParties, applyAction, bonnOpen, createGame, secondPikDameWins, legalReservations, tricksPerGame, trumpScheme } from './game.js';
import { type Memo, solveEndgame } from './endgame.js';
import { openSearch } from './open-search.js';
import { type PlaySuit, type SoloKind, type TrumpScheme, cardPower, isKaroAss, isKreuzBube, isKreuzDame, isPikDame, isTrump, legalCards, playSuit, trickWinnerIndex, trumpIndex, trumpOrder } from './rules.js';
import { goalEyes, partyLevel, scoresAsSolo } from './scoring.js';
import { knownParty } from './simple-bot.js';
import { soloForced, soloValue } from './solo-value.js';
import { type GameState, type Party, type Play, SCHWEIN_LEVELS, SEATS, type Schwein, type Seat, allPlays, allTricks, nextSeat } from './types.js';

/**
 * Stichspiel mit verdeckten Karten durch Stichproben („Perfect Information Monte Carlo“):
 * Die unbekannten Karten werden mehrfach zufällig, aber passend zum Tischwissen verteilt
 * (wer eine Farbe nicht bedient hat, bekommt keine; offen bekannte Parteien und Kreuz Damen
 * werden berücksichtigt). Für jede Verteilung wird jede eigene Karte schnell zu Ende gespielt.
 * Gewählt wird die Karte mit dem besten Durchschnitt. Fremde Karten werden nie angeschaut.
 */
export interface PimcOptions {
  /** Wert eines Sonderpunkts (Fuchs, Karlchen, Doppelkopf) in Augen; 0 = Sonderpunkte nicht bewerten. */
  special: number;
  /**
   * Wie stark Hinweise auf Partner zählen (0 = gar nicht): Wer freiwillig 10 oder mehr Augen in einen
   * fremden Stich wirft, spielt wahrscheinlich mit dem, der ihn gerade hatte. Verteilungen, die dem
   * widersprechen, werden nur mit Wahrscheinlichkeit 1 − signals behalten.
   */
  signals?: number;
  /** So viele letzte Stiche je Stichprobe genau durchrechnen (Minimax mit offenen Karten). */
  exactTricks?: number;
  /**
   * Aufhören, sobald die genauen Endspiele zusammen so viele Stellungen gemerkt haben (frühestens nach `MIN_WORLDS`
   * Verteilungen). Begrenzt die Rechenzeit in Soli mit wenig Trumpf und bleibt bei gleichem Zufall wiederholbar.
   */
  maxWork?: number;
  /**
   * Profi: Rückschluss aus dem Spielverlauf (Policy-Inferenz). Jede Stichprobe wird gewichtet: Für jede bisher
   * gespielte fremde Karte, die die schnelle Spielregel in dieser Verteilung nicht gelegt hätte, mal `inference`
   * (1 = kein Einfluss).
   */
  inference?: number;
  /**
   * Profi: Liegen die zwei besten Karten näher als `refineDelta` Augen beieinander, werden beide mit `refine`
   * weiteren Stichproben nachgerechnet (0 = aus).
   */
  refine?: number;
  refineDelta?: number;
  /** Beim Ausspielen auch bewerten, was die Karte bringt, wenn danach der beste Plan der anderen folgt (bis zu vierfache Rechenzeit). */
  plan?: boolean;
  /** Im genauen Endspiel kennt der Partner die Karten nicht und legt irgendeine erlaubte (`Endgame.random`, für `breakTies`). */
  blindPartner?: boolean;
  /** Neben dem Augen-Wert auch Spielpunkte und reine Augen mitrechnen (`pimcPoints`). */
  points?: boolean;
}

/** So viele letzte Stiche rechnen die Probespiele beim Kartenlegen genau. */
export const EXACT_TRICKS = 3;

/** So viele Verteilungen rechnet `maxWork` mindestens. */
const MIN_WORLDS = 4;

const DEFAULT_PIMC: PimcOptions = { special: 10 };

/** Durchschnittlicher Wert je Kandidat (Augen plus Gewinn- und Sonderpunkt-Zuschläge), wie pimcChoose rechnet. */
export function pimcScores(state: GameState, seat: Seat, candidates: Card[], samples: number, rng: () => number, opts: PimcOptions = DEFAULT_PIMC): number[] | null {
  const { totals, used } = evaluatePlanned(state, seat, candidates, samples, rng, opts);
  return used ? totals.map((t) => t / used) : null;
}

/**
 * Durchschnittliche Spielpunkte je Kandidat (Gewinn, Absagen, Sonderpunkte ab jetzt, Solo dreifach) und Augen der eigenen Partei am Ende. Gespielt wird
 * dabei wie in `pimcScores` nach dem Augen-Wert, alle Kandidaten mit denselben Verteilungen.
 */
export function pimcPoints(state: GameState, seat: Seat, candidates: Card[], samples: number, rng: () => number, opts: PimcOptions = DEFAULT_PIMC): { points: number[]; eyes: number[]; scores: number[] } | null {
  const { totals, points, eyes: sums, used } = evaluatePlanned(state, seat, candidates, samples, rng, { ...opts, points: true });
  return used ? { points: points.map((p) => p / used), eyes: sums.map((e) => e / used), scores: totals.map((t) => t / used) } : null;
}

/** So oft verlängert `evaluatePlanned` die Pläne höchstens. */
const PLAN_ROUNDS = 3;

/**
 * Wie `evaluate`, beim Ausspielen mit `opts.plan` aber mit eigener Fortsetzung: Zu jeder Karte wird auch
 * bewertet, dass danach der beste Plan der anderen Karten folgt (erst eine Karte, dann bis zu drei). Die
 * schnelle Regel findet solche Züge nicht (etwa den König aus langer Farbe, um die Asse herauszuholen). Ohne
 * das sah „jetzt König“ besser aus als „erst das blanke Ass, dann König“ (till, Bubensolo).
 */
function evaluatePlanned(state: GameState, seat: Seat, candidates: Card[], samples: number, rng: () => number, opts: PimcOptions): { totals: number[]; points: number[]; eyes: number[]; used: number } {
  const leading = !state.currentTrick?.plays.length;
  if (!opts.plan || !leading || candidates.length < 2 || state.hands[seat]!.length <= EXACT_TRICKS + 1) return evaluate(state, seat, candidates, samples, rng, opts);
  // Alle Durchgänge mit denselben Verteilungen: Sonst entscheidet das Rauschen zwischen ihnen mit.
  const seed = Math.floor(rng() * 2 ** 31);
  const { totals, points, eyes: sums, used } = evaluate(state, seat, candidates, samples, createRng(seed), opts);
  if (used === 0) return { totals, points, eyes: sums, used };
  const plans: Card[][] = candidates.map((c) => [c]);
  const seen = new Set<string>();
  for (let round = 0; round < PLAN_ROUNDS; round++) {
    const order = candidates.map((_, i) => i).sort((a, b) => totals[b]! - totals[a]!);
    // Nur Pläne rechnen, die es noch nicht gab.
    const tried = candidates
      .map((c, i) => ({ i, plan: [c, ...plans[i === order[0] ? order[1]! : order[0]!]!.filter((x) => !sameCard(x, c))] }))
      .filter(({ plan }) => {
        const key = plan.map(cardId).join(' ');
        return !seen.has(key) && !!seen.add(key);
      });
    if (!tried.length) break;
    const next = evaluate(state, seat, tried.map((t) => t.plan[0]!), samples, createRng(seed), opts, tried.map((t) => t.plan.slice(1)));
    let better = false;
    tried.forEach(({ i, plan }, k) => {
      if (next.totals[k]! <= totals[i]! + 1e-6 * used) return;
      totals[i] = next.totals[k]!;
      points[i] = next.points[k]!;
      sums[i] = next.eyes[k]!;
      plans[i] = plan;
      better = true;
    });
    if (!better) break;
  }
  return { totals, points, eyes: sums, used };
}

/** Eine mögliche Welt: die unbekannten Karten passend zum Tischwissen verteilt. */
interface World {
  /** Spielstand mit den Schweinen, die in dieser Verteilung im Spiel sind. */
  state: GameState;
  deal: Card[][];
  parties: Party[];
  /** Wie gut die Verteilung zum bisherigen Spiel passt (`PimcOptions.inference`). */
  weight: number;
}

/** Zieht bis zu `samples` passende Verteilungen und gibt nach `maxTries` Versuchen auf. */
function* worlds(state: GameState, seat: Seat, ctx: Ctx, samples: number, rng: () => number, maxTries = samples * 3, accept?: (deal: readonly (readonly Card[])[]) => boolean): Generator<World> {
  for (let i = 0, n = 0; i < maxTries && n < samples; i++) {
    const deal = sampleHands(state, seat, ctx, rng);
    if (!deal || (accept && !accept(deal))) continue;
    const parties = partiesFor(state, deal);
    if (!fitsSignals(ctx, parties, rng)) continue;
    n++;
    const world = withSampledSchweine(state, seat, deal);
    yield { state: world, deal, parties, weight: inferenceWeight(world, ctx, deal, parties, seat) };
  }
}

/** `next`: je Kandidat die Karten für die nächsten eigenen Anspiele (danach entscheidet die schnelle Regel). */
function evaluate(state: GameState, seat: Seat, candidates: Card[], samples: number, rng: () => number, opts: PimcOptions, next?: Card[][]): { totals: number[]; points: number[]; eyes: number[]; used: number } {
  const ctx = context(state, seat, opts);
  const totals = candidates.map(() => 0);
  const points = candidates.map(() => 0);
  const sums = candidates.map(() => 0);
  let used = 0;
  // Längere genaue Endspiele: Die Kandidaten einer Verteilung teilen sich die gemerkten Stellungen.
  const deep = (opts.exactTricks ?? 0) > EXACT_TRICKS;
  let count = 0;
  let work = 0;
  for (const w of worlds(state, seat, ctx, samples, rng)) {
    used += w.weight;
    const memo: Memo | undefined = deep ? new Map() : undefined;
    candidates.forEach((c, ci) => {
      const v = playout(w.state, ctx, w.deal, w.parties, seat, c, next?.[ci], Infinity, memo);
      if (opts.points) {
        const whole = Math.floor(v);
        totals[ci]! += w.weight * whole;
        const rest = (v - whole) * POINTS_SCALE;
        points[ci]! += w.weight * (Math.floor(rest) - POINTS_SCALE / 2);
        sums[ci]! += w.weight * (rest - Math.floor(rest)) * EYES_SCALE;
      } else totals[ci]! += w.weight * v;
    });
    count++;
    work += memo?.size ?? 0;
    if (work > (opts.maxWork ?? Infinity) && count >= MIN_WORLDS) break;
  }
  return { totals, points, eyes: sums, used };
}

/**
 * Beste Karte nach `totals`. Bei Gleichstand die billigere (weniger Augen, dann schwächer): Eine Dulle wirft
 * man nicht in einen verlorenen Stich, wenn ein Bube dieselbe Wirkung hat.
 */
function bestCard(state: GameState, candidates: Card[], totals: number[], eps: number): Card {
  const sc = trumpScheme(state);
  const weight = (c: Card) => eyes(c) * 100 + (isTrump(c, sc) ? 50 - trumpIndex(c, sc) : 0);
  let best = 0;
  for (let i = 1; i < candidates.length; i++) {
    const d = totals[i]! - totals[best]!;
    if (d > eps || (Math.abs(d) <= eps && weight(candidates[i]!) < weight(candidates[best]!))) best = i;
  }
  return candidates[best]!;
}

export function pimcChoose(state: GameState, seat: Seat, candidates: Card[], samples: number, rng: () => number, opts: PimcOptions = DEFAULT_PIMC): Card {
  const { totals, used } = evaluatePlanned(state, seat, candidates, samples, rng, opts);
  if (used === 0) return candidates[0]!;
  if (opts.refine && candidates.length > 2) {
    const order = candidates.map((_, i) => i).sort((a, b) => totals[b]! - totals[a]!);
    const [i, j] = [order[0]!, order[1]!];
    if ((totals[i]! - totals[j]!) / used < (opts.refineDelta ?? 3)) {
      const more = evaluatePlanned(state, seat, [candidates[i]!, candidates[j]!], opts.refine, rng, opts);
      if (more.used > 0) {
        const a = (totals[i]! + more.totals[0]!) / (used + more.used);
        const b = (totals[j]! + more.totals[1]!) / (used + more.used);
        if (b > a + 1e-6) return candidates[j]!;
        if (a > b + 1e-6) return candidates[i]!;
      }
    }
  }
  const eps = 1e-6 * used;
  return breakTies(state, seat, candidates, totals, eps, samples, rng, opts) ?? bestCard(state, candidates, totals, eps);
}

/**
 * Gleichstand im genauen Endspiel: Dort kennt auch der Partner alle Karten und rettet jeden Stich, den er retten kann.
 * Am echten Tisch weiß er das nicht. Von den gleich guten Karten gewinnt deshalb die, die am wenigsten auf ihn
 * angewiesen ist (till: im vorletzten Stich die Herz 10 legen, wenn der Partner für den letzten das Schwein hat).
 */
function breakTies(state: GameState, seat: Seat, candidates: Card[], totals: number[], eps: number, samples: number, rng: () => number, opts: PimcOptions): Card | null {
  const left = Math.max(...state.hands.map((h) => h.length));
  if (left < 2 || left > EXACT_TRICKS || left > (opts.exactTricks ?? 0) || bonnOpen(state)) return null;
  const top = Math.max(...totals);
  const tied = candidates.filter((_, i) => top - totals[i]! <= eps);
  if (tied.length < 2) return null;
  const blind = evaluate(state, seat, tied, samples, rng, { ...opts, blindPartner: true });
  return blind.used ? bestCard(state, tied, blind.totals, 1e-6 * blind.used) : null;
}

interface TreeNode {
  /** Besuche und Summe der Werte. */
  n: number;
  sum: number;
  /** Wie oft der Zug zur Wahl stand. */
  avail: number;
  kids: Map<string, TreeNode>;
}

const newNode = (): TreeNode => ({ n: 0, sum: 0, avail: 0, kids: new Map() });

/** Gewicht der Erkundung in der Baumsuche (UCB). */
const EXPLORE = 0.7;

/**
 * Gott: beste Karte mit den echten Händen aller Spieler. Kurz vor Schluss wird das Spiel genau durchgerechnet.
 * Davor eine flache Baumsuche: Die nächsten `depth` Karten werden je Kandidat in `iters` Durchläufen gewählt
 * (UCB, jede Partei für sich), danach bewertet ein Probespiel mit exaktem Endspiel.
 */
export function openHandsChoose(state: GameState, seat: Seat, candidates: Card[], iters: number, depth: number, opts: PimcOptions & { exactTricks: number; fastIters: number }, slips?: Slips & { rng: () => number }): Card {
  const ctx: Ctx = { ...context(state, seat, opts), slips, countFrom: state.tricks.length };
  const deal = state.hands.map((h) => h.slice());
  const parties = partiesFor(state, deal);
  const world = withSampledSchweine(state, seat, deal);
  if (Math.max(...deal.map((h) => h.length)) <= (bonnOpen(state) ? Math.min(opts.exactTricks, EXACT_TRICKS) : opts.exactTricks)) {
    // Alle Kandidaten teilen sich die gemerkten Stellungen: Nach dem ersten Stich sind es oft dieselben.
    const memo: Memo = new Map();
    return bestCard(state, candidates, candidates.map((c) => playout(world, ctx, deal, parties, seat, c, undefined, Infinity, memo)), 1e-6);
  }
  // Die schnelle Suche kann alles außer „Bonn spezial“; dafür gibt es die folgende.
  if (slips && !state.config.rules.bonnSpezial) {
    const won = [0, 0, 0, 0];
    for (const t of state.tricks) won[t.winner]! += t.eyes;
    const c = state.contract;
    const means = openSearch(
      {
        scheme: ctx.scheme, promoted: world.schweine, hands: deal, re: parties.map((p) => p === 're'), plays: state.currentTrick?.plays ?? [], seat,
        pending: c?.type === 'hochzeit' && c.clarifiedAtTrick === null ? { hochzeiter: c.hochzeiter, finding: c.finding ?? 'erster' } : undefined,
        trickNo: state.tricks.length + 1, totalTricks: ctx.totalTricks, secondDulle: ctx.secondDulle, dulleExceptLast: ctx.dulleExceptLast, sp: ctx.sp, won,
        value: (e, specials, re) => worth(state, re ? 're' : 'kontra', e, specials * opts.special, parties),
        chance: slips.chance, strong: slips.strong, blind: SEATS.map((s) => (state.config.seesCards?.[s] === false ? (slips.blindPartner ?? 0) : 0)), iters: opts.fastIters, depth: Infinity, rng: slips.rng,
      },
      candidates,
    );
    return candidates[means.indexOf(Math.max(...means))]!;
  }
  // „Bonn spezial“ kann die Parteien unterwegs ändern. Solange sie das kann, beginnt die Baumsuche schon mit
  // wenigen Karten; ein langes genaues Endspiel in jedem Durchlauf bräuchte dann bis zu 19 Sekunden je Zug.
  const maxExact = bonnOpen(state) ? 2 : Infinity;
  // Auch bei der Hochzeit stehen die Parteien womöglich erst nach dem laufenden Stich fest.
  const partiesIn = (g: GameState) => (g.bonn || (g.contract?.type === 'hochzeit' && g.contract.clarifiedAtTrick !== null) ? (g.parties as Party[]) : parties);
  const value = (g: GameState) => {
    if (g.phase === 'playing') return playout(g, ctx, g.hands, partiesIn(g), seat, null, undefined, maxExact) / 100;
    const { parties: end, eyes: sums } = g.result!;
    const party = end[seat];
    const specials = pastSpecials(g, ctx, [...end], party);
    return worth(state, party, sums[party], specials * opts.special, end) / 100;
  };
  const starts = candidates.map((card) => applyAction(world, { type: 'play', seat, card: cardId(card) }));
  const roots = candidates.map(newNode);
  const search = (k: number, runs: number): void => {
    const start = starts[k]!;
    const root = roots[k]!;
    for (let i = 0; i < runs; i++) {
      let g = start;
      let node = root;
      const path = [root];
      for (let ply = 1; ply < depth && g.phase === 'playing'; ply++) {
        const turn = g.turn!;
        const legal = distinctFaces(legalCards(g.hands[turn]!, g.currentTrick!.plays.map((p) => p.card), ctx.scheme));
        const now = partiesIn(g);
        const sign = now[turn] === now[seat] ? 1 : -1;
        const key = (c: Card) => c.suit + c.rank;
        // Erst jeden Zug einmal, dann den mit dem besten Mittelwert samt Erkundungszuschlag.
        let choice = legal.find((c) => !node.kids.has(key(c)));
        const fresh = choice !== undefined;
        if (choice) node.kids.set(key(choice), newNode());
        else {
          let bestV = -Infinity;
          for (const c of legal) {
            const kid = node.kids.get(key(c))!;
            const v = (sign * kid.sum) / kid.n + EXPLORE * Math.sqrt(Math.log(Math.max(1, kid.avail)) / kid.n);
            if (v > bestV) {
              bestV = v;
              choice = c;
            }
          }
        }
        for (const c of legal) {
          const kid = node.kids.get(key(c));
          if (kid) kid.avail++;
        }
        g = applyAction(g, { type: 'play', seat: turn, card: cardId(choice!) });
        node = node.kids.get(key(choice!))!;
        path.push(node);
        if (fresh) break;
      }
      const v = value(g);
      for (const n of path) {
        n.n++;
        n.sum += v;
      }
    }
  };
  // Erst alle Karten mit wenigen Durchläufen, dann in jeder Runde nur noch die bessere Hälfte mit doppelt so vielen:
  // So bekommen die Karten, um die es geht, die meiste Rechenzeit. Zusammen sind es `iters` je Karte.
  const mean = (k: number) => roots[k]!.sum / roots[k]!.n;
  const rounds = Math.max(1, Math.ceil(Math.log2(candidates.length)));
  let left = candidates.map((_, k) => k);
  for (let round = 0; round < rounds; round++) {
    const runs = Math.ceil((iters * candidates.length) / rounds / left.length);
    for (const k of left) search(k, runs);
    left.sort((a, b) => mean(b) - mean(a));
    left = left.slice(0, Math.max(1, Math.ceil(left.length / 2)));
  }
  return candidates[left[0]!]!;
}

/**
 * Wie gut passt eine Stichprobe zum bisherigen Spiel? Die Karten werden von vorn nachgespielt: Jede fremde
 * Karte, die die schnelle Spielregel mit den Händen dieser Stichprobe nicht gelegt hätte, macht die
 * Verteilung unwahrscheinlicher (Faktor `inference`). So zählen Verteilungen mehr, in denen das, was am
 * Tisch geschah, auch vernünftig war (nach „Policy Based Inference“, Rebstock u. a. 2019).
 */
function inferenceWeight(state: GameState, ctx: Ctx, deal: Card[][], parties: Party[], seat: Seat): number {
  const eps = ctx.opts.inference ?? 1;
  if (eps >= 1) return 1;
  const all = allTricks(state);
  const hands = deal.map((h) => h.slice());
  for (const ps of all) for (const p of ps) hands[p.seat]!.push(p.card);
  const str = (c: Card) => cardPower(c, ctx.scheme, state.schweine);
  let w = 1;
  // „Bonn spezial“: Bis zum Stich der zweiten Pik Dame spielten alle noch in ihren alten Parteien.
  const before = state.bonn ? originalParties(state, deal) : parties;
  all.forEach((ps, ti) => {
    const then = state.bonn && ti < state.bonn.trick ? before : parties;
    const opts = trickOptions(ctx, ti + 1, state.schweine);
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i]!;
      const hand = hands[p.seat]!;
      const before = ps.slice(0, i);
      if (p.seat !== seat) {
        const legal = legalCards(hand, before.map((x) => x.card), ctx.scheme);
        const faces = distinctFaces(legal);
        if (faces.length > 1) {
          const choice = policy(faces, before, p.seat, then, ctx, opts, str, hands, hand.length);
          if (!sameFace(choice, p.card)) w *= eps;
        }
      }
      const idx = hand.findIndex((c) => sameCard(c, p.card));
      if (idx >= 0) hand.splice(idx, 1);
    }
  });
  return w;
}

/** Probespiele mit offenen Karten, in denen nicht jeder perfekt spielt. */
export interface Slips {
  /** So oft legt jemand irgendeine erlaubte Karte: Am Tisch kennt kaum einer alle Karten. */
  chance: number;
  /** So oft sonst `counterCard` statt der Faustregel. */
  strong: number;
  /** So oft spielt ein Partner, der die Karten nicht kennt (`GameConfig.seesCards`), nach Tischwissen (`OpenSearch.blind`). */
  blindPartner?: number;
}

interface Ctx {
  scheme: TrumpScheme;
  deal: DealCache;
  unseen: Card[];
  voids: Set<string>[];
  /**
   * Im Solo: stärkster Trumpf (Index in der Trumpfreihe), den ein Gegner noch haben kann. Wer einen
   * Trumpfstich des Solisten nur unterbedient hat, hatte nichts Höheres (Tischwissen wie am echten Tisch).
   */
  trumpCap: (number | null)[];
  /** Wer offen als Re (bzw. Kontra) bekannt ist – aus Sicht des Spielers, im Normalspiel also: wer eine Kreuz Dame hatte. */
  known: (Party | null)[];
  /** Kreuz Damen, die schon gespielt sind (je Sitz). */
  kdPlayed: number[];
  secondDulle: boolean;
  dulleExceptLast: boolean;
  totalTricks: number;
  opts: PimcOptions;
  /** Hinweise anderer „a spielt wahrscheinlich mit b“ (nur Normalspiel, nur solange die Parteien offen sind). */
  signals: { a: Seat; b: Seat }[];
  /** Was `seat` durch die Armut über die Karten der anderen weiß (nur im Spiel mit Armut). */
  armut: ArmutKnowledge | null;
  /** Welche Sonderpunkte in diesem Spiel zählen. */
  sp: Specials;
  /** Dasselbe, wenn einer mit „Bonn spezial“ zum Alleinspieler wird und das Spiel als Solo zählt. */
  spSolo: Specials;
  /** Probespiele eines Solos mit starker Gegenwehr (`counterCard`): Zufallszahlen dafür. Sonst gilt nur die Faustregel. */
  counter?: () => number;
  /** Probespiele mit Fehlern (`openPlayoutSamples`): So oft legt jemand irgendeine erlaubte Karte. */
  slips?: Slips & { rng: () => number };
  /** Auch die Sonderpunkte aus schon fertigen Stichen ab diesem zählen (Baumsuche: Stiche, die in ihr zu Ende gingen). */
  countFrom?: number;
}

interface ArmutKnowledge {
  poor: Seat;
  partner: Seat;
  /** So viele Trümpfe hat der Arme noch: Er hat alle abgegeben und höchstens die zurückgegebenen bekommen. */
  poorTrumps: number;
  /** So viele Trümpfe hat der Mitnehmer mindestens noch, wenn er mit üblicher Stärke mitgenommen hat. */
  partnerTrumps: number;
  /** Karten, deren Besitzer der Spieler sicher kennt, weil er sie selbst ab- oder zurückgegeben hat. */
  placed: { seat: Seat; card: Card }[];
}

/** Mit so vielen eigenen Trümpfen nimmt man eine Armut üblicherweise mit (die Computer ebenso). */
const ARMUT_PARTNER_TRUMPS = 7;
/** Versuche, eine Verteilung mit starkem Mitnehmer zu ziehen, bevor auch ein schwächerer gilt. */
const ARMUT_TRIES = 12;
/** Ab diesem Wert (`soloValue`) gibt eine Hand ein Solo her, und so viele Versuche, eine solche zu ziehen. */
const SOLO_MIN_VALUE = 8;
const SOLO_TRIES = 12;

/**
 * Tischwissen bei der Armut. Unbeteiligte wissen nur, ob mit Trumpf zurückgegeben wurde (falls angezeigt; bei
 * Armut mit 4 ist es Pflicht), und rechnen dann mit einem. Arme und Mitnehmer kennen die Karten, die sie
 * selbst weitergegeben haben.
 */
function armutKnowledge(state: GameState, seat: Seat, scheme: TrumpScheme): ArmutKnowledge | null {
  const c = state.contract;
  if (state.phase !== 'playing' || c?.type !== 'armut' || c.partner === null) return null;
  const { poor, partner, cardCount } = c;
  const { armutShowTrumpBack, armutFill } = state.config.rules;
  const played = allPlays(state);
  const trumpsPlayed = (s: Seat) => played.filter((p) => p.seat === s && isTrump(p.card, scheme)).length;
  const back = cardCount === 4 || (armutShowTrumpBack && (c.returnedTrumps ?? 0) > 0) ? 1 : 0;
  // Beim Auffüllen auf 3 bleibt offen, wie viele Trümpfe dabei waren.
  const given = cardCount === 3 && armutFill ? back : cardCount;
  const placed: ArmutKnowledge['placed'] = [];
  let poorTrumps = Math.max(0, back - trumpsPlayed(poor));
  if (seat === partner) {
    // Zurückgegeben: alles, was der Arme beim Geben nicht hatte, und jeder Trumpf (die hatte er alle abgegeben).
    const returned = state.hands[poor]!.filter((x) => isTrump(x, scheme) || !state.initialHands[poor]!.some((y) => sameCard(x, y)));
    placed.push(...returned.map((card) => ({ seat: poor, card })));
    poorTrumps = returned.filter((x) => isTrump(x, scheme)).length;
  } else if (seat === poor) {
    const gone = [...state.hands[poor]!, ...played.map((p) => p.card)];
    placed.push(...state.initialHands[poor]!.filter((x) => !gone.some((y) => sameCard(x, y))).map((card) => ({ seat: partner, card })));
  }
  return { poor, partner, poorTrumps, partnerTrumps: ARMUT_PARTNER_TRUMPS + given - back - trumpsPlayed(partner), placed };
}

interface Specials {
  doppelkopf: boolean;
  fuchs: boolean;
  karlchen: boolean;
  karlchenGefangen: boolean;
  fuchsAmSchwanz: boolean;
}

const soloCtx = (ctx: Ctx): Ctx => ({ ...ctx, sp: ctx.spSolo });

/** Regeln für den Stich `trickNo` (ab 1). */
const trickOptions = (ctx: Ctx, trickNo: number, promoted: GameState['schweine']) => ({ secondDulleBeatsFirst: ctx.secondDulle && !(ctx.dulleExceptLast && trickNo === ctx.totalTricks), promoted });

/** Welche Farben jeder Spieler nicht mehr hat: Er hat sie nicht bedient (und auch später keine davon gelegt). */
export function knownVoids(tricks: readonly (readonly Play[])[], scheme: TrumpScheme): Set<string>[] {
  const voids = SEATS.map(() => new Set<string>());
  for (const plays of tricks) {
    for (const p of plays) {
      const led = playSuit(plays[0]!.card, scheme);
      const own = playSuit(p.card, scheme);
      if (own !== led) voids[p.seat]!.add(led);
      // Wer eine Farbe später doch legt, hat falsch bedient: Er kann noch mehr davon haben.
      voids[p.seat]!.delete(own);
    }
  }
  return voids;
}

/** Karten, die der Spieler weder auf der Hand hat noch gespielt gesehen hat. */
export function unseenCards(state: GameState, seat: Seat): Card[] {
  const seen = [...state.hands[seat]!, ...allPlays(state).map((p) => p.card)];
  return createDeck(state.config.rules.withNines).filter((c) => !seen.some((s) => sameCard(s, c)));
}

function context(state: GameState, seat: Seat, opts: PimcOptions): Ctx {
  const scheme = trumpScheme(state);
  const scopes = state.config.rules.specials;
  const specials = (solo: boolean): Specials => {
    const on = (k: keyof typeof scopes) => opts.special > 0 && (scopes[k] === 'alle' || (scopes[k] === 'ohne-soli' && !solo));
    return { doppelkopf: on('doppelkopf'), fuchs: on('fuchsGefangen'), karlchen: on('karlchen'), karlchenGefangen: on('karlchenGefangen'), fuchsAmSchwanz: on('fuchsAmSchwanz') };
  };
  const played = allPlays(state);
  const tricks = allTricks(state);
  const kdPlayed = SEATS.map((s) => played.filter((p) => p.seat === s && isKreuzDame(p.card)).length);
  const trumpCap: (number | null)[] = SEATS.map(() => null);
  const c = state.contract;
  if (c?.type === 'solo' && state.schweine.length === 0) {
    for (const plays of tricks) {
      for (let i = 1; i < plays.length; i++) {
        const p = plays[i]!;
        if (p.seat === c.soloist) continue;
        const before = plays.slice(0, i);
        const win = before[trickWinnerIndex(before.map((x) => x.card), scheme)];
        if (!win || win.seat !== c.soloist || !isTrump(win.card, scheme) || !isTrump(p.card, scheme)) continue;
        const wi = trumpIndex(win.card, scheme);
        if (trumpIndex(p.card, scheme) <= wi) continue;
        trumpCap[p.seat] = Math.max(trumpCap[p.seat] ?? -1, wi);
      }
    }
  }
  // Eigene Karten verraten einem selbst nichts über den Partner, nur die der anderen (till, Fuchs im 6. Stich).
  const signals = opts.signals && !state.bonn && (!c || c.type === 'normal') ? partnerSignals(state).filter((g) => g.a !== seat) : [];
  return {
    deal: { plain: new Map(), armut: new Map(), splits: new Map() },
    signals,
    trumpCap,
    armut: armutKnowledge(state, seat, scheme),
    scheme,
    unseen: unseenCards(state, seat),
    voids: knownVoids(tricks, scheme),
    known: state.bonn ? knownBeforeBonn(state, kdPlayed) : SEATS.map((s) => knownParty(state, seat, s)),
    kdPlayed,
    secondDulle: state.config.rules.secondDulleBeatsFirst,
    dulleExceptLast: state.config.rules.dulleExceptLastTrick,
    totalTricks: tricksPerGame(state),
    opts,
    sp: specials(scoresAsSolo(state)),
    spSolo: specials(true),
  };
}

/** „Bonn spezial“: Wer vor dem Wechsel offen Re oder Kontra war (Kreuz Dame gelegt oder angesagt). Verrät noch, wo die Kreuz Damen sind. */
function knownBeforeBonn(state: GameState, kdPlayed: readonly number[]): (Party | null)[] {
  return SEATS.map((s) => {
    if (kdPlayed[s]! > 0) return 're';
    const a = state.announcements.find((x) => x.seat === s && x.trickNumber <= state.bonn!.trick);
    return a ? (a.saidAs ?? a.party) : null;
  });
}

/** Verteilt die unbekannten Karten passend zum Tischwissen; null, wenn es nicht aufgeht. */
function sampleHands(state: GameState, seat: Seat, ctx: Ctx, rng: () => number): Card[][] | null {
  const a = ctx.armut;
  if (!a) return dealAgainstSolo(state, seat, ctx, rng) ?? dealUnseen(state, seat, ctx, null, rng);
  let weak: Card[][] | null = null;
  for (let i = 0; i < ARMUT_TRIES; i++) {
    const hands = dealUnseen(state, seat, ctx, a, rng);
    if (!hands) continue;
    if (seat === a.partner || hands[a.partner]!.filter((c) => isTrump(c, ctx.scheme)).length >= a.partnerTrumps) return hands;
    weak = hands;
  }
  // Geht es so nie auf (etwa weil mehr Trümpfe zurückkamen als angenommen), zählt die Armut nicht.
  return weak ?? dealUnseen(state, seat, ctx, null, rng);
}

/**
 * Gegen ein Solo: Wer eins ansagt, hat meist ein Blatt dafür. Aus mehreren Verteilungen gilt die erste, in der
 * die Hand des Solisten (samt gespielter Karten) das Solo hergibt, sonst die mit der besten Solohand.
 */
function dealAgainstSolo(state: GameState, seat: Seat, ctx: Ctx, rng: () => number): Card[][] | null {
  const c = state.contract;
  if (c?.type !== 'solo' || c.soloist === seat || soloForced(state)) return null;
  const played = allPlays(state).filter((p) => p.seat === c.soloist).map((p) => p.card);
  let best: { hands: Card[][]; v: number } | null = null;
  for (let i = 0; i < SOLO_TRIES; i++) {
    const hands = dealUnseen(state, seat, ctx, null, rng);
    if (!hands) continue;
    const v = soloValue([...hands[c.soloist]!, ...played], c.kind);
    if (v >= SOLO_MIN_VALUE) return hands;
    if (!best || v > best.v) best = { hands, v };
  }
  return best?.hands ?? null;
}

function dealUnseen(state: GameState, seat: Seat, ctx: Ctx, armut: ArmutKnowledge | null, rng: () => number): Card[][] | null {
  const need = state.hands.map((h, s) => (s === seat ? 0 : h.length));
  const hands: Card[][] = SEATS.map((s) => (s === seat ? state.hands[seat]!.slice() : []));
  const normal = !state.contract || state.contract.type === 'normal';
  const bride = state.contract?.type === 'hochzeit' ? null : (SEATS.find((s) => state.reservations[s]?.type === 'hochzeit') ?? null);
  const allowed = (s: Seat, c: Card) => {
    if (ctx.voids[s]!.has(playSuit(c, ctx.scheme))) return false;
    const cap = ctx.trumpCap[s];
    if (cap != null && isTrump(c, ctx.scheme) && trumpIndex(c, ctx.scheme) < cap) return false;
    if (normal && isKreuzDame(c) && ctx.known[s] === 'kontra') return false;
    if (isKreuzDame(c) && bride !== null && s !== bride) return false;
    return true;
  };
  const pool = shuffle(ctx.unseen, rng);
  // Eine Hochzeit, die ein höherer Vorbehalt (Armut, Solo) verdrängt hat, verrät trotzdem: Dieser
  // Spieler hat beide Kreuz Damen.
  if (bride !== null && bride !== seat) {
    for (let i = pool.findIndex(isKreuzDame); i >= 0; i = pool.findIndex(isKreuzDame)) {
      hands[bride]!.push(pool.splice(i, 1)[0]!);
      need[bride]!--;
    }
  }
  // Ein bekanntes fremdes Schwein: Sein Halter hatte beide Exemplare, die ungespielten hat er noch.
  // Sonst landet die zweite Karte in manchen Stichproben bei einem anderen und sticht dort als Schwein.
  for (const p of state.schweine) {
    if (p.holder === seat) continue;
    const isPig = (c: Card) => sameFace(c, p);
    for (let i = pool.findIndex(isPig); i >= 0; i = pool.findIndex(isPig)) {
      if (need[p.holder]! <= 0) return null;
      hands[p.holder]!.push(pool.splice(i, 1)[0]!);
      need[p.holder]!--;
    }
  }
  // Wer offen Re ist, aber noch keine Kreuz Dame gespielt hat, bekommt zuerst eine.
  if (normal) {
    for (const s of SEATS) {
      if (s === seat || ctx.known[s] !== 're' || ctx.kdPlayed[s]! > 0) continue;
      const i = pool.findIndex(isKreuzDame);
      if (i < 0) return null;
      hands[s]!.push(pool.splice(i, 1)[0]!);
      need[s]!--;
    }
  }
  if (armut) {
    const { poor } = armut;
    for (const { seat: s, card } of armut.placed) {
      const i = pool.findIndex((c) => sameCard(c, card));
      if (i < 0) continue;
      hands[s]!.push(pool.splice(i, 1)[0]!);
      need[s]!--;
    }
    if (poor !== seat) {
      for (let n = armut.poorTrumps - hands[poor]!.filter((c) => isTrump(c, ctx.scheme)).length; n > 0; n--) {
        const i = pool.findIndex((c) => isTrump(c, ctx.scheme) && allowed(poor, c));
        if (i < 0) return null;
        hands[poor]!.push(pool.splice(i, 1)[0]!);
        need[poor]!--;
      }
    }
  }
  const others = SEATS.filter((s) => s !== seat);
  // Wer welche Karte haben darf, ist in allen Stichproben gleich.
  const masks = armut ? ctx.deal.armut : ctx.deal.plain;
  const maskOf = (c: Card) => {
    let m = masks.get(c);
    if (m === undefined) {
      m = 0;
      others.forEach((s, i) => {
        if (allowed(s, c) && !(armut && s === armut.poor && isTrump(c, ctx.scheme))) m! |= 1 << i;
      });
      masks.set(c, m);
    }
    return m;
  };
  return dealEvenly(pool, need, hands, others, maskOf, ctx.deal, rng) ? hands : null;
}

/** n über k. */
function choose(n: number, k: number): number {
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}

/**
 * Verteilt den gemischten Stapel auf die drei anderen Hände, so dass jede erlaubte Verteilung gleich
 * wahrscheinlich ist. Einfach reihum die erste passende Karte zu nehmen, verzerrt: Wer keinen Trumpf mehr hat,
 * lässt die Trümpfe vorn liegen, und der Nächste bekäme fast alle davon statt seines Anteils.
 *
 * Karten, die dieselben Spieler haben dürfen, bilden eine Gruppe. Gezogen wird zuerst, wie viele Karten jeder
 * Gruppe an wen gehen (gewichtet mit der Zahl der Verteilungen), dann die Karten selbst.
 */
function dealEvenly(pool: readonly Card[], need: readonly number[], hands: Card[][], others: readonly Seat[], maskOf: (c: Card) => number, cache: DealCache, rng: () => number): boolean {
  const [a, b, c] = others as [Seat, Seat, Seat];
  // Index = Bitmaske der erlaubten Spieler (1 = a, 2 = b, 4 = c).
  const groups: Card[][] = Array.from({ length: 8 }, () => []);
  for (const card of pool) groups[maskOf(card)]!.push(card);
  if (groups[0]!.length || others.some((s) => need[s]! < 0)) return false;
  const sizes = groups.map((g) => g.length);
  const key = `${sizes.join()}/${need.join()}`;
  let options = cache.splits.get(key);
  if (!options) cache.splits.set(key, (options = splitsOf(sizes, need[a]!, need[b]!, need[c]!)));
  if (!options.length) return false;
  const r = rng() * options[options.length - 1]!.sum;
  const { x, y, z, u, v } = options.find((o) => r < o.sum) ?? options[options.length - 1]!;
  hands[a]!.push(...groups[1]!, ...groups[3]!.slice(0, x), ...groups[5]!.slice(0, y), ...groups[7]!.slice(0, u));
  hands[b]!.push(...groups[2]!, ...groups[3]!.slice(x), ...groups[6]!.slice(0, z), ...groups[7]!.slice(u, u + v));
  hands[c]!.push(...groups[4]!, ...groups[5]!.slice(y), ...groups[6]!.slice(z), ...groups[7]!.slice(u + v));
  return true;
}

/** Eine Aufteilung der Gruppen, siehe `splitsOf`; `sum`: Gewicht bis hierher aufaddiert. */
interface Split {
  x: number;
  y: number;
  z: number;
  u: number;
  v: number;
  sum: number;
}

/** Was beim Verteilen für alle Stichproben einer Stellung gleich bleibt. */
interface DealCache {
  /** Bitmaske der Spieler, die eine Karte haben dürfen, mit und ohne das Wissen aus der Armut. */
  plain: Map<Card, number>;
  armut: Map<Card, number>;
  splits: Map<string, Split[]>;
}

/** Alle Aufteilungen der Gruppen (`sizes` nach Bitmaske), bei denen jeder so viele Karten bekommt, wie ihm fehlen. */
function splitsOf(sizes: readonly number[], needA: number, needB: number, needC: number): Split[] {
  const [, onlyA, onlyB, ab, onlyC, ac, bc, abc] = sizes as [number, number, number, number, number, number, number, number];
  const options: Split[] = [];
  let sum = 0;
  // x, y: Karten für a aus „a oder b“ und „a oder c“; z: für b aus „b oder c“; u, v: für a und b aus „alle“.
  for (let x = 0; x <= ab; x++) {
    for (let y = 0; y <= ac; y++) {
      const u = needA - onlyA - x - y;
      if (u < 0 || u > abc) continue;
      for (let z = 0; z <= bc; z++) {
        const v = needB - onlyB - (ab - x) - z;
        if (v < 0 || u + v > abc) continue;
        if (onlyC + (ac - y) + (bc - z) + (abc - u - v) !== needC) continue;
        sum += choose(ab, x) * choose(ac, y) * choose(bc, z) * choose(abc, u) * choose(abc - u, v);
        options.push({ x, y, z, u, v, sum });
      }
    }
  }
  return options;
}

/**
 * Schmieren als Zeichen: Wer 10 oder mehr Augen einer Fehlfarbe in einen Stich legt, den ein anderer
 * gerade hat, will ihn wahrscheinlich seinem Partner geben. Freiwillig ist das sicher beim Abwerfen
 * (Farbe nicht bedient); beim Bedienen erst, wenn er die Farbe später kleiner bedient hat (er hatte
 * die Wahl). Liefert Paare „a spielt wahrscheinlich mit b“; nur Tischwissen.
 */
export function partnerSignals(state: GameState): { a: Seat; b: Seat }[] {
  const scheme = trumpScheme(state);
  const signals: { a: Seat; b: Seat }[] = [];
  const all = allTricks(state);
  const later = (who: Seat, from: number, suit: string, below: Card) =>
    all.slice(from + 1).some((ps) => ps.some((p) => p.seat === who && !isTrump(p.card, scheme) && p.card.suit === suit && eyes(p.card) < eyes(below)));
  all.forEach((plays, ti) => {
    for (let i = 1; i < plays.length; i++) {
      const p = plays[i]!;
      if (isTrump(p.card, scheme) || eyes(p.card) < 10) continue;
      const before = plays.slice(0, i);
      const w = before[trickWinnerIndex(before.map((x) => x.card), scheme)]!.seat;
      if (w === p.seat) continue;
      const led = plays[0]!.card;
      const discard = playSuit(p.card, scheme) !== playSuit(led, scheme);
      if (discard || later(p.seat, ti, p.card.suit, p.card)) signals.push({ a: p.seat, b: w });
    }
  });
  return signals;
}

/** Passt die Stichprobe zu den Hinweisen? Widersprüche werden nur selten behalten. */
function fitsSignals(ctx: Ctx, parties: Party[], rng: () => number): boolean {
  const w = ctx.opts.signals ?? 0;
  for (const g of ctx.signals) if (parties[g.a] !== parties[g.b] && rng() < w) return false;
  return true;
}

/**
 * Schweine in der Stichprobe: Ein fremdes Schwein ist erst bekannt, wenn sein Halter die erste Karte legt.
 * Liegen in einer Stichprobe beide Exemplare noch ungespielt bei einem Mitspieler, hat er in dieser Welt das
 * Schwein, und es sticht auch dort. Ohne das hielt die Vorausschau ein verdecktes Schwein für einen Fuchs, den
 * eine Pik Dame fangen kann (till: Tipp „Pik Dame statt Pik abwerfen“, gestochen hat das Schwein).
 * Wartende höhere Stufen (erst durch Abstechen gültig) bleiben wie bisher normale Karten.
 * Hatte `seat` selbst beim Geben eine der Karten (und gab sie bei der Armut weiter), ist es kein Schwein:
 * Zusammengesetzte Schweine gibt es nicht.
 */
function withSampledSchweine(state: GameState, seat: Seat, deal: Card[][]): GameState {
  const rules = state.config.rules;
  const c = state.contract;
  if (rules.maxSchwein === null || (c?.type === 'solo' && c.kind !== 'normal')) return state;
  const played = allPlays(state);
  const levels = SCHWEIN_LEVELS.slice(0, SCHWEIN_LEVELS.indexOf(rules.maxSchwein) + 1);
  const known = [...state.schweine, ...(state.pendingSchweine ?? [])];
  const present: Schwein[] = [];
  const hidden: Schwein[] = [];
  for (const level of levels) {
    const rank = rules.schweinRanks[level];
    if (present.some((x) => x.rank === rank)) continue;
    const k = known.find((x) => x.level === level);
    if (k) {
      present.push(k);
      continue;
    }
    const face = { suit: 'karo' as const, rank };
    const isFace = (x: Card) => sameFace(x, face);
    const holder =
      (rank === '9' && !rules.withNines) || played.some((p) => isFace(p.card)) || state.initialHands[seat]?.some(isFace)
        ? undefined
        : SEATS.find((s) => s !== seat && deal[s]!.filter(isFace).length === 2);
    if (holder === undefined) {
      if (rules.schweineStacked) break;
      continue;
    }
    const p: Schwein = { ...face, level, holder };
    present.push(p);
    hidden.push(p);
  }
  // Wie beim Spielbeginn: Eine Stufe, unter der eine andere im Spiel ist, wartet aufs Abstechen.
  const below = (p: Schwein) => present.some((q) => SCHWEIN_LEVELS.indexOf(q.level) === SCHWEIN_LEVELS.indexOf(p.level) - 1);
  const add = hidden.filter((p) => !below(p));
  if (!add.length) return state;
  const schweine = [...state.schweine, ...add].sort((a, b) => SCHWEIN_LEVELS.indexOf(b.level) - SCHWEIN_LEVELS.indexOf(a.level));
  return { ...state, schweine };
}

/** Parteien in der Stichprobe: im Normalspiel sind die Kreuz-Damen-Halter Re. */
function partiesFor(state: GameState, hands: Card[][]): Party[] {
  if (state.bonn || (state.contract && state.contract.type !== 'normal')) return state.parties.map((p) => p ?? 'kontra');
  return kreuzDamenParties(state, hands);
}

/** Parteien, wie sie vor „Bonn spezial“ waren. */
function originalParties(state: GameState, hands: Card[][]): Party[] {
  const c = state.contract;
  const re = c?.type === 'solo' || c?.type === 'stille-hochzeit' ? [c.soloist] : c?.type === 'armut' ? [c.poor, c.partner] : c?.type === 'hochzeit' ? [c.hochzeiter, c.partner] : null;
  return re ? SEATS.map((s) => (re.includes(s) ? 're' : 'kontra')) : kreuzDamenParties(state, hands);
}

function kreuzDamenParties(state: GameState, hands: Card[][]): Party[] {
  const played = allPlays(state);
  return SEATS.map((s) => (hands[s]!.some(isKreuzDame) || played.some((p) => p.seat === s && isKreuzDame(p.card)) ? 're' : 'kontra'));
}

/**
 * Mit „Bonn spezial“ wechseln die Parteien und damit der Einsatz: Wer allein spielt, gewinnt und verliert dreifach.
 * Gemessen wird ab diesem Wert, der Mitte zwischen knapp verloren und knapp gewonnen.
 */
const ALONE_BASE = 140;
/** So viele Augen über dem Ziel gelten als klarer Sieg. */
const CLEAR_WIN = 30;

/** Augen am Ende, dazu Zuschläge für den Sieg und einen klaren Sieg und die Sonderpunkte (schon in Augen); `parties`: am Spielende. */
function worth(state: GameState, party: Party, eyes: number, specials: number, parties: readonly Party[]): number {
  const bonn = !!state.config.rules.bonnSpezial;
  const goal = goalEyes(state, party, bonn ? parties : undefined);
  const v = eyes + (eyes >= goal ? 40 : 0) + (eyes >= goal + CLEAR_WIN ? 10 : 0) + specials;
  return bonn && isAlone(parties, party) ? ALONE_BASE + 3 * (v - ALONE_BASE) : v;
}

const isAlone = (parties: readonly Party[], party: Party) => parties.filter((p) => p === party).length === 1;

/**
 * Mit `PimcOptions.points` trägt ein Wert alles: vor dem Komma den (immer ganzen) Augen-Wert, dahinter die Spielpunkte und zuletzt die Augen.
 * So entscheidet beim genauen Endspiel weiter der Augen-Wert, und die Spielpunkte gehören zum selben Spielende.
 */
const POINTS_SCALE = 1024;
const EYES_SCALE = 256;
const withPoints = (v: number, points: number, eyes: number) => v + (points + POINTS_SCALE / 2 + eyes / EYES_SCALE) / POINTS_SCALE;

/** Spielpunkte mit Sonderpunkten; allein gegen alle zählt dreifach. */
function fullPoints(state: GameState, party: Party, eyes: number, specials: number, parties: readonly Party[]): number {
  const solo = scoresAsSolo(state);
  return gamePoints(state, party, eyes, parties, solo) + specials * (solo && isAlone(parties, party) ? 3 : 1);
}

/** Schnelles Ausspielen bis zum Ende mit offenen Karten; Wert aus Sicht von `seat`. */
function playout(state: GameState, ctx: Ctx, deal: Card[][], parties: Party[], seat: Seat, first: Card | null, next?: Card[], maxExact = Infinity, memo?: Memo): number {
  if (state.bonn && ctx.sp !== ctx.spSolo) ctx = soloCtx(ctx);
  const value: Value = (eyes, specials, party, at) => {
    const v = worth(state, party, eyes, specials * ctx.opts.special, at);
    return ctx.opts.points ? withPoints(v, fullPoints(state, party, eyes, specials, at), eyes) : v;
  };
  // Die letzten Stiche mit offenen Karten genau durchrechnen (bestes Spiel aller): Da entscheiden
  // sich Fuchs und Karlchen, und die schnelle Spielregel übersieht solche Feinheiten.
  const left = Math.max(...deal.map((h) => h.length));
  const exact = Math.min(ctx.opts.exactTricks ?? 0, maxExact);
  if (bonnOpen(state)) {
    if (left <= Math.min(exact, EXACT_TRICKS)) return bonnEndgame(state, ctx, deal, parties, seat, first, value);
  } else if (left <= exact) return exactEndgame(state, ctx, deal, parties, seat, first, value, memo);
  const r = playoutRaw(state, ctx, deal, parties, seat, first, next);
  return value(r.eyes, r.specials, r.parties[seat]!, r.parties);
}

/** Bewertung eines Spielendes: Augen und Sonderpunkte der Partei, dazu alle Parteien am Ende. */
type Value = (eyes: number, specials: number, party: Party, parties: readonly Party[]) => number;

/**
 * Spielpunkte (ohne Sonderpunkte) für einen Spieler der Partei `party`, wenn sie am Ende `eyes` Augen hat:
 * gewonnen oder verloren, unter 90/60/30, An- und Absagen beider Parteien, gegen die Alten, Solo dreifach.
 */
export function gamePoints(state: GameState, party: Party, eyes: number, parties: readonly Party[], solo = scoresAsSolo(state)): number {
  // Mit „Bonn spezial“ zählen Ansagen für die Partei, in der ihr Spieler am Ende ist.
  const at = state.config.rules.bonnSpezial ? parties : undefined;
  const won = eyes >= goalEyes(state, party, at);
  const loser = won ? 240 - eyes : eyes;
  let base = 1 + (loser < 90 ? 1 : 0) + (loser < 60 ? 1 : 0) + (loser < 30 ? 1 : 0);
  for (const p of ['re', 'kontra'] as const) {
    const lvl = partyLevel(state, p, at);
    if (lvl >= 0) base += 1 + lvl;
  }
  if (!solo && ((won && party === 'kontra') || (!won && party === 're'))) base += 1; // gegen die Alten
  const alone = parties.filter((p) => p === party).length === 1;
  return (won ? 1 : -1) * base * (solo && alone ? 3 : 1);
}

/** Wertet einen fertigen Stich aus: Gewinner, Augen und Sonderpunkte (aus Sicht von `myParty`). */
function scoreTrick(plays: Play[], ctx: Ctx, parties: Party[], myParty: Party, trickNo: number, promoted: GameState['schweine']) {
  const opts = trickOptions(ctx, trickNo, promoted);
  const w = plays[trickWinnerIndex(plays.map((p) => p.card), ctx.scheme, opts)]!.seat;
  const e = plays.reduce((a, p) => a + eyes(p.card), 0);
  const sign = parties[w] === myParty ? 1 : -1;
  const sp = ctx.sp;
  const last = trickNo === ctx.totalTricks;
  const winCard = plays.find((p) => p.seat === w)!.card;
  let specials = 0;
  if (sp.doppelkopf && e >= 40) specials += sign;
  for (const p of plays) {
    if (parties[p.seat] === parties[w]) continue;
    if (isKaroAss(p.card)) specials += last && sp.fuchsAmSchwanz ? 2 * sign : sp.fuchs ? sign : 0;
    if (last && sp.karlchenGefangen && isKreuzBube(p.card)) specials += sign;
  }
  if (last && sp.karlchen && isKreuzBube(winCard)) specials += sign;
  return { w, mine: parties[w] === myParty ? e : 0, specials };
}

/** Minimax über die restlichen Stiche einer Stichprobe (offene Karten); Wert aus Sicht von `seat`. */
function exactEndgame(state: GameState, ctx: Ctx, deal: Card[][], parties: Party[], seat: Seat, first: Card | null, value: Value, memo?: Memo): number {
  const myParty = parties[seat]!;
  let base = 0;
  for (const t of state.tricks) if (parties[t.winner] === myParty) base += t.eyes;
  const goal = goalEyes(state, myParty);
  const past = pastSpecials(state, ctx, parties, myParty);
  return solveEndgame(
    {
      scheme: ctx.scheme,
      promoted: state.schweine,
      hands: deal,
      mine: parties.map((p) => p === myParty),
      random: ctx.opts.blindPartner ? parties.map((p, s) => p === myParty && s !== seat) : undefined,
      plays: state.currentTrick?.plays ?? [],
      turn: first ? seat : state.turn!,
      trickNo: state.tricks.length + 1,
      totalTricks: ctx.totalTricks,
      secondDulle: ctx.secondDulle,
      dulleExceptLast: ctx.dulleExceptLast,
      sp: ctx.sp,
      base,
      first,
      value: (e, specials) => value(e, past + specials, myParty, parties),
      // Die Zuschläge aus `worth`; mit „Bonn spezial“ hängt der Wert auch von den Parteien ab.
      linear: state.config.rules.bonnSpezial ? null : { below: goal, from: goal + CLEAR_WIN },
      // Spielpunkte springen dazu bei „keine 90“, „keine 60“ und „keine 30“ für beide Seiten.
      jumps: ctx.opts.points && !state.config.rules.bonnSpezial ? [30, 60, 90, goal, goal + CLEAR_WIN, 151, 181, 211] : undefined,
    },
    memo,
  );
}

interface DoneTrick {
  plays: Play[];
  trickNo: number;
}

/** Sonderpunkte aus den fertigen Stichen ab `Ctx.countFrom`. */
function pastSpecials(state: GameState, ctx: Ctx, parties: Party[], party: Party): number {
  let sum = 0;
  for (let i = ctx.countFrom ?? Infinity; i < state.tricks.length; i++) sum += scoreTrick(state.tricks[i]!.plays, ctx, parties, party, i + 1, state.schweine).specials;
  return sum;
}

/** Augen und Sonderpunkte (ab jetzt) von `party`, abgerechnet mit den Parteien am Ende; `done`: Stiche aus dem Probespiel. */
function settle(state: GameState, ctx: Ctx, done: readonly DoneTrick[], parties: Party[], party: Party): { eyes: number; specials: number } {
  let mine = 0;
  for (const t of state.tricks) if (parties[t.winner] === party) mine += t.eyes;
  let specials = pastSpecials(state, ctx, parties, party);
  for (const t of done) {
    const r = scoreTrick(t.plays, ctx, parties, party, t.trickNo, state.schweine);
    mine += r.mine;
    specials += r.specials;
  }
  return { eyes: mine, specials };
}

/**
 * Endspiel, solange „Bonn spezial“ noch greifen kann: Die Parteien können sich ändern, also spielt jeder für den
 * eigenen Wert am Ende (statt Minimax zweier fester Parteien).
 */
function bonnEndgame(state: GameState, ctx: Ctx, deal: Card[][], parties0: Party[], seat: Seat, first: Card | null, value: Value): number {
  const hands = deal.map((h) => h.slice());
  const alone = soloCtx(ctx);
  const done: DoneTrick[] = [];
  const go = (plays: Play[], turn: Seat, trickNo: number, forced: Card | null, parties: Party[], gone: number): Record<Seat, number> => {
    const hand = hands[turn]!;
    if (hand.length === 0) {
      const end = (party: Party) => {
        const r = settle(state, parties === parties0 ? ctx : alone, done, parties, party);
        return value(r.eyes, r.specials, party, parties);
      };
      const v = { re: end('re'), kontra: end('kontra') };
      return { 0: v[parties[0]!], 1: v[parties[1]!], 2: v[parties[2]!], 3: v[parties[3]!] };
    }
    const options = forced ? [forced] : distinctFaces(legalCards(hand, plays.map((p) => p.card), ctx.scheme));
    let best: Record<Seat, number> | null = null;
    for (const card of options) {
      const idx = hand.findIndex((c) => sameCard(c, card));
      hand.splice(idx, 1);
      const next = [...plays, { seat: turn, card }];
      let v: Record<Seat, number>;
      if (next.length === 4) {
        const w = next[trickWinnerIndex(next.map((p) => p.card), ctx.scheme, trickOptions(ctx, trickNo, state.schweine))]!.seat;
        done.push({ plays: next, trickNo });
        v = go([], w, trickNo + 1, null, secondPikDameWins(gone, next, w) ? aloneParties(w) : parties, gone + next.filter((p) => isPikDame(p.card)).length);
        done.pop();
      } else v = go(next, nextSeat(turn), trickNo, null, parties, gone);
      hand.splice(idx, 0, card);
      if (!best || v[turn] > best[turn]) best = v;
    }
    return best!;
  };
  const gone = state.tricks.reduce((n, t) => n + t.plays.filter((p) => isPikDame(p.card)).length, 0);
  return go(state.currentTrick?.plays.slice() ?? [], first ? seat : state.turn!, state.tricks.length + 1, first, parties0, gone)[seat];
}

/** Spielt mit offenen Karten zu Ende; Augen der Partei von `seat`, Saldo der Sonderpunkte ab jetzt und Parteien am Ende. */
function playoutRaw(state: GameState, ctx: Ctx, deal: Card[][], parties0: Party[], seat: Seat, first: Card | null, next: Card[] = []): { eyes: number; specials: number; parties: Party[] } {
  const hands = deal.map((h) => h.slice());
  const promoted = state.schweine;
  // Offene Hochzeit: Wer den ersten passenden Stich macht, wird in der Probe Partner (bis Stich 3).
  let parties = parties0;
  const c = state.contract;
  const pending = c?.type === 'hochzeit' && c.clarifiedAtTrick === null ? c : null;
  const done: DoneTrick[] = [];
  // „Bonn spezial“: Pik Damen in fertigen Stichen, solange die zweite die Parteien noch ändern kann.
  let pikDamen = bonnOpen(state) ? state.tricks.reduce((n, t) => n + t.plays.filter((p) => isPikDame(p.card)).length, 0) : null;
  let plays: Play[] = state.currentTrick?.plays.slice() ?? [];
  let turn: Seat = first ? seat : state.turn!;
  let trickNo = state.tricks.length + 1;
  let forced: Card | null = first;
  // Geplante Karten für die nächsten eigenen Anspiele; schon gelegte werden übersprungen.
  const planned = next.slice();
  const str = (c: Card) => cardPower(c, ctx.scheme, promoted);
  let opts = trickOptions(ctx, trickNo, promoted);
  while (true) {
    const hand = hands[turn]!;
    if (hand.length === 0) break;
    let card: Card;
    if (forced) {
      card = forced;
      forced = null;
    } else if (planned.length && turn === seat && plays.length === 0) {
      const plan = planned.shift()!;
      const held = hand.find((c) => sameCard(c, plan));
      if (!held) continue;
      card = held;
    } else {
      const legal = legalCards(hand, plays.map((p) => p.card), ctx.scheme);
      // Offene Hochzeit: Der Hochzeiter spielt so aus, dass ein anderer den Stich machen kann (sonst
      // spielt er nach Stich 3 allein). Das schnelle Ausspielen kennt das sonst nicht.
      const seek = pending && turn === pending.hochzeiter && plays.length === 0 && trickNo <= 3 && parties === parties0 ? hochzeitLead(legal, pending.finding ?? 'erster', ctx, str) : null;
      const bonn = pikDamen === 1 && !seek ? bonnPolicy(legal, plays, ctx, opts) : null;
      card = seek ?? policy(bonn?.legal ?? legal, plays, turn, bonn?.parties ?? parties, ctx, opts, str, hands, hand.length);
    }
    const held = hand.indexOf(card);
    hand.splice(held >= 0 ? held : hand.findIndex((c) => sameCard(c, card)), 1);
    plays.push({ seat: turn, card });
    if (plays.length === 4) {
      const w = plays[trickWinnerIndex(plays.map((p) => p.card), ctx.scheme, opts)]!.seat;
      if (pikDamen !== null) {
        if (secondPikDameWins(pikDamen, plays, w)) {
          parties = aloneParties(w);
          ctx = soloCtx(ctx);
          pikDamen = null;
        } else pikDamen += plays.filter((p) => isPikDame(p.card)).length;
      }
      if (pending && trickNo <= 3 && parties === parties0) {
        const trumpLed = isTrump(plays[0]!.card, ctx.scheme);
        const counts = pending.finding === 'fehl' ? !trumpLed : pending.finding === 'trumpf' ? trumpLed : true;
        if (w !== pending.hochzeiter && counts) parties = SEATS.map((s) => (s === pending.hochzeiter || s === w ? 're' : 'kontra'));
      }
      done.push({ plays, trickNo });
      plays = [];
      turn = w;
      trickNo++;
      opts = trickOptions(ctx, trickNo, promoted);
    } else turn = nextSeat(turn);
  }
  // Abrechnung mit den Parteien, wie sie am Ende feststehen.
  return { ...settle(state, ctx, done, parties, parties[seat]!), parties };
}

/**
 * „Bonn spezial“, die erste Pik Dame ist in einem früheren Stich gefallen: Im Probespiel legt niemand die zweite so,
 * dass er damit aus Versehen allein spielt; in einem Stich, den sie nicht macht, wird er sie los. Liegt sie vorn,
 * übersticht sie keiner (allein verliert sie meistens), und alle spielen schon gegen sie. Ob sich das Alleinspiel
 * lohnt, zeigt der Vergleich der eigenen Karten, nicht die schnelle Spielregel.
 */
function bonnPolicy(legal: Card[], plays: Play[], ctx: Ctx, opts: ReturnType<typeof trickOptions>): { legal: Card[]; parties?: Party[] } {
  const cards = plays.map((p) => p.card);
  const wins = (c: Card) => trickWinnerIndex([...cards, c], ctx.scheme, opts) === cards.length;
  const lead = plays.length ? plays[trickWinnerIndex(cards, ctx.scheme, opts)]! : null;
  if (lead && isPikDame(lead.card)) {
    const under = legal.filter((c) => !wins(c));
    return { legal: under.length ? under : legal, parties: aloneParties(lead.seat) };
  }
  const queen = legal.find(isPikDame);
  if (!queen || legal.length === 1) return { legal };
  return { legal: wins(queen) ? legal.filter((c) => c !== queen) : [queen] };
}

/** Ausspielen des Hochzeiters, solange der Partner noch gesucht wird: die kleinste passende Karte. */
function hochzeitLead(legal: Card[], finding: string, ctx: Ctx, str: (c: Card) => number): Card | null {
  const fehl = legal.filter((c) => !isTrump(c, ctx.scheme) && str(c) < 2000 - 10);
  const trumps = legal.filter((c) => isTrump(c, ctx.scheme) || str(c) >= 2000 - 10);
  const pool = finding === 'trumpf' ? trumps : fehl.length ? fehl : finding === 'fehl' ? [] : trumps;
  if (!pool.length) return null;
  return pool.reduce((a, b) => (str(b) < str(a) || (str(b) === str(a) && eyes(b) < eyes(a)) ? b : a));
}

/**
 * So oft spielt ein Gegner des Solisten im Probespiel wie mit offenen Karten (`counterCard`), sonst nach der Faustregel.
 * Immer wäre zu stark, denn am Tisch sieht er die Karten nicht. Geeicht an 953 Soli von vier Meistern (scripts/solo-chance.ts).
 */
const COUNTER_SHARE = 0.8;
const COUNTER_SEED = 4711;

/**
 * Gegenspiel im Solo mit offenen Karten: Für jede Karte legen die übrigen Spieler des Stichs der Reihe nach das Höchste,
 * was noch übernimmt. Gewählt wird, was danach die meisten Augen bringt; hohe Trümpfe werden nicht an billige Stiche verschwendet.
 */
function counterCard(
  legal: Card[],
  plays: Play[],
  me: Seat,
  parties: Party[],
  ctx: Ctx,
  opts: { secondDulleBeatsFirst: boolean; promoted: GameState['schweine'] },
  str: (c: Card) => number,
  hands: Card[][],
): Card {
  const LATER_EYES = 4; // Augen, die ein späterer Spieler im Schnitt dazulegt
  const PARTNER_EYES = 6; // was ein Partner zusätzlich hineinlegt, wenn der Stich der eigenen Partei gehört
  const LEAD = 3; // Wert, selbst wieder auszuspielen
  const order = Math.max(1, trumpOrder(ctx.scheme).length);
  const waste = (c: Card) => {
    const i = trumpIndex(c, ctx.scheme);
    return i < 0 ? 0 : i < order * 0.3 ? 10 : i < order * 0.6 ? 4 : 0;
  };
  const cards = plays.map((p) => p.card);
  const before = cards.reduce((a, c) => a + eyes(c), 0) + (3 - plays.length) * LATER_EYES + LEAD;
  const wi = cards.length ? trickWinnerIndex(cards, ctx.scheme, opts) : -1;
  let best = legal[0]!;
  let bestValue = -Infinity;
  for (const c of legal) {
    const led = playSuit(cards[0] ?? c, ctx.scheme);
    const mine = wi < 0 || overtakes(c, cards[wi]!, led, ctx, opts, str);
    let winCard = mine ? c : cards[wi]!;
    let winner = mine ? me : plays[wi]!.seat;
    let partners = 0;
    let s = me;
    for (let n = plays.length + 1; n < 4; n++) {
      s = nextSeat(s);
      if (parties[s] === parties[me]) partners++;
      for (const d of legalCards(hands[s]!, cards.length ? cards : [c], ctx.scheme)) {
        if (!overtakes(d, winCard, led, ctx, opts, str)) continue;
        winCard = d;
        winner = s;
      }
    }
    const pot = before + eyes(c);
    const value = (parties[winner] === parties[me] ? pot + partners * PARTNER_EYES : -pot) - waste(c) - str(c) / 1e5;
    if (value > bestValue) {
      bestValue = value;
      best = c;
    }
  }
  return best;
}

/**
 * Übernimmt `c` den Stich von `top`, wenn `led` (Trumpf oder Fehlfarbe) verlangt ist? Wie `trickWinnerIndex`, nur mit
 * `str` (`cardPower`) und ohne Listen, denn die Probespiele fragen das am häufigsten.
 */
function overtakes(c: Card, top: Card, led: PlaySuit, ctx: Ctx, opts: { secondDulleBeatsFirst: boolean }, str: (c: Card) => number): boolean {
  const suit = playSuit(c, ctx.scheme);
  if (suit !== 'trumpf' && suit !== led) return false;
  const d = str(c) - str(top);
  return d > 0 || (d === 0 && opts.secondDulleBeatsFirst && c.suit === 'herz' && c.rank === '10' && trumpIndex(c, ctx.scheme) === 0);
}

/** Kann der Spieler mit `hand` den Stich von `top` übernehmen (Bedienpflicht beachtet)? */
function canOvertake(hand: readonly Card[], top: Card, led: PlaySuit, ctx: Ctx, opts: { secondDulleBeatsFirst: boolean }, str: (c: Card) => number): boolean {
  let follows = false;
  let over = false;
  for (const d of hand) {
    if (playSuit(d, ctx.scheme) === led) {
      follows = true;
      if (overtakes(d, top, led, ctx, opts, str)) return true;
    } else if (!follows && !over) over = overtakes(d, top, led, ctx, opts, str);
  }
  return !follows && over;
}

/** Die schnelle Spielregel der Probespiele: eine Karte mit Blick auf alle Hände. */
function policy(
  legal: Card[],
  plays: Play[],
  me: Seat,
  parties: Party[],
  ctx: Ctx,
  opts: { secondDulleBeatsFirst: boolean; promoted: GameState['schweine'] },
  str: (c: Card) => number,
  hands: Card[][],
  left: number,
): Card {
  if (legal.length === 1) return legal[0]!;
  if (ctx.slips) {
    const x = ctx.slips;
    if (x.rng() < x.chance) return pick(legal, x.rng);
    if (plays.length > 0 && x.rng() < x.strong) return counterCard(legal, plays, me, parties, ctx, opts, str, hands);
  }
  if (ctx.counter) {
    const alone = isAlone(parties, parties[me]!);
    // Der Solist kennt seine drei Gegner als Gegner, sie sehen einander nicht in die Karten.
    if (alone ? plays.length > 0 : ctx.counter() < COUNTER_SHARE) return counterCard(legal, plays, me, parties, ctx, opts, str, hands);
  }
  // Was eine Karte beim Abgeben kostet: Augen, dazu Fuchs und Karlchen (soll bis zum Schluss bleiben).
  const cost = (c: Card) => {
    let v = eyes(c);
    if ((ctx.sp.fuchs || ctx.sp.fuchsAmSchwanz) && isKaroAss(c) && isTrump(c, ctx.scheme) && str(c) < 2000 - 10) v += 12;
    if ((ctx.sp.karlchen || ctx.sp.karlchenGefangen) && isKreuzBube(c) && isTrump(c, ctx.scheme) && left > 1) v += 6;
    return v;
  };
  const cheapest = (cs: Card[]) => cs.reduce((a, b) => (cost(b) < cost(a) || (cost(b) === cost(a) && str(b) < str(a)) ? b : a));
  if (plays.length === 0) {
    const isT = (c: Card) => isTrump(c, ctx.scheme) || str(c) >= 2000 - 10;
    const fattest = (cs: Card[]) => cs.reduce((a, b) => (eyes(b) > eyes(a) || (eyes(b) === eyes(a) && str(b) < str(a)) ? b : a));
    // Solist: erst die Trümpfe der Gegner ziehen, solange sie welche haben.
    if (parties.filter((p) => p === parties[me]).length === 1) {
      const trumps = legal.filter(isT);
      const opp = SEATS.filter((s) => s !== me).flatMap((s) => hands[s]!.filter(isT));
      if (trumps.length && opp.length) {
        const top = trumps.reduce((a, b) => (str(b) > str(a) ? b : a));
        // Nur mit dem höchsten Trumpf im Spiel (bei gleichen Karten gewinnt die zuerst gelegte).
        if (opp.every((c) => str(c) < str(top) || (str(c) === str(top) && !(ctx.secondDulle && c.suit === 'herz' && c.rank === '10')))) return top;
      }
    }
    // Sichere Stiche zuerst abholen: Karten, die kein Gegner mehr übernehmen kann (offene Karten).
    const opponents = SEATS.filter((s) => s !== me && parties[s] !== parties[me]);
    const beats = (s: Seat, c: Card) => canOvertake(hands[s]!, c, playSuit(c, ctx.scheme), ctx, opts, str);
    const sure = legal.filter((c) => opponents.every((s) => !beats(s, c)));
    const sureSide = sure.filter((c) => !isT(c));
    if (sureSide.length) return fattest(sureSide);
    // Haben die Gegner keine Trümpfe mehr, bleiben die eigenen zum Stechen: erst eine Fehlkarte abgeben.
    const oppHasTrump = opponents.some((s) => hands[s]!.some(isT));
    const side = legal.filter((c) => !isT(c));
    if (!oppHasTrump && side.length) return cheapest(side);
    if (sure.length) return fattest(sure);
    // Ohne sicheren Stich zieht der Solist kleine Trümpfe, statt eine blanke Fehlkarte zu verschenken.
    if (ctx.counter && isAlone(parties, parties[me]!)) {
      const trumps = legal.filter(isT);
      if (trumps.length) return cheapest(trumps);
    }
    const ace = legal.find((c) => !isTrump(c, ctx.scheme) && c.rank === 'A');
    if (ace) return ace;
    return cheapest(legal);
  }
  const cards = plays.map((p) => p.card);
  const wi = trickWinnerIndex(cards, ctx.scheme, opts);
  const partnerWins = parties[plays[wi]!.seat] === parties[me];
  const led = playSuit(cards[0]!, ctx.scheme);
  // Sicher: kein Gegner, der nach mir spielt, kann den Stich noch übernehmen (offene Karten).
  const safe = () => {
    let s = me;
    for (let i = plays.length + 1; i < 4; i++) {
      s = nextSeat(s);
      if (parties[s] !== parties[me] && canOvertake(hands[s]!, cards[wi]!, led, ctx, opts, str)) return false;
    }
    return true;
  };
  if (partnerWins && safe()) {
    return legal.reduce((a, b) => {
      const va = eyes(a) - (str(a) >= 996 ? 20 : 0);
      const vb = eyes(b) - (str(b) >= 996 ? 20 : 0);
      return vb > va ? b : a;
    });
  }
  const winners = partnerWins ? [] : legal.filter((c) => overtakes(c, cards[wi]!, led, ctx, opts, str));
  if (winners.length) return winners.reduce((a, b) => (str(b) < str(a) || (str(b) === str(a) && cost(b) < cost(a)) ? b : a));
  return cheapest(legal);
}

/**
 * Schätzt vor dem Spiel, wie oft `seat` ein Solo `kind` gewinnt: Die übrigen Karten werden
 * `samples`-mal zufällig verteilt und das Solo mit offenen Karten zu Ende gespielt. Gezählt wird,
 * was ein Spieler beim Abwägen zählt: sichere Stiche, sichere Verlierer und die Augen darin.
 * Ergebnis: Gewinnanteil (0–1) und durchschnittliche Augen des Solisten.
 */
export function soloEstimate(state: GameState, seat: Seat, kind: SoloKind, samples: number, rng: () => number): { win: number; eyes: number } {
  const r = gameEstimate(state, seat, kind, samples, rng);
  return { win: r.win, eyes: r.eyes };
}

/**
 * Wie `soloEstimate`, aber auch für ein gesundes Spiel (`'gesund'`) oder eine Hochzeit, und mit geschätzten Spielpunkten
 * für `seat` (ohne Ansagen und Sonderpunkte): Grundpunkt, unter 90/60/30, gegen die Alten; im Solo dreifach.
 * `realistic`: Gewinnchance wie in echten Spielen von vier Meistern. Im Solo wehren sich die Gegner dann wie gute Spieler
 * (`counterCard`), und wer beide Kreuz Damen bekommt, meldet Hochzeit. Ohne ist die Chance zu hoch.
 */
export function gameEstimate(state: GameState, seat: Seat, choice: SoloKind | 'gesund' | 'hochzeit', samples: number, rng: () => number, known?: readonly (readonly Card[])[], realistic = false, slips?: Slips): { win: number; eyes: number; pts: number } {
  const mine = state.hands[seat]!;
  const unseen = createDeck(state.config.rules.withNines).filter((c) => !mine.some((m) => sameCard(m, c)));
  let wins = 0;
  let eyesSum = 0;
  let ptsSum = 0;
  let used = 0;
  // Eigene Zufallszahlen, damit jede Spielwahl bei gleichem `rng` dieselben Verteilungen bekommt.
  const counterRng = realistic && choice !== 'gesund' && choice !== 'hochzeit' ? createRng(COUNTER_SEED) : undefined;
  for (let i = 0; i < samples; i++) {
    const pool = shuffle(unseen, rng);
    // Gott: mit den echten Händen (dann genügt ein Durchlauf).
    const hands = known ? known.map((h) => h.slice()) : SEATS.map((s) => (s === seat ? mine.slice() : pool.splice(0, state.hands[s]!.length)));
    let g = createGame({ ...state.config, forcedSoloist: null }, hands);
    try {
      while (g.phase === 'reservations') {
        const t = g.turn!;
        const own = choice === 'hochzeit' ? ({ type: 'hochzeit' } as const) : choice !== 'gesund' ? ({ type: 'solo', kind: choice } as const) : null;
        const legal = legalReservations(g, t);
        const wedding = realistic && choice === 'gesund' && t !== seat ? legal.find((x) => x.type === 'hochzeit') : undefined;
        const r = t === seat && own ? own : (wedding ?? legal.find((x) => x.type === 'gesund') ?? null);
        if (!r) throw new Error('kein gesund');
        g = applyAction(g, { type: 'declare', seat: t, reservation: r });
      }
    } catch {
      continue;
    }
    if (g.phase !== 'playing' || !g.contract) continue;
    if (choice !== 'gesund' && choice !== 'hochzeit' && (g.contract.type !== 'solo' || g.contract.soloist !== seat)) continue;
    const parties = SEATS.map((s) => g.parties[s] ?? 'kontra') as Party[];
    const ctx = context(g, seat, { special: 0 });
    if (counterRng) ctx.counter = counterRng;
    if (slips) ctx.slips = { ...slips, rng };
    const r = playoutRaw(g, ctx, g.hands, parties, seat, null);
    // Bei der Hochzeit stehen die Parteien erst nach dem Klärungsstich fest.
    const my = r.parties[seat]!;
    const solo = g.contract.type === 'hochzeit' || g.config.rules.bonnSpezial ? isAlone(r.parties, 're') : scoresAsSolo(g);
    used++;
    eyesSum += r.eyes;
    ptsSum += gamePoints(g, my, r.eyes, r.parties, solo);
    if (r.eyes >= goalEyes(g, my)) wins++;
  }
  return used ? { win: wins / used, eyes: eyesSum / used, pts: ptsSum / used } : { win: 0, eyes: 0, pts: 0 };
}

/**
 * Wert eines Spielstands mit offenen Karten aus Sicht von `seat`, einmal zu Ende gespielt: Augen der eigenen
 * Partei plus Zuschläge für Gewinn und Sonderpunkte, im selben Maß wie `pimcScores`.
 */
export function openPlayoutValue(state: GameState, seat: Seat, opts: PimcOptions = DEFAULT_PIMC): number {
  return playout(state, context(state, seat, opts), state.hands, state.parties as Party[], seat, null);
}

/** Augen der Partei von `seat`, wenn das Spiel mit offenen Karten zu Ende gespielt wird: `samples`-mal mit Fehlern (`Slips`). */
export function openPlayoutSamples(state: GameState, seat: Seat, samples: number, slips: Slips, rng: () => number): number[] {
  const ctx = { ...context(state, seat, { special: 0 }), slips: { ...slips, rng } };
  return Array.from({ length: samples }, () => playoutRaw(state, ctx, state.hands, state.parties as Party[], seat, null).eyes);
}

/** Solo-Gruppen mit ähnlicher Struktur (für die Kalibrierung der Schätzung). */
export type SoloGroup = 'farbe' | 'kurz' | 'fleischlos';
export function soloGroup(kind: SoloKind): SoloGroup {
  if (kind === 'fleischlos') return 'fleischlos';
  if (['damen', 'buben', 'buben-damen', 'koehler', 'asse', 'zehnen', 'koenige', 'neunen'].includes(kind)) return 'kurz';
  return 'farbe';
}

/**
 * Aus Sicht von `seat` im laufenden Spiel: Wie oft erreicht die eigene Partei ihr Ziel? Die unbekannten
 * Karten werden passend zum Tischwissen verteilt und mit offenen Karten zu Ende gespielt.
 */
export function partyWinChance(state: GameState, seat: Seat, samples: number, rng: () => number, accept?: (deal: readonly (readonly Card[])[]) => boolean, maxTries = samples * 3, inference = 1): number | null {
  const goals = { re: goalEyes(state, 're'), kontra: goalEyes(state, 'kontra') };
  // „Bonn spezial“: Wechseln im Probespiel die Parteien, wechseln auch die Ansagen.
  const goalOf = (parties: Party[], p: Party) => (state.config.rules.bonnSpezial ? goalEyes(state, p, parties) : goals[p]);
  const ctx = context(state, seat, { special: 0, inference });
  let wins = 0;
  let wsum = 0;
  let used = 0;
  for (const w of worlds(state, seat, ctx, samples, rng, maxTries, accept)) {
    const r = playoutRaw(w.state, ctx, w.deal, w.parties, seat, null);
    used++;
    wsum += w.weight;
    if (r.eyes >= goalOf(r.parties, r.parties[seat]!)) wins += w.weight;
  }
  return used < Math.min(samples, 8) ? null : wins / wsum;
}

/** Aus Sicht von `seat`: Augen der eigenen Partei am Spielende in passend verteilten Probespielen. */
export function partyEyesSamples(state: GameState, seat: Seat, samples: number, rng: () => number): number[] | null {
  const ctx = context(state, seat, { special: 0 });
  const out = [...worlds(state, seat, ctx, samples, rng)].map((w) => playoutRaw(w.state, ctx, w.deal, w.parties, seat, null).eyes);
  return out.length ? out : null;
}

/** Bis zu `samples` Verteilungen der unbekannten Karten, die zum Tischwissen von `seat` passen. */
export function sampleDeals(state: GameState, seat: Seat, samples: number, rng: () => number): Card[][][] {
  return [...worlds(state, seat, context(state, seat, DEFAULT_PIMC), samples, rng)].map((w) => w.deal);
}
