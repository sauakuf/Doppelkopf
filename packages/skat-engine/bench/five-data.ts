/**
 * Lerndaten für Skat zu fünft: zufällige Blätter mit halbwegs sinnvollem, gestreutem Plan, von Computern ausgespielt.
 *   npx esbuild bench/five-data.ts --bundle --platform=node --format=esm --outfile=/tmp/five-data.mjs
 *   node /tmp/five-data.mjs geber|alle|partner 1 600 /tmp/five-geber-1.txt     (Variante, Startzahl, Sekunden, Datei)
 *   python3 bench/five-train.py /tmp/ordner src/skat-five-net.ts
 * Mit einer fünften Angabe von 0 bis 1 kommt dieser Anteil der Pläne von den bisherigen Netzen (zweite Lernrunde).
 * Zeile: Spielart, Platz, gerufene Farbe (0 = keine), Handkarten, gedrückte Karten, Augen und Stiche der Alleinspieler-Partei.
 */
import { appendFileSync } from 'node:fs';
import { type Card, type GameState, type Suit, FORMATS, ISKO_RULES, applyAction, callableSuits, cardId, createGame, createRng, dealCards, defaultConfig, eyes, gameStrength, legalPlays, nullRisks, partnerOf, sameCard, skatPimcScores } from '../src/index.js';
import { fivePlans } from '../src/skat-five-eval.js';
import type { SoloKind } from '../src/skat-eval.js';
import { cardKey } from '../src/skat-solver.js';

const [mode, seedText, seconds, file, ownText = '0'] = process.argv.slice(2) as [string, string, string, string, string?];
const ownShare = Number(ownText);
const variant = mode === 'geber' ? 'fuenf-geber-setzt-aus' : 'fuenf-alle-spielen';
const f = FORMATS[variant];
const rules = { ...ISKO_RULES, partner: mode === 'partner' };
const seed = Number(seedText);
const rng = createRng(seed * 1_000_003 + 17);
const end = Date.now() + Number(seconds) * 1000;

function playOut(start: GameState): GameState {
  let s = start;
  while (s.phase !== 'finished') {
    const seat = s.turn!;
    const legal = legalPlays(s);
    const card = legal.length === 1 ? legal[0]! : skatPimcScores(s, seat, 10, rng).reduce((a, b) => (b.score > a.score + 1e-6 || (Math.abs(b.score - a.score) <= 1e-6 && eyes(b.card) < eyes(a.card)) ? b : a)).card;
    s = applyAction(s, { type: 'play', seat, card: cardId(card) });
  }
  return s;
}

/** Karten nach Faustregel mit Streuung drücken. */
function roughDiscard(all: Card[], kind: SoloKind): Card[] {
  const cost = (c: Card) => {
    if (kind === 'null') return -(nullRisks(all, f).some((r) => sameCard(r, c)) ? 50 : 0) - ['7', '8', '9', '10', 'B', 'D', 'K', 'A'].indexOf(c.rank) * 4;
    if (c.rank === 'B' || c.suit === kind) return 200 - (c.rank === 'B' ? 0 : eyes(c));
    const suit = all.filter((d) => d.suit === c.suit && d.rank !== 'B');
    const ace = suit.some((d) => d.rank === 'A');
    if (c.rank === 'A') return 60;
    if (c.rank === '10') return ace ? 40 : suit.length <= 2 ? 0 : 12;
    return 10 + suit.length * 4 + (ace ? 12 : 0) - eyes(c) * 2;
  };
  return all.map((c) => ({ c, x: cost(c) + rng() * (rng() < 0.4 ? 45 : 12) })).sort((a, b) => a.x - b.x).slice(0, f.skatSize).map((x) => x.c);
}

interface Rough {
  kind: SoloKind;
  discard: Card[];
  ruf?: Suit;
}

/** Zufällig gestreuter Plan nach Faustregeln, damit auch schlechte Pläne vorkommen. */
function roughPlan(all: Card[]): Rough | null {
  const best = [...f.suits, 'grand' as const].map((kind) => ({ kind: kind as SoloKind, x: gameStrength(all, kind, f) + (kind === 'grand' ? 1.5 : 0) + rng() * 1.6 })).sort((a, b) => b.x - a.x)[0]!;
  let kind = best.kind;
  if (rng() < 0.15) kind = 'null';
  else if (best.x < 6 && rng() < 0.9) return null;
  const discard = roughDiscard(all, kind);
  if (kind === 'null' && nullRisks(all.filter((c) => !discard.some((d) => sameCard(c, d))), f).length > 2 && rng() < 0.93) return null;
  const calls = mode === 'partner' ? callableSuits(all, { kind, hand: false }, f.suits) : [];
  const ruf = calls.length && rng() < 0.93 ? calls[Math.floor(rng() * calls.length)] : undefined;
  return { kind, discard, ...(ruf ? { ruf } : {}) };
}

/** Was die bisherigen Netze spielen würden: So lernt das neue gerade dort, wo das alte sich irrt. */
function ownPlan(all: Card[], pos: number): Rough | null {
  const stakes = { bid: 16, rules, bockFactor: 1, tableSize: 5 };
  const best = fivePlans(f, all, pos, stakes, mode === 'partner').map((p) => ({ p, x: p.ev + rng() * 30 })).sort((a, b) => b.x - a.x)[0]!.p;
  if (best.ev < -30 || (best.ev > 80 && rng() < 0.6)) return null;
  return { kind: best.kind, discard: best.discard, ...(best.ruf ? { ruf: best.ruf } : {}) };
}

let lines: string[] = [];
for (let k = 0; Date.now() < end; k++) {
  const { hands, skat } = dealCards(seed * 10_000_000 + k, variant);
  const pos = k % f.players;
  const all = [...hands[0]!, ...skat];
  const plan = rng() < ownShare ? ownPlan(all, pos) : roughPlan(all);
  if (!plan) continue;
  const { kind, discard, ruf } = plan;
  const kept = all.filter((c) => !discard.some((d) => sameCard(c, d)));
  const dealer = (f.players - 1 - pos + f.players) % f.players;
  const leader = (dealer + 1) % f.players;
  const s = createGame({ ...defaultConfig(0, rules), dealer, variant }, hands, skat);
  Object.assign(s, {
    skat: [], discarded: discard, soloist: 0, pickedUp: true, bid: 18, kind, phase: 'playing', turn: leader, currentTrick: { leader, plays: [] },
    declaration: { kind, hand: false, schneider: false, schwarz: false, ouvert: false, ...(ruf ? { ruf } : {}) },
  });
  s.hands[0] = kept;
  const partner = partnerOf(s);
  const done = playOut(s);
  const own = done.tricks.filter((t) => t.winner === 0 || t.winner === partner);
  const points = own.reduce((n, t) => n + t.eyes, 0) + discard.reduce((n, c) => n + eyes(c), 0);
  lines.push([kind, pos, ruf ?? 0, kept.map(cardKey).join(','), discard.map(cardKey).join(','), points, own.length].join(' '));
  if (lines.length >= 20) {
    appendFileSync(file, `${lines.join('\n')}\n`);
    lines = [];
  }
}
