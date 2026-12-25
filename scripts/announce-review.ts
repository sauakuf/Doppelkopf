/**
 * Eichung der Ansage-Hinweise im Spielbericht (`reviewAnnouncements`): „Mittel“ spielt ohne Ansagen. Vor der zweiten
 * Karte (Re/Kontra) und vor der dritten (keine 90, mit gedachtem Re) schätzt jeder in Normalspiel und Armut die
 * Gewinnchance mit dieser Ansage. Verglichen wird mit dem Ausgang: wie oft sie aufging und wie viele Punkte sie gebracht hätte.
 * Aufruf: npx vite-node scripts/announce-review.ts [Blätter] [Start]
 */
import {
  type AnnouncementLevel, type GameState, type Party, type Seat, BOT_TUNING, DEFAULT_RULES, applyAction, botAction, createGame, createRng, dealHands,
  defaultConfig, gamePoints, goalEyes, partyWinChance, scoreGame,
} from '../packages/engine/src/index.ts';
import { actorOf } from './lib.ts';

const [n = 390, start = 0] = process.argv.slice(2).map(Number);
const SAMPLES = 200;
const rules = { ...DEFAULT_RULES, pflichtsolo: false };
BOT_TUNING.announce = false;

const say = (s: GameState, seat: Seat, level: AnnouncementLevel): GameState => ({
  ...s,
  announcements: [...s.announcements, { seat, party: s.parties[seat]!, level, handSize: s.hands[seat]!.length, trickNumber: s.tricks.length + 1, reply: false }],
});
const bins = new Map<string, { n: number; won: number; pts: number; sq: number }>();
for (let seed = start; seed < start + n; seed++) {
  const rng = createRng(90000 + seed);
  let g = createGame({ ...defaultConfig((seed % 4) as Seat), rules }, dealHands(70000 + seed, rules));
  const seen: { level: AnnouncementLevel; before: GameState; after: GameState; party: Party; chance: number }[] = [];
  while (g.phase !== 'finished') {
    const seat = actorOf(g);
    const party = g.parties[seat];
    const cards = g.hands[seat]!.length;
    if (g.phase === 'playing' && party && (cards === 11 || cards === 10) && (g.contract?.type === 'normal' || g.contract?.type === 'armut')) {
      const level = cards === 11 ? 're-kontra' : 'keine90';
      const before = cards === 11 ? g : say(g, seat, 're-kontra');
      const after = say(before, seat, level);
      const chance = partyWinChance(after, seat, SAMPLES, createRng(1), undefined, SAMPLES * 3, 0.65);
      if (chance !== null) seen.push({ level, before, after, party, chance });
    }
    g = applyAction(g, botAction(g, seat, 'mittel', rng)!);
  }
  const eyes = (g.result ?? scoreGame(g)).eyes;
  for (const x of seen) {
    const pts = (s: GameState) => gamePoints(s, x.party, eyes[x.party], g.parties as Party[], false);
    const diff = pts(x.after) - pts(x.before);
    const key = `${x.level.padEnd(9)} ${String(Math.min(9, Math.floor(x.chance * 10)) * 10).padStart(2)} %`;
    const b = bins.get(key) ?? { n: 0, won: 0, pts: 0, sq: 0 };
    bins.set(key, { n: b.n + 1, won: b.won + (eyes[x.party] >= goalEyes(x.after, x.party) ? 1 : 0), pts: b.pts + diff, sq: b.sq + diff ** 2 });
  }
}
console.log('Ansage, Schätzung ab | Fälle | aufgegangen | Punkte durch die Ansage');
for (const [key, b] of [...bins].sort(([a], [c]) => a.localeCompare(c))) {
  const mean = b.pts / b.n;
  console.log(`${key} | ${b.n} | ${Math.round((100 * b.won) / b.n)} % | ${mean.toFixed(2)} ± ${Math.sqrt((b.sq / b.n - mean ** 2) / b.n).toFixed(2)}`);
}
