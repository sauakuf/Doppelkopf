/**
 * Lerndaten für `skat-net.ts` erzeugen: zufällige Blätter, ein halbwegs sinnvoller Plan mit etwas Streuung
 * (damit auch schlechte Pläne vorkommen), dann von Computern ausgespielt.
 *
 *   npx esbuild bench/eval-data.ts --bundle --platform=node --format=esm --outfile=/tmp/data.mjs
 *   node /tmp/data.mjs spiele 1 600 /tmp/spiele-1.txt     (Art, Startzahl, Sekunden, Datei)
 *   node /tmp/data.mjs null   2 300 /tmp/spiele-2.txt     nur Nullspiele (selten, brauchen eigene Daten)
 *   python3 bench/eval-train.py netz '/tmp/spiele-*.txt' /tmp/netz.json src/skat-net.ts
 *   node /tmp/data.mjs reizen 3 100 /tmp/reizen-1.txt     erst mit den neuen Netzen bauen, siehe `forecast`
 *   python3 bench/eval-train.py reiznetz '/tmp/reizen-*.txt' /tmp/netz.json src/skat-net.ts
 *
 * Zeilen „spiele“: Spielart, Platz, zehn Karten, zwei gedrückte, Augen und Stiche des Alleinspielers.
 * Zeilen „reizen“: Platz, zehn Karten, erwartete Punkte je Reizwert aus `BID_POINTS`.
 */
import { appendFileSync } from 'node:fs';
import { type Card, type GameState, ISKO_RULES, SUITS, applyAction, cardId, createGame, createRng, dealCards, defaultConfig, eyes, gameStrength, legalPlays, nullRisks, sameCard, skatPimcScores } from '../src/index.js';
import { BID_POINTS, type SoloKind, forecast, plansFor, winChance } from '../src/skat-eval.js';
import { PRO, proCard } from '../src/skat-pro.js';
import { cardKey } from '../src/skat-solver.js';

const [mode, seedText, seconds, file] = process.argv.slice(2) as [string, string, string, string];
const seed = Number(seedText);
const rng = createRng(seed * 1_000_003 + 17);
const end = Date.now() + Number(seconds) * 1000;
const stakes = { bid: 18, scoring: 'seeger-fabian' as const, bockFactor: 1 };
// Nullspiele laufen mit einem sparsamen `profi`, ohne Rückschlüsse.
Object.assign(PRO, { pool: 1, rolls: 8, rollS: 0.05, rollD: 0.05, min: 5, cap: 8000, nodes: 40_000 });

function playOut(start: GameState): GameState {
  let s = start;
  while (s.phase !== 'finished') {
    const seat = s.turn!;
    const legal = legalPlays(s);
    let card = legal[0]!;
    if (legal.length > 1) {
      if (s.kind === 'null') card = proCard(s, seat, rng);
      else {
        const late = s.tricks.length >= 3;
        card = skatPimcScores(s, seat, late ? 10 : 16, rng, late).reduce((a, b) => (b.score > a.score + 1e-6 || (Math.abs(b.score - a.score) <= 1e-6 && eyes(b.card) < eyes(a.card)) ? b : a)).card;
      }
    }
    s = applyAction(s, { type: 'play', seat, card: cardId(card) });
  }
  return s;
}

/** Zwei Karten nach Faustregel mit viel Streuung. */
function roughDiscard(all: Card[], kind: SoloKind): Card[] {
  const cost = (c: Card) => {
    if (c.rank === 'B' || c.suit === kind) return 200 - (c.rank === 'B' ? 0 : eyes(c));
    const suit = all.filter((d) => d.suit === c.suit && d.rank !== 'B');
    const ace = suit.some((d) => d.rank === 'A');
    if (c.rank === 'A') return 60;
    if (c.rank === '10') return ace ? 40 : suit.length <= 2 ? 0 : 12;
    return 10 + suit.length * 4 + (ace ? 12 : 0) - eyes(c) * 2;
  };
  const noisy = all.map((c) => ({ c, x: cost(c) + rng() * (rng() < 0.4 ? 45 : 12) })).sort((a, b) => a.x - b.x);
  return [noisy[0]!.c, noisy[1]!.c];
}

const NULL_ORDER = ['7', '8', '9', '10', 'B', 'D', 'K', 'A'];
function roughNull(all: Card[]): Card[] | null {
  let best: { d: Card[]; x: number; raw: number } | null = null;
  for (let i = 0; i < 12; i++) {
    for (let j = i + 1; j < 12; j++) {
      const risks = nullRisks(all.filter((_, k) => k !== i && k !== j));
      const raw = risks.length * 10 + risks.reduce((n, c) => n + NULL_ORDER.indexOf(c.rank), 0);
      const x = raw + rng() * (rng() < 0.5 ? 8 : 40);
      if (!best || x < best.x) best = { d: [all[i]!, all[j]!], x, raw };
    }
  }
  return best!.raw > 42 && rng() < 0.8 ? null : best!.d;
}

function plan(all: Card[], pos: number): { kind: SoloKind; discard: Card[] } | null {
  const r = rng();
  if (r < (mode === 'null' ? 0.6 : 0.45)) {
    // Was die bisherigen Netze spielen würden: So lernt das neue gerade dort, wo das alte sich irrt.
    const best = plansFor(all, pos, stakes, mode === 'null' ? ['null'] : undefined).map((p) => ({ p, x: p.ev + (rng() - 0.5) * 50 })).sort((a, b) => b.x - a.x)[0]!.p;
    const w = winChance(best.p);
    return (w < 0.15 || (w > 0.96 && mode !== 'null')) && rng() < 0.8 ? null : best;
  }
  if (mode === 'null' || r < 0.62) {
    const discard = roughNull(all);
    return discard && { kind: 'null', discard };
  }
  const best = [...SUITS, 'grand' as const].map((kind) => ({ kind, x: gameStrength(all, kind) + (kind === 'grand' ? 2.1 : 0) + rng() * 1.6 })).sort((a, b) => b.x - a.x)[0]!;
  if ((best.x < 6.4 && rng() < 0.93) || (best.x > 10 && rng() < 0.6)) return null;
  return { kind: best.kind, discard: roughDiscard(all, best.kind) };
}

let lines: string[] = [];
const flush = () => {
  if (lines.length) appendFileSync(file, `${lines.join('\n')}\n`);
  lines = [];
};
for (let k = 0; Date.now() < end; k++) {
  const { hands, skat } = dealCards(seed * 10_000_000 + k);
  const pos = k % 3;
  if (mode === 'reizen') {
    const f = forecast(hands[0]!, pos, stakes, rng, 24);
    lines.push([pos, hands[0]!.map(cardKey).join(','), ...BID_POINTS.map((b) => Math.max(f.withSkat(b).ev, f.handGame(b).ev).toFixed(1))].join(' '));
  } else {
    const all = [...hands[0]!, ...skat];
    const p = plan(all, pos);
    if (!p) continue;
    // Sitz 0 spielt allein; der Geber sitzt so, dass `pos` stimmt.
    const dealer = (2 - pos + 3) % 3;
    const s = createGame(defaultConfig(dealer, ISKO_RULES), hands, skat);
    const leader = (dealer + 1) % 3;
    Object.assign(s, {
      skat: [], discarded: p.discard, soloist: 0, pickedUp: true, bid: 18, kind: p.kind, phase: 'playing', turn: leader, currentTrick: { leader, plays: [] },
      declaration: { kind: p.kind, hand: false, schneider: false, schwarz: false, ouvert: false },
    });
    s.hands[0] = all.filter((c) => !p.discard.some((d) => sameCard(c, d)));
    const r = playOut(s).result!;
    lines.push([p.kind, pos, s.hands[0].map(cardKey).join(','), p.discard.map(cardKey).join(','), r.eyes[0], r.tricks[0]].join(' '));
  }
  if (lines.length >= 20) flush();
}
flush();
