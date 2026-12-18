/**
 * Trainingsdaten für den gelernten Rückschluss: Schwer gegen Schwer, Normalspiele. Zu Beginn der Stiche 2–10
 * sieht der Ausspielende jede fremde Karte; je Karte eine Zeile:
 * [Kartenbild, Halter (0–2 unter den drei anderen in Sitzfolge), Handgröße ×3, möglich ×3, Merkmale 3×10].
 * Aufruf: npx vite-node scripts/infer-data.ts [Blätter] [Start] > daten.jsonl
 */
import { DEFAULT_RULES, type Seat, applyAction, botAction, createGame, createRng, dealHands, defaultConfig, faceIndex, playSuit, seatFeatures, trumpScheme } from '../packages/engine/src/index.ts';

const [n = '100', start = '0'] = process.argv.slice(2);
const rules = { ...DEFAULT_RULES, pflichtsolo: false };
const out: string[] = [];
for (let seed = Number(start); seed < Number(start) + Number(n); seed++) {
  const rng = createRng(30000 + seed);
  let g = createGame({ ...defaultConfig((seed % 4) as Seat), rules }, dealHands(20000 + seed, rules));
  let last = -1;
  while (g.phase !== 'finished') {
    const s = g.turn as Seat;
    if (g.phase === 'playing' && g.contract?.type === 'normal' && !g.currentTrick?.plays.length && g.tricks.length !== last && g.tricks.length >= 1 && g.tricks.length <= 9) {
      last = g.tricks.length;
      const others = ([0, 1, 2, 3] as Seat[]).filter((x) => x !== s);
      const xs = others.map((o) => seatFeatures(g, s, o).map((v) => +v.toFixed(3)));
      const scheme = trumpScheme(g);
      const voids = others.map((o) => {
        const v = new Set<string>();
        for (const t of g.tricks) {
          const led = playSuit(t.plays[0]!.card, scheme);
          for (const p of t.plays.slice(1)) if (p.seat === o && playSuit(p.card, scheme) !== led) v.add(led);
        }
        return v;
      });
      const slots = others.map((o) => g.hands[o]!.length);
      others.forEach((o, hi) => {
        for (const c of g.hands[o]!) {
          const ps = playSuit(c, scheme);
          out.push(JSON.stringify([faceIndex(c), hi, ...slots, ...voids.map((v) => (v.has(ps) ? 0 : 1)), ...xs.flat()]));
        }
      });
    }
    const a = botAction(g, s, 'schwer', rng);
    if (!a) break;
    g = applyAction(g, a);
  }
  if (out.length > 5000) {
    process.stdout.write(out.join('\n') + '\n');
    out.length = 0;
  }
}
if (out.length) process.stdout.write(out.join('\n') + '\n');
