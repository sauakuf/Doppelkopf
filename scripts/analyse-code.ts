/**
 * Analysiert ein geteiltes Spiel (Code „DOKO1:…“): Stich für Stich, wer was legte, dazu was
 * „schwer“ an der Stelle des jeweiligen Computers spielen würde (mehrere Läufe).
 * Aufruf: npx vite-node scripts/analyse-code.ts "<Code oder Datei>"
 */
import { readFileSync, existsSync } from 'node:fs';
import { type GameState, type Seat, applyAction, botAction, cardLabel, createGame, createRng, parseCardId } from '../packages/engine/src/index.ts';
import { decodeShared } from '../packages/web/src/share.ts';

const arg = process.argv[2] ?? '';
const g = await decodeShared(existsSync(arg) ? readFileSync(arg, 'utf8') : arg);
let s: GameState = createGame(g.config, g.hands.map((h) => h.map(parseCardId)));
const name = (seat: number) => (seat === g.human ? `${g.names[seat]} (teilt)` : `${g.names[seat]} [${g.levels[seat]}]`);
console.log('Hände:');
for (const seat of [0, 1, 2, 3] as Seat[]) console.log(`  ${name(seat)}: ${s.hands[seat]!.map(cardLabel).join(', ')}`);
for (const a of g.actions) {
  if (a.type === 'play' && a.seat !== g.human && g.levels[a.seat]) {
    const alt = new Map<string, number>();
    for (let r = 0; r < 5; r++) {
      const x = botAction(s, a.seat, 'schwer', createRng(100 + r));
      if (x?.type === 'play') alt.set(x.card, (alt.get(x.card) ?? 0) + 1);
    }
    const plays = s.currentTrick?.plays.length ?? 0;
    if (plays === 0) console.log(`Stich ${s.tricks.length + 1}:`);
    console.log(`  ${name(a.seat)} legt ${cardLabel(parseCardId(a.card))}   schwer jetzt: ${[...alt].map(([c, n]) => `${cardLabel(parseCardId(c))}×${n}`).join(', ')}`);
  } else if (a.type === 'play') {
    if ((s.currentTrick?.plays.length ?? 0) === 0) console.log(`Stich ${s.tricks.length + 1}:`);
    console.log(`  ${name(a.seat)} legt ${cardLabel(parseCardId(a.card))}`);
  } else console.log(`  ${JSON.stringify(a)}`);
  s = applyAction(s, a);
  if (a.type === 'play' && s.currentTrick?.plays.length === 0 && s.tricks.length) {
    const t = s.tricks[s.tricks.length - 1]!;
    console.log(`  → ${name(t.winner)} (${t.eyes} Augen)`);
  }
}
console.log('Parteien:', s.parties.map((p, i) => `${name(i)}: ${p}`).join(', '));
