/**
 * Lohnt sich die Lösung? Spielt die Blätter der Tutorial-Aufgaben „Was meldest du?“ mit jeder Antwort viele Male
 * (Stufe „schwer“, die übrigen Karten zufällig, gleiche Verteilungen je Antwort) und zeigt die Punkte je Spiel.
 * Aufruf: npx vite-node scripts/special-quiz-check.ts [Spiele] [hochzeit|armut|solo|mitnehmen|rueckgabe] [Startwert]
 */
import { DEFAULT_RULES, type GameAction, type GameState, type Reservation, type Seat, applyAction, botAction, cardId, createDeck, createGame, createRng, defaultConfig, parseCardId, shuffle } from '../packages/engine/src/index.ts';
import { SPECIAL_TASKS } from '../packages/web/src/special-quiz.ts';

const n = Number(process.argv[2] ?? 40);
const only = process.argv[3];
const start = Number(process.argv[4] ?? 1000);
const on = (id: string) => !only || only === id;
const rules = { ...DEFAULT_RULES, pflichtsolo: false };
const hand = (id: string) => SPECIAL_TASKS.find((t) => t.id === id)!.hand;
const actorOf = (g: GameState) => (g.phase === 'armut-geben' && g.contract?.type === 'armut' ? g.contract.poor : g.phase === 'armut-rueckgabe' && g.contract?.type === 'armut' ? g.contract.partner : g.turn) as Seat;

/** Spielt zu Ende; `first` gibt feste Aktionen von Sitz 0 vor, sonst entscheidet der Computer. */
function finish(g: GameState, seed: number, first: (g: GameState, seat: Seat) => GameAction | null): number {
  const rng = createRng(seed);
  while (g.phase !== 'finished') {
    const seat = actorOf(g);
    g = applyAction(g, first(g, seat) ?? botAction(g, seat, 'schwer', rng)!);
  }
  return g.result!.scores[0];
}

/** Zufällige Verteilung; Sitz 0 hat `mine`, Sitz 3 (falls gegeben) `poor`. */
function deal(mine: string[], seed: number, poor: string[] = []) {
  const used = new Set([...mine, ...poor]);
  const rest = shuffle(createDeck().filter((c) => !used.has(cardId(c))), createRng(seed));
  // Der Arme behält nur die vorgegebenen Trümpfe, der Rest seiner Hand sind Fehlkarten.
  const fehl = rest.filter((c) => c.suit !== 'karo' && c.rank !== 'D' && c.rank !== 'B' && !(c.suit === 'herz' && c.rank === '10'));
  const p = poor.length ? [...poor.map(parseCardId), ...fehl.slice(0, 12 - poor.length)] : [];
  const left = rest.filter((c) => !p.includes(c));
  return [mine.map(parseCardId), left.slice(0, 12), left.slice(12, 24), poor.length ? p : left.slice(24)];
}

function show(label: string, pts: number[]) {
  const m = pts.reduce((a, b) => a + b, 0) / pts.length;
  const se = Math.sqrt(pts.reduce((a, b) => a + (b - m) ** 2, 0) / pts.length / pts.length);
  console.log(`  ${label}: ${m.toFixed(2)} ± ${se.toFixed(2)}, gewonnen ${Math.round((pts.filter((x) => x > 0).length / pts.length) * 100)} %`);
}

const seeds = Array.from({ length: n }, (_, i) => start + i);
const declareTasks: [string, Reservation[]][] = [
  ['hochzeit', [{ type: 'gesund' }, { type: 'hochzeit', finding: 'erster' }]],
  ['armut', [{ type: 'gesund' }, { type: 'armut' }]],
  ['solo', [{ type: 'gesund' }, { type: 'solo', kind: 'damen' }, { type: 'solo', kind: 'buben' }]],
];
for (const [id, choices] of declareTasks) {
  if (!on(id)) continue;
  console.log(id);
  for (const r of choices)
    show(
      r.type === 'solo' ? r.kind : r.type,
      seeds.map((s) => finish(createGame(defaultConfig(3, rules), deal(hand(id), s)), s, (g, seat) => (g.phase === 'reservations' && seat === 0 ? { type: 'declare', seat, reservation: r } : null))),
    );
}

// Armut von Sitz 3, Sitz 0 wird als Erster gefragt.
const poor = SPECIAL_TASKS.find((t) => t.id === 'armut-rueckgabe')!.shown!.map(([, id]) => id);
const armut = (accept: boolean, back?: string[]) =>
  seeds.map((s) =>
    finish(createGame(defaultConfig(3, rules), deal(hand('armut-mitnehmen'), s, poor)), s, (g, seat) => {
      if (g.phase === 'reservations') return { type: 'declare', seat, reservation: { type: seat === 3 ? 'armut' : 'gesund' } };
      if (g.phase === 'armut-angebot' && seat === 0) return { type: 'armut-answer', seat, accept };
      if (g.phase === 'armut-rueckgabe' && seat === 0 && back) return { type: 'armut-return', seat, cards: back };
      return null;
    }),
  );
if (on('mitnehmen')) {
  console.log('armut-mitnehmen');
  show('Ablehnen', armut(false));
  show('Mitnehmen', armut(true));
}
if (on('rueckgabe')) {
  console.log('armut-rueckgabe');
  show('die drei Trümpfe', armut(true, poor));
  show('Kreuz 9, Pik 9, Herz König', armut(true, ['kreuz-9-1', 'pik-9-1', 'herz-K-1']));
  show('Kreuz Ass, Kreuz 9, Karo Ass', armut(true, ['kreuz-A-1', 'kreuz-9-1', 'karo-A-1']));
}
