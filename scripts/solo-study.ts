import { DEFAULT_RULES, BOT_TUNING, type Seat, applyAction, botAction, createGame, createRng, dealHands, defaultConfig, soloValue } from '../packages/engine/src/index.ts';
BOT_TUNING.solo = Number(process.argv[2] ?? 5);
const rules = { ...DEFAULT_RULES, pflichtsolo: false };
const buckets: Record<string, [number, number, number]> = {};
for (let seed = 1; seed <= Number(process.argv[3] ?? 4000); seed++) {
  const rng = createRng(seed);
  const hands = dealHands(seed, rules);
  let s = createGame(defaultConfig((seed % 4) as Seat), hands);
  while (s.phase !== 'finished') {
    const actor = (s.turn ?? (s.contract?.type === 'armut' ? (s.phase === 'armut-geben' ? s.contract.poor : s.contract.partner) : 0)) as Seat;
    s = applyAction(s, botAction(s, actor, 'schwer', rng)!);
  }
  const c = s.contract!;
  if (c.type === 'solo') {
    const v = soloValue(hands[c.soloist]!, c.kind);
    const b = (Math.floor(v * 2) / 2).toFixed(1);
    const e = (buckets[b] ??= [0, 0, 0]);
    e[0]++; if (s.result!.scores[c.soloist]! > 0) e[1]++; e[2] += s.result!.scores[c.soloist]!;
  }
}
for (const k of Object.keys(buckets).sort((a, b) => +a - +b)) { const [n, w, p] = buckets[k]!; console.log(k, n, (w / n * 100).toFixed(0) + '%', (p / n).toFixed(2)); }
