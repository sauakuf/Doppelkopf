/**
 * Spielt jede Karte eines Spielers nach: Was hätte „schwer“ aus seiner Sicht gelegt, und wie schneiden
 * beide Karten blind (unbekannte Karten neu verteilt) ab? Aufruf: <Datei> <Sitz> [Verteilungen]
 */
import { readFileSync } from 'node:fs';
import { type GameState, applyAction, botAction, createGame, createRng, parseCardId, scoreGame, legalPlays, cardId, sampleDeal } from '../packages/engine/src/index.ts';
import { decodeShared } from '../packages/web/src/share.ts';
const g = await decodeShared(readFileSync(process.argv[2]!, 'utf8'));
const me = Number(process.argv[3]); const N = Number(process.argv[4] ?? 30);
let s: GameState = createGame(g.config, g.hands.map((h) => h.map(parseCardId)));
const face = (id: string) => id.replace(/-\d$/, '');
for (const a of g.actions) {
  if (a.type === 'play' && a.seat === me && s.hands[me]!.length > 1) {
    const bot = botAction(s, me, 'schwer', createRng(3));
    const alt = bot?.type === 'play' ? bot.card : null;
    const trick = s.tricks.length + 1;
    if (alt && face(alt) !== face(a.card)) {
      const rng = createRng(4242 + trick);
      const res: Record<string, number> = {};
      let n = 0;
      for (let i = 0; i < N * 4 && n < N; i++) {
        const deal = sampleDeal(s, me, rng);
        if (!deal) continue;
        n++;
        for (const id of [a.card, alt]) {
          const base = { ...s, hands: deal };
          const card = legalPlays(base).find((c) => face(cardId(c)) === face(id))!;
          let x = applyAction(base, { type: 'play', seat: me as 0, card: cardId(card) });
          const r2 = createRng(77 + i);
          while (x.phase === 'playing') x = applyAction(x, botAction(x, x.turn!, 'schwer', r2)!);
          const sc = x.result ?? scoreGame(x);
          const p = x.parties[me]!;
          res[face(id)] = (res[face(id)] ?? 0) + (p === 're' ? sc.reValue : -sc.reValue) * (x.contract?.type === 'solo' && x.contract.soloist === me ? 3 : 1);
        }
      }
      console.log(`Stich ${trick}: gelegt ${face(a.card)} ${(res[face(a.card)]! / n).toFixed(2)}, schwer ${face(alt)} ${(res[face(alt)]! / n).toFixed(2)}`);
    } else console.log(`Stich ${trick}: gelegt ${face(a.card)} = schwer`);
  }
  s = applyAction(s, a);
}
