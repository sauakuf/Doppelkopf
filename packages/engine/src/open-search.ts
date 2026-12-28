import { type Card, RANKS, SUITS, eyes, sameFace } from './cards.js';
import { type SoloKind, isKaroAss, isKreuzBube, trumpIndex, trumpOrder } from './rules.js';
import type { HochzeitFinding, Play, Schwein, Seat } from './types.js';

/**
 * Baumsuche mit offenen Karten für die Stufe Gott (ohne „Bonn spezial“). Sie spielt nach denselben Regeln wie die
 * Probespiele in pimc.ts (`policy`, `counterCard`, `Slips`), rechnet aber mit Nummern statt Objekten. So passen
 * ein Vielfaches an Durchläufen in dieselbe Zeit.
 */
export interface OpenSearch {
  scheme: SoloKind;
  promoted: readonly Schwein[];
  hands: readonly (readonly Card[])[];
  /** Gehört der Sitz zu Re? Bei ungeklärter Hochzeit nur der Hochzeiter. */
  re: readonly boolean[];
  /** Ungeklärte Hochzeit: Der Klärungsstich legt die Parteien erst in der Suche fest. */
  pending?: { hochzeiter: Seat; finding: HochzeitFinding };
  plays: readonly Play[];
  seat: Seat;
  trickNo: number;
  totalTricks: number;
  secondDulle: boolean;
  dulleExceptLast: boolean;
  sp: { doppelkopf: boolean; fuchs: boolean; karlchen: boolean; karlchenGefangen: boolean; fuchsAmSchwanz: boolean };
  /** Augen je Sitz aus fertigen Stichen. */
  won: readonly number[];
  /** Wert am Ende: Augen der eigenen Partei, Saldo ihrer Sonderpunkte ab jetzt und ob sie Re ist. */
  value: (eyes: number, specials: number, re: boolean) => number;
  /** So oft irgendeine erlaubte Karte, sonst so oft das Gegenspiel mit Blick auf den ganzen Stich. */
  chance: number;
  strong: number;
  /**
   * Je Sitz: So oft spielt er als Partner nur mit dem, was er am Tisch sehen kann (`blindCard`), statt sich seine Karte im
   * Baum mit Blick in alle Hände auszusuchen. Sonst fände er immer die eine Karte, mit der der Plan aufgeht.
   */
  blind?: readonly number[];
  /** Durchläufe je Kandidat im Schnitt und Tiefe des Baums in Karten. */
  iters: number;
  depth: number;
  rng: () => number;
}

/** Gewicht der Erkundung (UCB); die Werte sind durch `SCALE` geteilt. */
const EXPLORE = 0.7;
const SCALE = 100;
/** Beide Parteien zusammen haben etwa diesen Wert (240 Augen und 40 für den Sieg); den Rest bekommt die andere. */
const BOTH = 2.8;
/** Aufschlag in Augen für einen sicher verschenkten Fuchs. */
const GIVEN_FUCHS = 1.5;
/** Bis zu diesem Stich findet der Hochzeiter einen Partner. */
const FINDING_TRICKS = 3;
const SIDE = ['9', 'B', 'D', 'K', '10', 'A'];
const FACES = SUITS.length * RANKS.length;
/** Stärke, ab der das Schmieren eine Karte schont (Dulle und Damen). */
const HIGH = 996;

/** Mittelwert je Kandidat (−∞, wenn er früh ausschied). */
export function openSearch(g: OpenSearch, candidates: readonly Card[]): number[] {
  const all = [...g.hands.flat(), ...g.plays.map((p) => p.card)];
  const n = all.length;
  const suit = new Int8Array(n);
  const pow = new Int16Array(n);
  const pts = new Int8Array(n);
  const face = new Int8Array(n);
  const fuchs = new Uint8Array(n);
  const karl = new Uint8Array(n);
  const dulle = new Uint8Array(n);
  /** Aufschlag beim Abgeben (Fuchs, Karlchen) und Verschwendung hoher Trümpfe im Gegenspiel. */
  const fuchsCost = new Int8Array(n);
  const karlCost = new Int8Array(n);
  const waste = new Int8Array(n);
  const order = Math.max(1, trumpOrder(g.scheme).length);
  const { sp } = g;
  all.forEach((c, i) => {
    const pi = g.promoted.findIndex((p) => sameFace(p, c));
    const ti = trumpIndex(c, g.scheme);
    suit[i] = ti >= 0 || pi >= 0 ? 0 : 1 + SUITS.indexOf(c.suit);
    pow[i] = pi >= 0 ? 2000 - pi : ti >= 0 ? 1000 - ti : SIDE.indexOf(c.rank);
    pts[i] = eyes(c);
    face[i] = SUITS.indexOf(c.suit) * RANKS.length + RANKS.indexOf(c.rank);
    fuchs[i] = isKaroAss(c) ? 1 : 0;
    karl[i] = isKreuzBube(c) ? 1 : 0;
    dulle[i] = pi < 0 && ti === 0 && c.suit === 'herz' && c.rank === '10' ? 1 : 0;
    fuchsCost[i] = (sp.fuchs || sp.fuchsAmSchwanz) && fuchs[i] && ti >= 0 && pi < 0 ? 12 : 0;
    karlCost[i] = (sp.karlchen || sp.karlchenGefangen) && karl[i] && ti >= 0 ? 6 : 0;
    waste[i] = ti < 0 ? 0 : ti < order * 0.3 ? 10 : ti < order * 0.6 ? 4 : 0;
  });
  const re0 = g.re.map((m) => (m ? 1 : 0));
  const re = Int8Array.from(re0);
  const { pending } = g;
  /** Noch ungeklärte Hochzeit im laufenden Durchlauf. */
  let open = false;
  const rng = g.rng;

  // Spielstand eines Durchlaufs: je Sitz zwölf Plätze.
  const hand = new Int8Array(48);
  const size = new Int8Array(4);
  const hand0 = new Int8Array(48);
  const size0 = new Int8Array(4);
  let id = 0;
  g.hands.forEach((h, s) => {
    size0[s] = h.length;
    h.forEach((_, k) => (hand0[s * 12 + k] = id++));
  });
  const table = new Int8Array(4);
  const table0 = g.plays.map((_, i) => id + i);
  const starter = ((g.seat - g.plays.length + 4) % 4) as Seat;
  let count = 0;
  let lead = 0;
  let trickNo = 0;
  const won = new Int16Array(4);
  /** Saldo der Sonderpunkte aus Sicht von Re. */
  let specials = 0;
  /** Stiche vor der Klärung der Hochzeit: Ihre Sonderpunkte hängen davon ab, wer Partner wird. */
  const waiting: { cards: Int8Array; lead: number; winner: number }[] = [];
  /** Platz der bisher besten Karte im Stich. */
  let win = 0;
  const legal = new Int8Array(12);
  let legals = 0;

  const beats = (c: number, best: number, led: number): boolean => {
    if (suit[c] !== 0 && suit[c] !== led) return false;
    const sb = suit[best]!;
    if (suit[c] === 0 && sb !== 0) return true;
    if (sb === 0 && suit[c] !== 0) return false;
    return pow[c]! > pow[best]! || (pow[c] === pow[best] && dulle[c] === 1 && g.secondDulle && !(g.dulleExceptLast && trickNo === g.totalTricks));
  };

  const findLegal = (s: number): void => {
    legals = 0;
    const from = s * 12;
    const to = from + size[s]!;
    if (count > 0) {
      const led = suit[table[0]!]!;
      for (let i = from; i < to; i++) if (suit[hand[i]!] === led) legal[legals++] = hand[i]!;
    }
    if (legals === 0) for (let i = from; i < to; i++) legal[legals++] = hand[i]!;
  };

  /** Ein Stich mit dieser Anspielkarte klärt die Hochzeit, wenn ihn ein anderer gewinnt. */
  const counts = () => pending!.finding === 'erster' || (pending!.finding === 'trumpf') === (suit[table[0]!] === 0);

  /** Re sind der Hochzeiter und `partner` (−1: keiner). */
  const provisional = (partner: number): void => {
    re.set(re0);
    if (partner >= 0) re[partner] = 1;
  };

  const special = (cards: Int8Array, leader: number, w: number): void => {
    const own = re[w]!;
    const sign = own ? 1 : -1;
    const end = trickNo === g.totalTricks;
    let e = 0;
    for (let k = 0; k < 4; k++) {
      const x = cards[k]!;
      e += pts[x]!;
      if (end && sp.karlchen && karl[x] && (leader + k) % 4 === w) specials += sign;
      if (re[(leader + k) % 4] === own) continue;
      if (fuchs[x]) specials += end && sp.fuchsAmSchwanz ? 2 * sign : sp.fuchs ? sign : 0;
      if (end && sp.karlchenGefangen && karl[x]) specials += sign;
    }
    if (sp.doppelkopf && e >= 40) specials += sign;
  };

  /** Legt die Karte und rechnet einen vollen Stich ab. */
  const lay = (s: number, c: number): void => {
    const from = s * 12;
    const last = from + --size[s]!;
    let i = from;
    while (hand[i] !== c) i++;
    for (; i < last; i++) hand[i] = hand[i + 1]!;
    table[count] = c;
    if (count === 0) win = 0;
    else if (beats(c, table[win]!, suit[table[0]!]!)) win = count;
    if (++count < 4) return;
    const w = (lead + win) % 4;
    for (let k = 0; k < 4; k++) won[w]! += pts[table[k]!]!;
    if (open) {
      const finds = w !== pending!.hochzeiter && counts();
      if (finds || trickNo === FINDING_TRICKS) {
        open = false;
        provisional(finds ? w : -1);
        for (const t of waiting) special(t.cards, t.lead, t.winner);
        waiting.length = 0;
      }
    }
    if (open) waiting.push({ cards: table.slice(), lead, winner: w });
    else special(table, lead, w);
    lead = w;
    count = 0;
    trickNo++;
  };

  /** Kann Sitz `s` die Karte `best` (Farbe `led`) mit einer erlaubten Karte übernehmen? */
  const canBeat = (s: number, best: number, led: number): boolean => {
    let follows = false;
    let over = false;
    for (let i = s * 12, to = i + size[s]!; i < to; i++) {
      const d = hand[i]!;
      if (suit[d] === led) {
        if (!follows) over = false;
        follows = true;
        if (beats(d, best, led)) return true;
      } else if (!follows && !over && beats(d, best, led)) over = true;
    }
    return !follows && over;
  };

  const cost = (c: number, left: number) => pts[c]! + fuchsCost[c]! + (left > 1 ? karlCost[c]! : 0);
  const cheapest = (left: number): number => {
    let a = legal[0]!;
    for (let i = 1; i < legals; i++) {
      const b = legal[i]!;
      const d = cost(b, left) - cost(a, left);
      if (d < 0 || (d === 0 && pow[b]! < pow[a]!)) a = b;
    }
    return a;
  };

  /** Wie `counterCard`: Danach legen alle Übrigen das Höchste, was noch übernimmt. */
  const counter = (s: number): number => {
    let before = (3 - count) * 4 + 3;
    for (let k = 0; k < count; k++) before += pts[table[k]!]!;
    const led = suit[table[0]!]!;
    let best = legal[0]!;
    let bestValue = -Infinity;
    for (let i = 0; i < legals; i++) {
      const c = legal[i]!;
      let top = table[win]!;
      let winner = (lead + win) % 4;
      if (beats(c, top, led)) {
        top = c;
        winner = s;
      }
      let partners = 0;
      for (let k = count + 1; k < 4; k++) {
        const t = (lead + k) % 4;
        if (re[t] === re[s]) partners++;
        let follows = false;
        const from = t * 12;
        const to = from + size[t]!;
        for (let j = from; j < to && !follows; j++) follows = suit[hand[j]!] === led;
        for (let j = from; j < to; j++) {
          const d = hand[j]!;
          if ((follows && suit[d] !== led) || !beats(d, top, led)) continue;
          top = d;
          winner = t;
        }
      }
      const pot = before + pts[c]!;
      const value = (re[winner] === re[s] ? pot + partners * 6 : -pot) - waste[c]! - pow[c]! / 1e5;
      if (value > bestValue) {
        bestValue = value;
        best = c;
      }
    }
    return best;
  };

  const isAlone = (s: number) => {
    let n = 0;
    for (let t = 0; t < 4; t++) if (re[t] === re[s]) n++;
    return n === 1;
  };

  /** Ausspielen nach der Faustregel aus `policy`. */
  const leadCard = (s: number, left: number): number => {
    let oppTrump = 0;
    for (let t = 0; t < 4; t++) if (re[t] !== re[s]) for (let j = t * 12, to = j + size[t]!; j < to; j++) if (suit[hand[j]!] === 0) oppTrump = Math.max(oppTrump, pow[hand[j]!]!);
    if (oppTrump && isAlone(s)) {
      let top = -1;
      for (let i = 0; i < legals; i++) if (suit[legal[i]!] === 0 && (top < 0 || pow[legal[i]!]! > pow[top]!)) top = legal[i]!;
      if (top >= 0 && (oppTrump < pow[top]! || (oppTrump === pow[top] && !(g.secondDulle && dulle[top])))) return top;
    }
    // Sichere Stiche zuerst: die fetteste sichere Fehlkarte, sonst der fetteste sichere Trumpf.
    let side = -1;
    let trump = -1;
    let ace = -1;
    let sides = 0;
    for (let i = 0; i < legals; i++) {
      const c = legal[i]!;
      const isT = suit[c] === 0;
      if (!isT) {
        sides++;
        if (ace < 0 && pts[c] === 11) ace = c;
      }
      const now = isT ? trump : side;
      if (now >= 0 && (pts[c]! < pts[now]! || (pts[c] === pts[now] && pow[c]! >= pow[now]!))) continue;
      let sure = true;
      for (let t = 0; t < 4 && sure; t++) if (re[t] !== re[s] && canBeat(t, c, suit[c]!)) sure = false;
      if (!sure) continue;
      if (isT) trump = c;
      else side = c;
    }
    if (side >= 0) return side;
    if (!oppTrump && sides) {
      let k = 0;
      for (let i = 0; i < legals; i++) if (suit[legal[i]!] !== 0) legal[k++] = legal[i]!;
      legals = k;
      return cheapest(left);
    }
    if (trump >= 0) return trump;
    return ace >= 0 ? ace : cheapest(left);
  };

  /** Karte im Probespiel; `legal` ist gefüllt. */
  const policy = (s: number): number => {
    if (legals === 1) return legal[0]!;
    if (rng() < g.chance) return legal[Math.floor(rng() * legals)]!;
    const left = size[s]!;
    // Vor der Klärung gilt als Partner des Hochzeiters, wer den laufenden Stich gerade gewinnt.
    if (open) provisional(count > 0 && counts() && (lead + win) % 4 !== pending!.hochzeiter ? (lead + win) % 4 : -1);
    if (count === 0) return leadCard(s, left);
    if (rng() < g.strong) return counter(s);
    const led = suit[table[0]!]!;
    const top = table[win]!;
    if (re[(lead + win) % 4] === re[s]) {
      let safe = true;
      for (let k = count + 1; k < 4 && safe; k++) {
        const t = (lead + k) % 4;
        if (re[t] !== re[s] && canBeat(t, top, led)) safe = false;
      }
      if (!safe) return cheapest(left);
      let a = legal[0]!;
      const fat = (c: number) => pts[c]! - (pow[c]! >= HIGH && suit[c] === 0 ? 20 : 0);
      for (let i = 1; i < legals; i++) if (fat(legal[i]!) > fat(a)) a = legal[i]!;
      return a;
    }
    let low = -1;
    for (let i = 0; i < legals; i++) {
      const c = legal[i]!;
      if (beats(c, top, led) && (low < 0 || pow[c]! < pow[low]! || (pow[c] === pow[low] && cost(c, left) < cost(low, left)))) low = c;
    }
    return low >= 0 ? low : cheapest(left);
  };

  /** Kann noch jemand außer `s` die Karte `best` übernehmen, soweit `s` das wissen kann? Er kennt nur seine Hand und den Tisch. */
  const mayBeBeaten = (s: number, best: number, led: number): boolean => {
    for (let t = 0; t < 4; t++) if (t !== s) for (let i = t * 12, to = i + size[t]!; i < to; i++) if (beats(hand[i]!, best, led)) return true;
    return false;
  };

  /** Karte eines Partners, der die fremden Hände nicht kennt; `legal` ist gefüllt. */
  const blindCard = (s: number): number => {
    if (legals === 1) return legal[0]!;
    if (rng() < g.chance) return legal[Math.floor(rng() * legals)]!;
    const left = size[s]!;
    if (count === 0) {
      let sure = -1;
      let ace = -1;
      for (let i = 0; i < legals; i++) {
        const c = legal[i]!;
        if (suit[c] !== 0 && pts[c] === 11) ace = c;
        if (!mayBeBeaten(s, c, suit[c]!) && (sure < 0 || pts[c]! > pts[sure]!)) sure = c;
      }
      return ace >= 0 ? ace : sure >= 0 ? sure : cheapest(left);
    }
    const led = suit[table[0]!]!;
    const top = table[win]!;
    let foes = 0;
    for (let k = count + 1; k < 4; k++) if (re[(lead + k) % 4] !== re[s]) foes++;
    if (re[(lead + win) % 4] === re[s]) {
      if (foes && mayBeBeaten(s, top, led)) return cheapest(left);
      let a = legal[0]!;
      const fat = (c: number) => pts[c]! - (pow[c]! >= HIGH && suit[c] === 0 ? 20 : 0);
      for (let i = 1; i < legals; i++) if (fat(legal[i]!) > fat(a)) a = legal[i]!;
      return a;
    }
    let low = -1;
    for (let i = 0; i < legals; i++) {
      const c = legal[i]!;
      if (beats(c, top, led) && (low < 0 || pow[c]! < pow[low]! || (pow[c] === pow[low] && cost(c, left) < cost(low, left)))) low = c;
    }
    return low >= 0 ? low : cheapest(left);
  };
  const isBlind = (s: number) => !!g.blind?.[s] && s !== g.seat && re[s] === re[g.seat] && rng() < g.blind[s]!;

  // Knoten des Baums: Besuche, Summe der Werte; Kinder je Kartenbild.
  const kids: Int32Array[] = [];
  const visits: number[] = [];
  const sums: number[] = [];
  const newNode = (): number => {
    kids.push(NO_KIDS);
    visits.push(0);
    sums.push(0);
    return visits.length - 1;
  };
  const cardOf = new Map<Card, number>();
  g.hands[g.seat]!.forEach((c, k) => cardOf.set(c, hand0[g.seat * 12 + k]!));
  const firsts = candidates.map((c) => cardOf.get(c)!);
  const roots = candidates.map(newNode);
  const path = new Int32Array(64);
  /** Wer den Zug zu diesem Knoten machte: Aus seiner Sicht zählen die Werte darin. */
  const actor = new Int8Array(64);

  /** Stellt die Ausgangslage her und legt den Kandidaten. */
  const begin = (k: number): void => {
    hand.set(hand0);
    size.set(size0);
    trickNo = g.trickNo;
    won.set(g.won);
    re.set(re0);
    open = !!pending;
    waiting.length = 0;
    specials = 0;
    lead = starter;
    count = 0;
    win = 0;
    for (const c of table0) {
      table[count] = c;
      if (count > 0 && beats(c, table[win]!, suit[table[0]!]!)) win = count;
      count++;
    }
    lay(g.seat, firsts[k]!);
  };

  // Ein Fuchs, der als letzte Karte sicher zum Gegner geht, kostet eine Kleinigkeit extra: Ist er in der Rechnung ohnehin
  // verloren, hebt ihn Gott trotzdem auf, denn Menschen machen mehr Fehler als die Probespiele.
  const malus = candidates.map((_, k) => {
    begin(k);
    return g.plays.length === 3 && fuchsCost[firsts[k]!]! > 0 && re[lead] !== re[g.seat] ? GIVEN_FUCHS / SCALE : 0;
  });

  const run = (k: number): void => {
    begin(k);
    let node = roots[k]!;
    let length = 0;
    actor[length] = g.seat;
    path[length++] = node;
    let ply = 1;
    let inTree = true;
    while (true) {
      const s = (lead + count) % 4;
      if (size[s] === 0) break;
      findLegal(s);
      let c: number;
      if (inTree && ply < g.depth) {
        if (kids[node] === NO_KIDS) kids[node] = new Int32Array(FACES).fill(-1);
        const row = kids[node]!;
        c = -1;
        for (let i = 0; i < legals && c < 0; i++) if (row[face[legal[i]!]!] === -1) c = legal[i]!;
        if (c < 0 && isBlind(s)) c = blindCard(s);
        else if (c >= 0) {
          row[face[c]!] = newNode();
          inTree = false;
        } else {
          let bestV = -Infinity;
          for (let i = 0; i < legals; i++) {
            const kid = row[face[legal[i]!]!]!;
            const v = sums[kid]! / visits[kid]! + EXPLORE * Math.sqrt(Math.log(visits[node]!) / visits[kid]!);
            if (v > bestV) {
              bestV = v;
              c = legal[i]!;
            }
          }
        }
        node = row[face[c]!]!;
        actor[length] = s;
        path[length++] = node;
        ply++;
      } else c = isBlind(s) ? blindCard(s) : policy(s);
      lay(s, c);
    }
    const own = re[g.seat]!;
    let sum = 0;
    for (let t = 0; t < 4; t++) if (re[t] === own) sum += won[t]!;
    const v = g.value(sum, own ? specials : -specials, own === 1) / SCALE;
    for (let i = 0; i < length; i++) {
      visits[path[i]!]!++;
      sums[path[i]!]! += re[actor[i]!] === own ? v : BOTH - v;
    }
  };

  // Erst alle Karten mit wenigen Durchläufen, dann in jeder Runde nur noch die bessere Hälfte mit doppelt so vielen:
  // So bekommen die Karten, um die es geht, die meiste Rechenzeit. Zusammen sind es `iters` je Karte.
  const means = candidates.map(() => -Infinity);
  const rounds = Math.max(1, Math.ceil(Math.log2(candidates.length)));
  let left = candidates.map((_, k) => k);
  for (let round = 0; round < rounds; round++) {
    const runs = Math.ceil((g.iters * candidates.length) / rounds / left.length);
    for (const k of left) {
      for (let i = 0; i < runs; i++) run(k);
      means[k] = sums[roots[k]!]! / visits[roots[k]!]! - malus[k]!;
    }
    left.sort((a, b) => means[b]! - means[a]!);
    const keep = Math.max(1, Math.ceil(left.length / 2));
    if (round < rounds - 1) for (const k of left.splice(keep)) means[k] = -Infinity;
  }
  return means.map((m) => m * SCALE);
}

const NO_KIDS = new Int32Array(0);
