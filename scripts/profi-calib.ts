/**
 * Eichung der Augen-Schätzung (für Ansagen und Absagen): Profi (Sitz 0, 2) gegen Schwer (1, 3).
 * Zu Beginn jedes Stichs 1–9 schätzt der Ausspielende mit `partyEyesSamples`, wie viele Augen seine
 * Partei am Ende hat; am Ende steht der echte Wert. Nur Normalspiele, in denen er seine Partei kennt.
 * Aufruf: npx vite-node scripts/profi-calib.ts [Blätter] [Start]
 * Ausgabe: JSON-Zeilen {trick, p121, p151, p181, mean, eyes}
 */
import { DEFAULT_RULES, type BotLevel, type Seat, applyAction, botAction, createGame, createRng, dealHands, defaultConfig, partyEyesSamples } from '../packages/engine/src/index.ts';

const [n = '100', start = '0'] = process.argv.slice(2);
const rules = { ...DEFAULT_RULES, pflichtsolo: false };
const lv = (s: Seat): BotLevel => (s % 2 === 0 ? 'profi' : 'schwer');
for (let seed = Number(start); seed < Number(start) + Number(n); seed++) {
  const rng = createRng(90000 + seed);
  let g = createGame({ ...defaultConfig((seed % 4) as Seat), rules }, dealHands(50000 + seed, rules));
  const recs: { seat: Seat; trick: number; est: number[] }[] = [];
  let lastTrick = -1;
  while (g.phase !== 'finished') {
    const s = g.turn as Seat;
    if (g.phase === 'playing' && g.contract?.type === 'normal' && !g.currentTrick?.plays.length && g.tricks.length !== lastTrick && g.tricks.length < 9) {
      lastTrick = g.tricks.length;
      const est = partyEyesSamples(g, s, 60, rng);
      if (est) recs.push({ seat: s, trick: g.tricks.length + 1, est });
    }
    const a = botAction(g, s, lv(s), rng);
    if (!a) break;
    g = applyAction(g, a);
  }
  const r = g.result;
  if (!r || r.aborted || r.scoring !== 'normal') continue;
  for (const x of recs) {
    const eyes = r.eyes[r.parties[x.seat]];
    const p = (t: number) => +(x.est.filter((e) => e >= t).length / x.est.length).toFixed(3);
    const mean = Math.round(x.est.reduce((a, b) => a + b, 0) / x.est.length);
    console.log(JSON.stringify({ seed, trick: x.trick, p121: p(121), p151: p(151), p181: p(181), mean, eyes }));
  }
}
