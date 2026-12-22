/**
 * Spielt jede Karte eines Spielers nach: Was hätte „schwer“ aus seiner Sicht gelegt, und wie schneiden
 * beide Karten blind (unbekannte Karten neu verteilt) ab? Aufruf: <Datei> <Sitz> [Verteilungen]
 */
import { type Seat, applyAction, botAction, cardId, createRng, legalPlays, sampleDeals } from '../packages/engine/src/index.ts';
import { loadShared, playOut, resultFor, startOf } from './lib.ts';

const g = await loadShared(process.argv[2]!);
const me = Number(process.argv[3]) as Seat; const N = Number(process.argv[4] ?? 30);
let s = startOf(g);
const face = (id: string) => id.replace(/-\d$/, '');
for (const a of g.actions) {
  if (a.type === 'play' && a.seat === me && s.hands[me]!.length > 1) {
    const bot = botAction(s, me, 'schwer', createRng(3));
    const alt = bot?.type === 'play' ? bot.card : null;
    const trick = s.tricks.length + 1;
    if (alt && face(alt) !== face(a.card)) {
      const deals = sampleDeals(s, me, N, createRng(4242 + trick));
      const n = deals.length;
      const res: Record<string, number> = {};
      deals.forEach((hands, i) => {
        const base = { ...s, hands };
        for (const id of [a.card, alt]) {
          const card = legalPlays(base).find((c) => face(cardId(c)) === face(id))!;
          const x = playOut(applyAction(base, { type: 'play', seat: me, card: cardId(card) }), createRng(77 + i));
          res[face(id)] = (res[face(id)] ?? 0) + resultFor(x, me).pts * (x.contract?.type === 'solo' && x.contract.soloist === me ? 3 : 1);
        }
      });
      console.log(`Stich ${trick}: gelegt ${face(a.card)} ${(res[face(a.card)]! / n).toFixed(2)}, schwer ${face(alt)} ${(res[face(alt)]! / n).toFixed(2)}`);
    } else console.log(`Stich ${trick}: gelegt ${face(a.card)} = schwer`);
  }
  s = applyAction(s, a);
}
