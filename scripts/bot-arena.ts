/**
 * Misst Computerstufen gegeneinander: Sitz 0 und 2 spielen Stufe A, 1 und 3 Stufe B, dann getauscht.
 * Aufruf: npx vite-node scripts/bot-arena.ts [A] [B] [Spiele]
 * Umgebung: TUNE (beide Seiten), TUNE_A / TUNE_B (je Seite), NOANN (ohne Ansagen), START (erstes Blatt, zum
 * Aufteilen auf mehrere Prozesse).
 */
import { BOT_TUNING, DEFAULT_RULES, type BotLevel, type GameState, type Seat, applyAction, botAction, createGame, createRng, dealHands, defaultConfig } from '../packages/engine/src/index.ts';

const [a = 'mittel', b = 'leicht', n = '2000'] = process.argv.slice(2);
const rules = { ...DEFAULT_RULES, pflichtsolo: false };
if (process.env.NOANN) BOT_TUNING.announce = false;
if (process.env.TUNE) Object.assign(BOT_TUNING, JSON.parse(process.env.TUNE));
// Getrennte Stellschrauben je Seite (TUNE_A, TUNE_B), z. B. um zwei Fassungen von „schwer“ zu vergleichen.
const BASE = { ...BOT_TUNING };
const SIDE: Record<'A' | 'B', Partial<typeof BOT_TUNING>> = { A: JSON.parse(process.env.TUNE_A ?? '{}'), B: JSON.parse(process.env.TUNE_B ?? '{}') };
let sideOf: (seat: Seat) => 'A' | 'B' = () => 'A';

function play(seed: number, levels: BotLevel[]): GameState {
  const rng = createRng(seed * 7 + 1);
  const cfg = { ...defaultConfig((seed % 4) as Seat), rules, revokeAllowed: levels.map((l) => l === 'random+') as [boolean, boolean, boolean, boolean] };
  let s = createGame(cfg, dealHands(seed, rules));
  let guard = 0;
  while (s.phase !== 'finished' && guard++ < 500) {
    const actor = (s.turn ?? (s.contract?.type === 'armut' ? (s.phase === 'armut-geben' ? s.contract.poor : s.contract.partner) : 0)) as Seat;
    Object.assign(BOT_TUNING, BASE, SIDE[sideOf(actor)]);
    const act = botAction(s, actor, levels[actor]!, rng);
    if (!act) throw new Error('keine Aktion ' + s.phase);
    s = applyAction(s, act);
  }
  return s;
}

const total: Record<string, number> = { A: 0, B: 0 };
const eyesBy: Record<string, number> = { A: 0, B: 0 };
const stats = { soli: 0, soloWon: 0, hochzeit: 0, armut: 0, ann: 0 };
for (let i = 0; i < Number(n); i++) {
  const swap = i % 2 === 1;
  const levels = (swap ? [b, a, b, a] : [a, b, a, b]) as BotLevel[];
  sideOf = (seat) => ((seat % 2 === 0) !== swap ? 'A' : 'B');
  const s = play(Math.floor(i / 2) + 1 + Number(process.env.START ?? 0), levels);
  s.result!.scores.forEach((p, seat) => {
    const who = (seat % 2 === 0) !== swap ? 'A' : 'B';
    total[who] += p;
    const party = s.parties[seat]!;
    eyesBy[who] += s.tricks.filter((t) => s.parties[t.winner] === party).reduce((x, t) => x + t.eyes, 0);
  });
  const c = s.contract!;
  if (c.type === 'solo') {
    stats.soli++;
    if (s.result!.scores[c.soloist]! > 0) stats.soloWon++;
  }
  if (c.type === 'hochzeit') stats.hochzeit++;
  if (c.type === 'armut') stats.armut++;
  stats.ann += s.announcements.length;
}
const per = (x: number) => (x / Number(n) / 2).toFixed(3);
console.log(`${a} vs ${b}: ${per(total.A!)} / ${per(total.B!)} Punkte je Spieler und Spiel, Augen ${per(eyesBy.A!)} / ${per(eyesBy.B!)}`, JSON.stringify(stats));
