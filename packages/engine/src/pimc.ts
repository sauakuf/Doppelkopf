import { type Card, cardId, createDeck, eyes, sameCard } from './cards.js';
import { applyAction, createGame, legalReservations, tricksPerGame, trumpScheme } from './game.js';
import { isKaroAss, isKreuzBube, isKreuzDame, isTrump, legalCards, playSuit, trickWinnerIndex, trumpIndex, type TrumpScheme } from './rules.js';
import { goalEyes, isSoloScoring } from './scoring.js';
import { knownParty } from './simple-bot.js';
import type { GameState, Party, Play, Schwein, Seat } from './types.js';
import type { SoloKind } from './rules.js';
import { createRng } from './random.js';
import { learnedWeight } from './infer-model.js';
import { SCHWEIN_LEVELS, SEATS, levelIndex, nextSeat } from './types.js';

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
  /** Ausspiel-Politik schont Fuchs und Karlchen und schmiert nur in sichere Stiche. */
  careful: boolean;
  /**
   * Wie stark Hinweise auf Partner zählen (0 = gar nicht): Wer freiwillig 10 oder mehr Augen in einen
   * fremden Stich wirft, spielt wahrscheinlich mit dem, der ihn gerade hatte. Verteilungen, die dem
   * widersprechen, werden nur mit Wahrscheinlichkeit 1 − signals behalten.
   */
  signals?: number;
  /** Die letzten drei Stiche je Stichprobe genau durchrechnen (Minimax mit offenen Karten). */
  exact?: boolean;
  /** Profi: so viele letzte Stiche genau rechnen (Standard 3). */
  exactTricks?: number;
  /**
   * Profi: Bewertung nach Spielpunkten statt nach Augen mit festen Zuschlägen. Wert eines Spielpunkts in
   * Augen (0 = alte Bewertung). Ansagen, unter 90/60/30, gegen die Alten und das dreifache Solo zählen mit.
   */
  pointValue?: number;
  /**
   * Profi: Rückschluss aus dem Spielverlauf (Policy-Inferenz). Jede Stichprobe wird gewichtet: Für jede bisher
   * gespielte fremde Karte, die die schnelle Spielregel in dieser Verteilung nicht gelegt hätte, mal `inference`
   * (0 = aus, 1 = kein Einfluss).
   */
  inference?: number;
  /**
   * Profi: Wer im Normalspiel Re/Kontra angesagt hat, hat meist ein gutes Blatt. Verteilungen, in denen er
   * (samt gespielter Karten) weniger als 6 Trümpfe hat, zählen nur mit diesem Faktor (1 = aus).
   */
  annInfer?: number;
  /**
   * Profi: klügeres Bedienen in den Probespielen. 1 = beim Übernehmen die kleinste Karte, die kein Gegner
   * mehr schlagen kann; 2 = dazu: Ist keine sichere Karte da und liegen unter 10 Augen, nicht übernehmen.
   */
  smartFollow?: number;
  /**
   * Profi: Rechenzeit auf die knappen Karten verteilen. Erst alle Karten mit dem Anteil `halving` der
   * Stichproben, dann nur die bessere Hälfte mit dem Rest der Rechenzeit (gleiche Gesamtzahl Probespiele).
   */
  halving?: number;
  /**
   * Profi: Baumsuche über Informationsmengen (SO-ISMCTS) statt einzelner Probespiele je Karte. Zahl der
   * Durchläufe = `ismcts` × Stichproben × Kandidaten; die Baumtiefe ist `ismctsDepth` Karten (0 = aus).
   */
  ismcts?: number;
  ismctsDepth?: number;
  ismctsC?: number;
  /** Baumsuche nur über die nächsten Karten (echte Spielzüge), Blätter mit Probespiel samt exaktem Endspiel. */
  ismctsLeaf?: boolean;
  /** Gott: rechnet mit den echten Händen aller Spieler statt mit Stichproben. */
  omniscient?: boolean;
  /** Profi: gelernter Rückschluss (`infer-model.ts`), Stärke als Exponent des Gewichts (0 = aus). */
  learned?: number;
  /** Welches gelernte Modell (1 = 10 Merkmale, 2 = 16 Merkmale). */
  learnedModel?: number;
  /**
   * Profi: Liegen die zwei besten Karten näher als `refineDelta` Augen beieinander, werden beide mit `refine`
   * weiteren Stichproben nachgerechnet (0 = aus).
   */
  refine?: number;
  refineDelta?: number;
  /** Beim Ausspielen auch bewerten, was die Karte bringt, wenn danach der beste Plan der anderen folgt (bis zu vierfache Rechenzeit). */
  plan?: boolean;
}

export const DEFAULT_PIMC: PimcOptions = { special: 10, careful: true };

/** Durchschnittlicher Wert je Kandidat (Augen plus Gewinn- und Sonderpunkt-Zuschläge), wie pimcChoose rechnet. */
export function pimcScores(state: GameState, seat: Seat, candidates: Card[], samples: number, rng: () => number, opts: PimcOptions = DEFAULT_PIMC): number[] | null {
  const { totals, used } = evaluatePlanned(state, seat, candidates, samples, rng, opts);
  return used ? totals.map((t) => t / used) : null;
}

/** So oft verlängert `evaluatePlanned` die Pläne höchstens. */
const PLAN_ROUNDS = 3;

/**
 * Wie `evaluate`, beim Ausspielen mit `opts.plan` aber mit eigener Fortsetzung: Zu jeder Karte wird auch
 * bewertet, dass danach der beste Plan der anderen Karten folgt (erst eine Karte, dann bis zu drei). Die
 * schnelle Regel findet solche Züge nicht (etwa den König aus langer Farbe, um die Asse herauszuholen). Ohne
 * das sah „jetzt König“ besser aus als „erst das blanke Ass, dann König“ (till, Bubensolo).
 */
function evaluatePlanned(state: GameState, seat: Seat, candidates: Card[], samples: number, rng: () => number, opts: PimcOptions): { totals: number[]; used: number } {
  const leading = !state.currentTrick?.plays.length;
  if (!opts.plan || !leading || candidates.length < 2 || state.hands[seat]!.length <= EXACT_TRICKS + 1) return evaluate(state, seat, candidates, samples, rng, opts);
  // Alle Durchgänge mit denselben Verteilungen: Sonst entscheidet das Rauschen zwischen ihnen mit.
  const seed = Math.floor(rng() * 2 ** 31);
  const { totals, used } = evaluate(state, seat, candidates, samples, createRng(seed), opts);
  if (used === 0) return { totals, used };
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
      plans[i] = plan;
      better = true;
    });
    if (!better) break;
  }
  return { totals, used };
}

/** `next`: je Kandidat die Karten für die nächsten eigenen Anspiele (danach entscheidet die schnelle Regel). */
function evaluate(state: GameState, seat: Seat, candidates: Card[], samples: number, rng: () => number, opts: PimcOptions, next?: Card[][]): { totals: number[]; used: number } {
  const ctx = context(state, seat, opts);
  const totals = candidates.map(() => 0);
  let used = 0;
  let n = 0;
  for (let i = 0; i < samples * 3 && n < samples; i++) {
    const deal = sampleHands(state, seat, ctx, rng);
    if (!deal) continue;
    const parties = partiesFor(state, deal);
    if (!fitsSignals(ctx, parties, rng)) continue;
    n++;
    const world = withSampledSchweine(state, seat, deal);
    const w = (opts.inference && opts.inference < 1 ? inferenceWeight(world, ctx, deal, parties, seat) : 1) * (opts.annInfer && opts.annInfer < 1 ? announcerWeight(state, ctx, deal, seat) : 1) * (opts.learned ? learnedWeight(state, seat, deal, opts.learnedModel) ** opts.learned : 1);
    if (w <= 0) continue;
    used += w;
    candidates.forEach((c, ci) => {
      totals[ci]! += w * playout(world, ctx, deal, parties, seat, c, next?.[ci]);
    });
    if (opts.omniscient) break;
  }
  return { totals, used };
}

export function pimcChoose(state: GameState, seat: Seat, candidates: Card[], samples: number, rng: () => number, opts: PimcOptions = DEFAULT_PIMC): Card {
  if (opts.ismcts && candidates.length > 1 && Math.max(...state.hands.map((h) => h.length)) > (opts.exactTricks ?? EXACT_TRICKS) + 1) return opts.ismctsLeaf ? ismctsLeafChoose(state, seat, candidates, samples, rng, opts) : ismctsChoose(state, seat, candidates, samples, rng, opts);
  if (opts.halving && candidates.length > 2) return halvingChoose(state, seat, candidates, samples, rng, opts);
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
  // Bei Gleichstand die billigere Karte (weniger Augen, dann schwächer): Eine Dulle wirft man nicht
  // in einen verlorenen Stich, wenn ein Bube dieselbe Wirkung hat.
  const sc = trumpScheme(state);
  const weight = (c: Card) => eyes(c) * 100 + (isTrump(c, sc) ? 50 - trumpIndex(c, sc) : 0);
  const eps = 1e-6 * used;
  let best = 0;
  for (let i = 1; i < candidates.length; i++) {
    const d = totals[i]! - totals[best]!;
    if (d > eps || (Math.abs(d) <= eps && weight(candidates[i]!) < weight(candidates[best]!))) best = i;
  }
  return candidates[best]!;
}

interface TreeNode {
  /** Besuche (ungewichtet, für die Erkundung). */
  n: number;
  /** Summe der Gewichte und der gewichteten Werte (für den Mittelwert). */
  ws: number;
  w: number;
  avail: number;
  kids: Map<string, TreeNode>;
}

/**
 * Baumsuche über Informationsmengen (Single-Observer ISMCTS, Cowling u. a. 2012): Jeder Durchlauf zieht eine
 * passende Verteilung, steigt im gemeinsamen Baum ab (UCB, nur Karten, die in dieser Verteilung erlaubt sind)
 * und spielt mit der schnellen Regel zu Ende. Anders als einzelne Probespiele je Karte rechnet der Baum
 * damit, dass Mitspieler ihre Karten nicht sehen: Statistik je Zugfolge, nicht je Verteilung.
 */
function ismctsChoose(state: GameState, seat: Seat, candidates: Card[], samples: number, rng: () => number, opts: PimcOptions): Card {
  const ctx = context(state, seat, opts);
  const face = (c: Card) => c.suit + c.rank;
  const allowed = new Set(candidates.map(face));
  const root: TreeNode = { n: 0, ws: 0, w: 0, avail: 0, kids: new Map() };
  const iters = Math.round(opts.ismcts! * samples * candidates.length);
  const depth = opts.ismctsDepth ?? 8;
  const C = opts.ismctsC ?? 0.7;
  const value = (r: { eyes: number; specials: number; party: Party }, parties: Party[]) => {
    const goal = goalEyes(state, r.party);
    if (opts.pointValue) return opts.pointValue * gamePoints(state, r.party, r.eyes, parties) + r.eyes + r.specials * opts.special;
    return r.eyes + (r.eyes >= goal ? 40 : 0) + (r.eyes >= goal + 30 ? 10 : 0) + r.specials * opts.special;
  };
  let done = 0;
  for (let i = 0; i < iters * 3 && done < iters; i++) {
    const deal = sampleHands(state, seat, ctx, rng);
    if (!deal) continue;
    const parties = partiesFor(state, deal);
    if (!fitsSignals(ctx, parties, rng)) continue;
    const world = withSampledSchweine(state, seat, deal);
    const wt = (opts.inference && opts.inference < 1 ? inferenceWeight(world, ctx, deal, parties, seat) : 1) * (opts.annInfer && opts.annInfer < 1 ? announcerWeight(state, ctx, deal, seat) : 1) * (opts.learned ? learnedWeight(state, seat, deal, opts.learnedModel) ** opts.learned : 1);
    if (wt <= 0) continue;
    done++;
    const path: TreeNode[] = [root];
    let node: TreeNode | null = root;
    let plies = 0;
    const chooser: Chooser = (turn, legal) => {
      if (!node || plies >= depth) return null;
      const opts2 = plies === 0 ? legal.filter((c) => allowed.has(face(c))) : legal;
      const list = opts2.length ? opts2 : legal;
      plies++;
      const mine = parties[turn] === parties[seat];
      let best: Card | null = null;
      let bestV = -Infinity;
      const seen = new Set<string>();
      for (const c of list) {
        const k = face(c);
        if (seen.has(k)) continue;
        seen.add(k);
        const kid = node.kids.get(k);
        if (!kid) {
          const fresh: TreeNode = { n: 0, ws: 0, w: 0, avail: 0, kids: new Map() };
          node.kids.set(k, fresh);
          for (const d of list) {
            const kk = node.kids.get(face(d));
            if (kk) kk.avail += 1;
          }
          path.push(fresh);
          node = null;
          return c;
        }
        const mean = kid.ws > 0 ? kid.w / kid.ws : 0;
        const v = (mine ? mean : -mean) + C * Math.sqrt(Math.log(Math.max(1, kid.avail)) / kid.n);
        if (v > bestV) {
          bestV = v;
          best = c;
        }
      }
      for (const k of seen) node.kids.get(k)!.avail += 1;
      node = node.kids.get(face(best!))!;
      path.push(node);
      return best;
    };
    const r = playoutRaw(world, ctx, deal, parties, seat, null, chooser);
    const v = value(r, parties) / 100;
    for (const nd of path) {
      nd.n += 1;
      nd.ws += wt;
      nd.w += wt * v;
    }
  }
  let best: Card = candidates[0]!;
  let most = -1;
  for (const c of candidates) {
    const kid = root.kids.get(face(c));
    if (kid && kid.n > most) {
      most = kid.n;
      best = c;
    }
  }
  return best;
}

/**
 * Flache Baumsuche über Informationsmengen: Die nächsten `ismctsDepth` Karten werden im gemeinsamen Baum
 * gewählt (UCB, je Verteilung nur erlaubte Karten), danach bewertet ein Probespiel mit exaktem Endspiel.
 * So rechnet Profi damit, dass die Mitspieler auf seine Karte antworten, ohne seine Hand zu kennen.
 */
function ismctsLeafChoose(state: GameState, seat: Seat, candidates: Card[], samples: number, rng: () => number, opts: PimcOptions): Card {
  const ctx = context(state, seat, opts);
  const face = (c: Card) => c.suit + c.rank;
  // Je Kandidat ein eigener Teilbaum; jede Verteilung wird für alle Kandidaten gespielt (gepaarter Vergleich
  // wie bei den einfachen Probespielen, sonst überdeckt das Rauschen der Verteilungen den Unterschied).
  const roots = candidates.map((): TreeNode => ({ n: 0, ws: 0, w: 0, avail: 0, kids: new Map() }));
  const deals = Math.round((opts.ismcts ?? 1) * samples);
  const depth = opts.ismctsDepth ?? 4;
  const C = opts.ismctsC ?? 0.7;
  let done = 0;
  for (let i = 0; i < deals * 3 && done < deals; i++) {
    const deal = sampleHands(state, seat, ctx, rng);
    if (!deal) continue;
    const parties = partiesFor(state, deal);
    if (!fitsSignals(ctx, parties, rng)) continue;
    const world = withSampledSchweine(state, seat, deal);
    const wt = (opts.inference && opts.inference < 1 ? inferenceWeight(world, ctx, deal, parties, seat) : 1) * (opts.annInfer && opts.annInfer < 1 ? announcerWeight(state, ctx, deal, seat) : 1) * (opts.learned ? learnedWeight(state, seat, deal, opts.learnedModel) ** opts.learned : 1);
    if (wt <= 0) continue;
    done++;
    candidates.forEach((cand, ci) => {
      let g: GameState = { ...world, hands: deal.map((h) => h.slice()) as GameState['hands'] };
      try {
        g = applyAction(g, { type: 'play', seat, card: cardId(cand) });
      } catch {
        return;
      }
      const path: TreeNode[] = [roots[ci]!];
      let node = roots[ci]!;
      for (let ply = 1; ply < depth && g.phase === 'playing'; ply++) {
        const turn = g.turn as Seat;
        const legal = legalCards(g.hands[turn]!, (g.currentTrick?.plays ?? []).map((p) => p.card), ctx.scheme);
        if (!legal.length) break;
        const mine = parties[turn] === parties[seat];
        const seen = new Map<string, Card>();
        for (const c of legal) if (!seen.has(face(c))) seen.set(face(c), c);
        let pick: Card | null = null;
        let fresh = false;
        let bestV = -Infinity;
        for (const [k, c] of seen) {
          const kid = node.kids.get(k);
          if (!kid) {
            pick = c;
            fresh = true;
            break;
          }
          const mean = kid.ws > 0 ? kid.w / kid.ws : 0;
          const v = (mine ? mean : -mean) + C * Math.sqrt(Math.log(Math.max(1, kid.avail)) / kid.n);
          if (v > bestV) {
            bestV = v;
            pick = c;
          }
        }
        if (fresh) node.kids.set(face(pick!), { n: 0, ws: 0, w: 0, avail: 0, kids: new Map() });
        for (const k of seen.keys()) {
          const kid = node.kids.get(k);
          if (kid) kid.avail += 1;
        }
        try {
          g = applyAction(g, { type: 'play', seat: turn, card: cardId(pick!) });
        } catch {
          break;
        }
        node = node.kids.get(face(pick!))!;
        path.push(node);
        if (fresh) break;
      }
      let v: number;
      if (g.phase === 'playing') v = playout(g, ctx, g.hands.map((h) => h.slice()), parties, seat, null) / 100;
      else if (g.result) {
        const party = g.result.parties[seat];
        const e = g.result.eyes[party];
        const goal = goalEyes(state, party);
        v = (opts.pointValue ? opts.pointValue * gamePoints(state, party, e, parties) + e : e + (e >= goal ? 40 : 0) + (e >= goal + 30 ? 10 : 0)) / 100;
      } else return;
      for (const nd of path) {
        nd.n += 1;
        nd.ws += wt;
        nd.w += wt * v;
      }
    });
  }
  let best = 0;
  const mean = (r: TreeNode) => (r.ws > 0 ? r.w / r.ws : -Infinity);
  for (let i = 1; i < candidates.length; i++) if (mean(roots[i]!) > mean(roots[best]!) + 1e-9) best = i;
  return candidates[best]!;
}

/** Erst alle Karten grob, dann die bessere Hälfte mit der übrigen Rechenzeit (siehe `halving`). */
function halvingChoose(state: GameState, seat: Seat, candidates: Card[], samples: number, rng: () => number, opts: PimcOptions): Card {
  const first = Math.max(8, Math.round(samples * opts.halving!));
  const a = evaluate(state, seat, candidates, first, rng, opts);
  if (a.used === 0) return candidates[0]!;
  const order = candidates.map((_, i) => i).sort((x, y) => a.totals[y]! - a.totals[x]!);
  const keep = order.slice(0, Math.max(2, Math.ceil(candidates.length / 2)));
  const rest = Math.max(8, Math.round(((samples - first) * candidates.length) / keep.length));
  const b = evaluate(state, seat, keep.map((i) => candidates[i]!), rest, rng, { ...opts, halving: undefined });
  const sc = trumpScheme(state);
  const weight = (c: Card) => eyes(c) * 100 + (isTrump(c, sc) ? 50 - trumpIndex(c, sc) : 0);
  const avg = (k: number) => (a.totals[keep[k]!]! + b.totals[k]!) / (a.used + b.used);
  const eps = 1e-6;
  let best = 0;
  for (let k = 1; k < keep.length; k++) {
    const d = avg(k) - avg(best);
    if (d > eps || (Math.abs(d) <= eps && weight(candidates[keep[k]!]!) < weight(candidates[keep[best]!]!))) best = k;
  }
  return candidates[keep[best]!]!;
}

/** Faktor `annInfer` je fremdem Ansager im Normalspiel, der in dieser Verteilung unter 6 Trümpfe hätte. */
function announcerWeight(state: GameState, ctx: Ctx, deal: Card[][], seat: Seat): number {
  if (state.contract && state.contract.type !== 'normal') return 1;
  const played = [...state.tricks.flatMap((t) => t.plays), ...(state.currentTrick?.plays ?? [])];
  let w = 1;
  const seen = new Set<Seat>();
  for (const a of state.announcements) {
    if (a.seat === seat || seen.has(a.seat) || a.reply) continue;
    seen.add(a.seat);
    const cards = [...deal[a.seat]!, ...played.filter((p) => p.seat === a.seat).map((p) => p.card)];
    const trumps = cards.filter((c) => isTrump(c, ctx.scheme) || state.schweine.some((p) => p.suit === c.suit && p.rank === c.rank)).length;
    if (trumps < 6) w *= ctx.opts.annInfer!;
  }
  return w;
}

/**
 * Wie gut passt eine Stichprobe zum bisherigen Spiel? Die Karten werden von vorn nachgespielt: Jede fremde
 * Karte, die die schnelle Spielregel mit den Händen dieser Stichprobe nicht gelegt hätte, macht die
 * Verteilung unwahrscheinlicher (Faktor `inference`). So zählen Verteilungen mehr, in denen das, was am
 * Tisch geschah, auch vernünftig war (nach „Policy Based Inference“, Rebstock u. a. 2019).
 */
function inferenceWeight(state: GameState, ctx: Ctx, deal: Card[][], parties: Party[], seat: Seat): number {
  const eps = ctx.opts.inference!;
  const all = [...state.tricks.map((t) => t.plays), ...(state.currentTrick ? [state.currentTrick.plays] : [])];
  const hands = deal.map((h) => h.slice());
  for (const ps of all) for (const p of ps) hands[p.seat]!.push(p.card);
  const promoted = state.schweine;
  const str = (c: Card) => {
    const pi = promoted.findIndex((p) => p.suit === c.suit && p.rank === c.rank);
    if (pi >= 0) return 2000 - pi;
    const ti = trumpIndex(c, ctx.scheme);
    return ti >= 0 ? 1000 - ti : eyes(c);
  };
  let w = 1;
  all.forEach((ps, ti) => {
    const trickNo = ti + 1;
    const opts = { secondDulleBeatsFirst: ctx.secondDulle && !(ctx.dulleExceptLast && trickNo === ctx.totalTricks), promoted };
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i]!;
      const hand = hands[p.seat]!;
      const before = ps.slice(0, i);
      if (p.seat !== seat) {
        const legal = legalCards(hand, before.map((x) => x.card), ctx.scheme);
        const faces = legal.filter((c, k) => legal.findIndex((d) => d.suit === c.suit && d.rank === c.rank) === k);
        if (faces.length > 1) {
          const choice = policy(faces, before, p.seat, parties, ctx, opts, str, hands, hand.length);
          if (choice.suit !== p.card.suit || choice.rank !== p.card.rank) w *= eps;
        }
      }
      const idx = hand.findIndex((c) => sameCard(c, p.card));
      if (idx >= 0) hand.splice(idx, 1);
    }
  });
  return w;
}

interface Ctx {
  scheme: TrumpScheme;
  unseen: Card[];
  voids: Set<string>[];
  /**
   * Im Solo: stärkster Trumpf (Index in der Trumpfreihe), den ein Gegner noch haben kann. Wer einen
   * Trumpfstich des Solisten nur unterbedient hat, hatte nichts Höheres (Tischwissen wie am echten Tisch).
   */
  trumpCap: (number | null)[];
  /** Wer offen als Re (bzw. Kontra) bekannt ist – aus Sicht des Spielers. */
  known: (Party | null)[];
  /** Kreuz Damen, die schon gespielt sind (je Sitz). */
  kdPlayed: number[];
  secondDulle: boolean;
  dulleExceptLast: boolean;
  totalTricks: number;
  opts: PimcOptions;
  /** Hinweise „a spielt wahrscheinlich mit b“ (nur Normalspiel, nur solange die Parteien offen sind). */
  signals: { a: Seat; b: Seat }[];
  /** Welche Sonderpunkte in diesem Spiel zählen. */
  sp: { doppelkopf: boolean; fuchs: boolean; karlchen: boolean; karlchenGefangen: boolean; fuchsAmSchwanz: boolean };
}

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

function context(state: GameState, seat: Seat, opts: PimcOptions): Ctx {
  const scheme = trumpScheme(state);
  const scopes = state.config.rules.specials;
  const solo = state.contract ? isSoloScoring(state.contract) : false;
  const on = (k: keyof typeof scopes) => opts.special > 0 && (scopes[k] === 'alle' || (scopes[k] === 'ohne-soli' && !solo));
  const played = [...state.tricks.flatMap((t) => t.plays), ...(state.currentTrick?.plays ?? [])];
  const mine = state.hands[seat]!;
  // Unbekannt: alle Karten des Blatts außer der eigenen Hand und den gespielten.
  const seen = [...mine, ...played.map((p) => p.card)];
  const unseen = createDeck(state.config.rules.withNines).filter((c) => !seen.some((s) => sameCard(s, c)));
  const tricks = [...state.tricks.map((t) => t.plays), ...(state.currentTrick ? [state.currentTrick.plays] : [])];
  const voids = knownVoids(tricks, scheme);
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
  const signals = opts.signals && (!c || c.type === 'normal') ? partnerSignals(state) : [];
  return {
    signals,
    trumpCap,
    scheme,
    unseen,
    voids,
    known: SEATS.map((s) => knownParty(state, seat, s)),
    kdPlayed,
    secondDulle: state.config.rules.secondDulleBeatsFirst,
    dulleExceptLast: state.config.rules.dulleExceptLastTrick,
    totalTricks: tricksPerGame(state),
    opts,
    sp: { doppelkopf: on('doppelkopf'), fuchs: on('fuchsGefangen'), karlchen: on('karlchen'), karlchenGefangen: on('karlchenGefangen'), fuchsAmSchwanz: on('fuchsAmSchwanz') },
  };
}

function shuffle<T>(a: T[], rng: () => number): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Verteilt die unbekannten Karten passend zum Tischwissen; null, wenn es nicht aufgeht. */
function sampleHands(state: GameState, seat: Seat, ctx: Ctx, rng: () => number): Card[][] | null {
  // Gott: kennt alle Hände.
  if (ctx.opts.omniscient) return state.hands.map((h) => h.slice());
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
  const pool = shuffle(ctx.unseen.slice(), rng);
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
    for (let i = pool.findIndex((c) => c.suit === p.suit && c.rank === p.rank); i >= 0; i = pool.findIndex((c) => c.suit === p.suit && c.rank === p.rank)) {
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
  // Eingeschränkte Spieler zuerst bedienen.
  const order = SEATS.filter((s) => s !== seat).sort((a, b) => ctx.voids[b]!.size + (ctx.trumpCap[b] != null ? 1 : 0) - ctx.voids[a]!.size - (ctx.trumpCap[a] != null ? 1 : 0));
  for (const s of order) {
    for (let i = 0; i < pool.length && need[s]! > 0; ) {
      if (allowed(s, pool[i]!)) {
        hands[s]!.push(pool.splice(i, 1)[0]!);
        need[s]!--;
      } else i++;
    }
    if (need[s]! > 0) return null;
  }
  return hands;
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
  const all = [...state.tricks.map((t) => t.plays), ...(state.currentTrick ? [state.currentTrick.plays] : [])];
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
  const played = [...state.tricks.flatMap((t) => t.plays), ...(state.currentTrick?.plays ?? [])];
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
    const isFace = (x: Card) => x.suit === face.suit && x.rank === face.rank;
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
  if (state.contract && state.contract.type !== 'normal') return state.parties.map((p) => p ?? 'kontra');
  const played = [...state.tricks.flatMap((t) => t.plays), ...(state.currentTrick?.plays ?? [])];
  return SEATS.map((s) => (hands[s]!.some(isKreuzDame) || played.some((p) => p.seat === s && isKreuzDame(p.card)) ? 're' : 'kontra'));
}

/** Schnelles Ausspielen bis zum Ende mit offenen Karten; Ergebnis aus Sicht von `seat`. */
function playout(state: GameState, ctx: Ctx, deal: Card[][], parties: Party[], seat: Seat, first: Card | null, next?: Card[]): number {
  const value = (r: { eyes: number; specials: number; party?: Party }) => {
    const party = r.party ?? parties[seat]!;
    const goal = goalEyes(state, party);
    if (ctx.opts.pointValue) return ctx.opts.pointValue * gamePoints(state, party, r.eyes, parties) + r.eyes + r.specials * ctx.opts.special;
    return r.eyes + (r.eyes >= goal ? 40 : 0) + (r.eyes >= goal + 30 ? 10 : 0) + r.specials * ctx.opts.special;
  };
  // Die letzten drei Stiche mit offenen Karten genau durchrechnen (bestes Spiel aller): Da entscheiden
  // sich Fuchs und Karlchen, und die schnelle Spielregel übersieht solche Feinheiten.
  if (ctx.opts.exact && Math.max(...deal.map((h) => h.length)) <= (ctx.opts.exactTricks ?? EXACT_TRICKS)) return exactEndgame(state, ctx, deal, parties, seat, first, value);
  return value(playoutRaw(state, ctx, deal, parties, seat, first, undefined, next));
}

const EXACT_TRICKS = 3;

/**
 * Spielpunkte (ohne Sonderpunkte) für einen Spieler der Partei `party`, wenn sie am Ende `eyes` Augen hat:
 * gewonnen oder verloren, unter 90/60/30, An- und Absagen beider Parteien, gegen die Alten, Solo dreifach.
 */
export function gamePoints(state: GameState, party: Party, eyes: number, parties: readonly Party[]): number {
  const won = eyes >= goalEyes(state, party);
  const loser = won ? 240 - eyes : eyes;
  let base = 1 + (loser < 90 ? 1 : 0) + (loser < 60 ? 1 : 0) + (loser < 30 ? 1 : 0);
  for (const p of ['re', 'kontra'] as const) {
    const lvl = state.announcements.filter((a) => a.party === p).reduce((m, a) => Math.max(m, levelIndex(a.level)), -1);
    if (lvl >= 0) base += 1 + lvl;
  }
  const solo = state.contract ? isSoloScoring(state.contract) : false;
  if (!solo && ((won && party === 'kontra') || (!won && party === 're'))) base += 1;
  const alone = parties.filter((p) => p === party).length === 1;
  return (won ? 1 : -1) * base * (solo && alone ? 3 : 1);
}

/** Wertet einen fertigen Stich aus: Gewinner, Augen und Sonderpunkte (aus Sicht von `myParty`). */
function scoreTrick(plays: { seat: Seat; card: Card }[], ctx: Ctx, parties: Party[], myParty: Party, trickNo: number, promoted: GameState['schweine']) {
  const opts = { secondDulleBeatsFirst: ctx.secondDulle && !(ctx.dulleExceptLast && trickNo === ctx.totalTricks), promoted };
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
function exactEndgame(
  state: GameState,
  ctx: Ctx,
  deal: Card[][],
  parties: Party[],
  seat: Seat,
  first: Card | null,
  value: (r: { eyes: number; specials: number }) => number,
): number {
  const myParty = parties[seat]!;
  let base = 0;
  for (const t of state.tricks) if (parties[t.winner] === myParty) base += t.eyes;
  const hands = deal.map((h) => h.slice());
  const promoted = state.schweine;
  // Alpha-Beta-Schnitt: gleiches Ergebnis wie volles Minimax, aber viel weniger Knoten.
  const go = (plays: { seat: Seat; card: Card }[], turn: Seat, trickNo: number, mine: number, specials: number, forced: Card | null, alpha = -Infinity, beta = Infinity): number => {
    const hand = hands[turn]!;
    if (hand.length === 0) return value({ eyes: mine, specials });
    let options: Card[];
    if (forced) options = [forced];
    else {
      const legal = legalCards(hand, plays.map((p) => p.card), ctx.scheme);
      options = legal.filter((c, i) => legal.findIndex((d) => d.suit === c.suit && d.rank === c.rank) === i);
    }
    const maximize = parties[turn] === myParty;
    let best = maximize ? -Infinity : Infinity;
    for (const card of options) {
      const idx = hand.findIndex((c) => sameCard(c, card));
      hand.splice(idx, 1);
      const next = [...plays, { seat: turn, card }];
      let v: number;
      if (next.length === 4) {
        const t = scoreTrick(next, ctx, parties, myParty, trickNo, promoted);
        v = go([], t.w, trickNo + 1, mine + t.mine, specials + t.specials, null, alpha, beta);
      } else v = go(next, nextSeat(turn), trickNo, mine, specials, null, alpha, beta);
      hand.splice(idx, 0, card);
      if (maximize) {
        best = Math.max(best, v);
        alpha = Math.max(alpha, best);
      } else {
        best = Math.min(best, v);
        beta = Math.min(beta, best);
      }
      if (alpha >= beta) break;
    }
    return best;
  };
  const plays = (state.currentTrick?.plays ?? []).map((p) => ({ seat: p.seat, card: p.card }));
  return go(plays, first ? seat : state.turn!, state.tricks.length + 1, base, 0, first);
}

/** Spielt mit offenen Karten zu Ende; Augen der Partei von `seat` und Saldo der Sonderpunkte ab jetzt. */
type Chooser = (turn: Seat, legal: Card[], parties: Party[]) => Card | null;

function playoutRaw(state: GameState, ctx: Ctx, deal: Card[][], parties0: Party[], seat: Seat, first: Card | null, chooser?: Chooser, next?: Card[]): { eyes: number; specials: number; party: Party; parties: Party[] } {
  const hands = deal.map((h) => h.slice());
  const promoted = state.schweine;
  // Offene Hochzeit: Wer den ersten passenden Stich macht, wird in der Probe Partner (bis Stich 3).
  let parties = parties0;
  const c = state.contract;
  const pending = c?.type === 'hochzeit' && c.clarifiedAtTrick === null ? c : null;
  const done: { plays: { seat: Seat; card: Card }[]; trickNo: number }[] = [];
  let plays: { seat: Seat; card: Card }[] = (state.currentTrick?.plays ?? []).map((p) => ({ seat: p.seat, card: p.card }));
  let turn: Seat = first ? seat : state.turn!;
  let trickNo = state.tricks.length + 1;
  let forced: Card | null = first;
  // Geplante Karten für die nächsten eigenen Anspiele; schon gelegte werden übersprungen.
  const planned = next?.slice() ?? [];
  const strengthOrder = (c: Card) => {
    const pi = promoted.findIndex((p) => p.suit === c.suit && p.rank === c.rank);
    if (pi >= 0) return 2000 - pi;
    const ti = trumpIndex(c, ctx.scheme);
    return ti >= 0 ? 1000 - ti : eyes(c);
  };
  while (true) {
    const hand = hands[turn]!;
    if (hand.length === 0) break;
    const opts = { secondDulleBeatsFirst: ctx.secondDulle && !(ctx.dulleExceptLast && trickNo === ctx.totalTricks), promoted };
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
      const seek = pending && turn === pending.hochzeiter && plays.length === 0 && trickNo <= 3 && parties === parties0 ? hochzeitLead(legal, pending.finding ?? "erster", ctx, strengthOrder) : null;
      card = (chooser && chooser(turn, legal, parties)) || (seek ?? policy(legal, plays, turn, parties, ctx, opts, strengthOrder, hands, hand.length));
    }
    hand.splice(hand.findIndex((c) => sameCard(c, card)), 1);
    plays.push({ seat: turn, card });
    if (plays.length === 4) {
      const w = plays[trickWinnerIndex(plays.map((p) => p.card), ctx.scheme, opts)]!.seat;
      if (pending && trickNo <= 3 && parties === parties0) {
        const trumpLed = isTrump(plays[0]!.card, ctx.scheme);
        const counts = pending.finding === 'fehl' ? !trumpLed : pending.finding === 'trumpf' ? trumpLed : true;
        if (w !== pending.hochzeiter && counts) parties = SEATS.map((s) => (s === pending.hochzeiter || s === w ? 're' : 'kontra'));
      }
      done.push({ plays, trickNo });
      plays = [];
      turn = w;
      trickNo++;
    } else turn = nextSeat(turn);
  }
  // Abrechnung mit den Parteien, wie sie am Ende feststehen.
  const myParty = parties[seat]!;
  let mineEyes = 0;
  for (const t of state.tricks) if (parties[t.winner] === myParty) mineEyes += t.eyes;
  let specials = 0;
  for (const t of done) {
    const r = scoreTrick(t.plays, ctx, parties, myParty, t.trickNo, promoted);
    mineEyes += r.mine;
    specials += r.specials;
  }
  return { eyes: mineEyes, specials, party: myParty, parties };
}

/** Ausspielen des Hochzeiters, solange der Partner noch gesucht wird: die kleinste passende Karte. */
function hochzeitLead(legal: Card[], finding: string, ctx: Ctx, str: (c: Card) => number): Card | null {
  const fehl = legal.filter((c) => !isTrump(c, ctx.scheme) && str(c) < 2000 - 10);
  const trumps = legal.filter((c) => isTrump(c, ctx.scheme) || str(c) >= 2000 - 10);
  const pool = finding === 'trumpf' ? trumps : fehl.length ? fehl : finding === 'fehl' ? [] : trumps;
  if (!pool.length) return null;
  return pool.reduce((a, b) => (str(b) < str(a) || (str(b) === str(a) && eyes(b) < eyes(a)) ? b : a));
}

function policy(
  legal: Card[],
  plays: { seat: Seat; card: Card }[],
  me: Seat,
  parties: Party[],
  ctx: Ctx,
  opts: { secondDulleBeatsFirst: boolean; promoted: GameState['schweine'] },
  str: (c: Card) => number,
  hands: Card[][],
  left: number,
): Card {
  if (legal.length === 1) return legal[0]!;
  // Was eine Karte beim Abgeben kostet: Augen, dazu Fuchs und Karlchen (soll bis zum Schluss bleiben).
  const careful = ctx.opts.careful;
  const cost = (c: Card) => {
    let v = eyes(c);
    if (!careful) return v;
    if ((ctx.sp.fuchs || ctx.sp.fuchsAmSchwanz) && isKaroAss(c) && isTrump(c, ctx.scheme) && str(c) < 2000 - 10) v += 12;
    if ((ctx.sp.karlchen || ctx.sp.karlchenGefangen) && isKreuzBube(c) && isTrump(c, ctx.scheme) && left > 1) v += 6;
    return v;
  };
  const cheapest = (cs: Card[]) => cs.reduce((a, b) => (cost(b) < cost(a) || (cost(b) === cost(a) && str(b) < str(a)) ? b : a));
  if (plays.length === 0) {
    // Solist: erst die Trümpfe der Gegner ziehen, solange sie welche haben.
    if (ctx.opts.careful && parties.filter((p) => p === parties[me]).length === 1) {
      const trumps = legal.filter((c) => isTrump(c, ctx.scheme) || str(c) >= 2000 - 10);
      const opp = SEATS.filter((s) => s !== me).flatMap((s) => hands[s]!.filter((c) => isTrump(c, ctx.scheme) || str(c) >= 2000 - 10));
      if (trumps.length && opp.length) {
        const top = trumps.reduce((a, b) => (str(b) > str(a) ? b : a));
        // Nur mit dem höchsten Trumpf im Spiel (bei gleichen Karten gewinnt die zuerst gelegte).
        if (opp.every((c) => str(c) < str(top) || (str(c) === str(top) && !(ctx.secondDulle && c.suit === 'herz' && c.rank === '10')))) return top;
      }
    }
    // Sichere Stiche zuerst abholen: Karten, die kein Gegner mehr übernehmen kann (offene Karten).
    if (careful) {
      const opponents = SEATS.filter((s) => s !== me && parties[s] !== parties[me]);
      // Gleichwertig zu legalCards + trickWinnerIndex, aber ohne neue Listen: Wer die Farbe hat, muss bedienen
      // und kann nur mit ihr übernehmen; wer frei ist, sticht eine Fehlkarte mit jedem Trumpf.
      const ps = (c: Card) => playSuit(c, ctx.scheme);
      const beats = (s: Seat, c: Card) => {
        const led = ps(c);
        const h = hands[s]!;
        let follows = false;
        for (const d of h) {
          if (ps(d) !== led) continue;
          follows = true;
          if (trickWinnerIndex([c, d], ctx.scheme, opts) === 1) return true;
        }
        if (follows || led === 'trumpf') return false;
        for (const d of h) if (trickWinnerIndex([c, d], ctx.scheme, opts) === 1) return true;
        return false;
      };
      const sure = legal.filter((c) => opponents.every((s) => !beats(s, c)));
      const isT = (c: Card) => isTrump(c, ctx.scheme) || str(c) >= 2000 - 10;
      const sureSide = sure.filter((c) => !isT(c));
      if (sureSide.length) return sureSide.reduce((a, b) => (eyes(b) > eyes(a) || (eyes(b) === eyes(a) && str(b) < str(a)) ? b : a));
      // Haben die Gegner keine Trümpfe mehr, bleiben die eigenen zum Stechen: erst eine Fehlkarte abgeben.
      const oppHasTrump = opponents.some((s) => hands[s]!.some(isT));
      const side = legal.filter((c) => !isT(c));
      if (!oppHasTrump && side.length) return cheapest(side);
      if (sure.length) return sure.reduce((a, b) => (eyes(b) > eyes(a) || (eyes(b) === eyes(a) && str(b) < str(a)) ? b : a));
    }
    const ace = legal.find((c) => !isTrump(c, ctx.scheme) && c.rank === 'A');
    if (ace) return ace;
    return cheapest(legal);
  }
  const cards = plays.map((p) => p.card);
  const wi = trickWinnerIndex(cards, ctx.scheme, opts);
  const partnerWins = parties[plays[wi]!.seat] === parties[me];
  // Sicher: kein Gegner, der nach mir spielt, kann den Stich noch übernehmen (offene Karten).
  const safe = () => {
    let s = me;
    for (let i = plays.length + 1; i < 4; i++) {
      s = nextSeat(s);
      if (parties[s] === parties[me]) continue;
      const theirs = legalCards(hands[s]!, cards, ctx.scheme);
      if (theirs.some((c) => trickWinnerIndex([...cards, c], ctx.scheme, opts) === cards.length)) return false;
    }
    return true;
  };
  if (partnerWins && (!careful || safe())) {
    return legal.reduce((a, b) => {
      const va = eyes(a) - (str(a) >= 996 ? 20 : 0);
      const vb = eyes(b) - (str(b) >= 996 ? 20 : 0);
      return vb > va ? b : a;
    });
  }
  const winners = legal.filter((c) => trickWinnerIndex([...cards, c], ctx.scheme, opts) === cards.length);
  const sf = ctx.opts.smartFollow ?? 0;
  if (sf > 0 && winners.length && plays.length < 3) {
    const holds = (c: Card) => {
      const now = [...cards, c];
      let s = me;
      for (let i = plays.length + 1; i < 4; i++) {
        s = nextSeat(s);
        if (parties[s] === parties[me]) continue;
        if (legalCards(hands[s]!, now, ctx.scheme).some((d) => trickWinnerIndex([...now, d], ctx.scheme, opts) === now.length)) return false;
      }
      return true;
    };
    const sure = winners.filter(holds);
    if (sure.length) return sure.reduce((a, b) => (str(b) < str(a) || (str(b) === str(a) && cost(b) < cost(a)) ? b : a));
    if (sf >= 2 && !partnerWins && cards.reduce((n, c) => n + eyes(c), 0) < 10) return cheapest(legal);
  }
  if (winners.length && !partnerWins) return winners.reduce((a, b) => (str(b) < str(a) || (str(b) === str(a) && cost(b) < cost(a)) ? b : a));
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
 */
export function gameEstimate(state: GameState, seat: Seat, choice: SoloKind | 'gesund' | 'hochzeit', samples: number, rng: () => number, known?: readonly (readonly Card[])[]): { win: number; eyes: number; pts: number } {
  const mine = state.hands[seat]!;
  const unseen = createDeck(state.config.rules.withNines).filter((c) => !mine.some((m) => sameCard(m, c)));
  let wins = 0;
  let eyesSum = 0;
  let ptsSum = 0;
  let used = 0;
  for (let i = 0; i < samples; i++) {
    const pool = shuffle(unseen.slice(), rng);
    // Gott: mit den echten Händen (dann genügt ein Durchlauf).
    const hands = known ? known.map((h) => h.slice()) : SEATS.map((s) => (s === seat ? mine.slice() : pool.splice(0, state.hands[s]!.length)));
    let g = createGame({ ...state.config, forcedSoloist: null }, hands);
    try {
      while (g.phase === 'reservations') {
        const t = g.turn!;
        const own = choice === 'hochzeit' ? ({ type: 'hochzeit' } as const) : choice !== 'gesund' ? ({ type: 'solo', kind: choice } as const) : null;
        const r = t === seat && own ? own : (legalReservations(g, t).find((x) => x.type === 'gesund') ?? null);
        if (!r) throw new Error('kein gesund');
        g = applyAction(g, { type: 'declare', seat: t, reservation: r });
      }
    } catch {
      continue;
    }
    if (g.phase !== 'playing' || !g.contract) continue;
    if (choice !== 'gesund' && choice !== 'hochzeit' && (g.contract.type !== 'solo' || g.contract.soloist !== seat)) continue;
    const parties = SEATS.map((s) => g.parties[s] ?? 'kontra') as Party[];
    const ctx = context(g, seat, { special: 0, careful: true });
    const r = playoutRaw(g, ctx, g.hands.map((h) => h.slice()), parties, seat, null);
    // Bei der Hochzeit stehen die Parteien erst nach dem Klärungsstich fest.
    const my = r.parties[seat]!;
    const alone = r.parties.filter((p) => p === my).length === 1;
    const won = r.eyes >= (my === 're' ? 121 : 120);
    const loserEyes = won ? 240 - r.eyes : r.eyes;
    const solo = g.contract.type === 'hochzeit' ? alone : isSoloScoring(g.contract);
    let base = 1 + (loserEyes < 90 ? 1 : 0) + (loserEyes < 60 ? 1 : 0) + (loserEyes < 30 ? 1 : 0);
    if (!solo && ((won && my === 'kontra') || (!won && my === 're'))) base += 1; // gegen die Alten
    const pts = (won ? 1 : -1) * base * (solo && alone ? 3 : 1);
    used++;
    eyesSum += r.eyes;
    ptsSum += pts;
    if (won) wins++;
  }
  return used ? { win: wins / used, eyes: eyesSum / used, pts: ptsSum / used } : { win: 0, eyes: 0, pts: 0 };
}

/**
 * Wert eines Spielstands mit offenen Karten aus Sicht von `seat`, einmal zu Ende gespielt: Augen der eigenen
 * Partei plus Zuschläge für Gewinn und Sonderpunkte, im selben Maß wie `pimcScores`.
 */
export function openPlayoutValue(state: GameState, seat: Seat, opts: PimcOptions = DEFAULT_PIMC): number {
  return playout(state, context(state, seat, opts), state.hands.map((h) => h.slice()), state.parties as Party[], seat, null);
}

/** Nur für Auswertungen: spielt ein Spiel mit offenen Karten zu Ende; Augen der Partei von `seat`. */
export function openPlayoutEyes(state: GameState, seat: Seat, careful = true): number {
  const ctx = context(state, seat, { special: 0, careful });
  return playoutRaw(state, ctx, state.hands.map((h) => h.slice()), state.parties as Party[], seat, null).eyes;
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
  const ctx = context(state, seat, { special: 0, careful: true, inference });
  let wins = 0;
  let wsum = 0;
  const goals = { re: goalEyes(state, 're'), kontra: goalEyes(state, 'kontra') };
  let used = 0;
  for (let i = 0; i < maxTries && used < samples; i++) {
    const deal = sampleHands(state, seat, ctx, rng);
    if (!deal || (accept && !accept(deal))) continue;
    const parties = partiesFor(state, deal);
    const world = withSampledSchweine(state, seat, deal);
    const w = inference < 1 ? inferenceWeight(world, ctx, deal, parties, seat) : 1;
    const r = playoutRaw(world, ctx, deal, parties, seat, null);
    used++;
    wsum += w;
    if (r.eyes >= goals[r.party]) wins += w;
  }
  if (used < Math.min(samples, 8) || wsum <= 0) return null;
  return wins / wsum;
}

/** Aus Sicht von `seat`: Augen der eigenen Partei am Spielende in passend verteilten Probespielen. */
export function partyEyesSamples(state: GameState, seat: Seat, samples: number, rng: () => number): number[] | null {
  const ctx = context(state, seat, { special: 0, careful: true });
  const out: number[] = [];
  for (let i = 0; i < samples * 3 && out.length < samples; i++) {
    const deal = sampleHands(state, seat, ctx, rng);
    if (!deal) continue;
    const parties = partiesFor(state, deal);
    out.push(playoutRaw(withSampledSchweine(state, seat, deal), ctx, deal, parties, seat, null).eyes);
  }
  return out.length ? out : null;
}

/** Für Analysen: eine zum Tischwissen von `seat` passende Verteilung der unbekannten Karten. */
export function sampleDeal(state: GameState, seat: Seat, rng: () => number): Card[][] | null {
  return sampleHands(state, seat, context(state, seat, DEFAULT_PIMC), rng);
}
