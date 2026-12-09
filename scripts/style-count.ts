/** Zählt Ansagen je Spielweise (alle vier Sitze gleiche Spielweise). Aufruf: npx vite-node scripts/style-count.ts [Stufe] [Spiele] */
import { DEFAULT_RULES, type BotStyle, type GameState, type Seat, applyAction, botAction, createGame, createRng, dealHands, defaultConfig } from '../packages/engine/src/index.ts';
const [level = 'mittel', n = '300'] = process.argv.slice(2);
const rules = { ...DEFAULT_RULES, pflichtsolo: false };
for (const style of ['normal', 'ansager', 'vorsichtig'] as BotStyle[]) {
  let ann = 0, won = 0, pts = 0;
  for (let seed = 1; seed <= Number(n); seed++) {
    const rng = createRng(seed * 7 + 1);
    const cfg = { ...defaultConfig((seed % 4) as Seat), rules, botStyles: [style, style, style, style] as [BotStyle, BotStyle, BotStyle, BotStyle] };
    let s: GameState = createGame(cfg, dealHands(seed, rules));
    let g = 0;
    while (s.phase !== 'finished' && g++ < 500) {
      const actor = (s.turn ?? (s.contract?.type === 'armut' ? (s.phase === 'armut-geben' ? s.contract.poor : s.contract.partner) : 0)) as Seat;
      s = applyAction(s, botAction(s, actor, level as 'mittel', rng)!);
    }
    for (const a of s.actions) if (a.type === 'announce') { ann++; if (s.result!.winner === s.result!.parties[a.seat]) won++; }
    pts += Math.abs(s.result!.scores[0]);
  }
  console.log(style, 'Ansagen', ann, 'davon gewonnen', won, 'Ø |Punkte|', (pts / Number(n)).toFixed(2));
}
