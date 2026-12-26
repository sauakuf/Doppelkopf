/**
 * Referenzwerte der Genauigkeit: Wie viel Prozent der Karten mit Wahl legt jede Computerstärke so gut wie „Meister“ (`profi`), und wie
 * viele Spielpunkte je Spiel ist sie im Schnitt schlechter (`compareWithMaster`)? Sitz 0 spielt die Stufe, die anderen
 * drei „Mittel“; alle Stufen bekommen dieselben Blätter. Die Werte stehen in `packages/web/src/accuracy.ts` (REFERENCES)
 * und gehören neu gemessen, wenn sich der Meister ändert.
 * Aufruf: npx vite-node scripts/accuracy-refs.ts [Spiele] [Start] [Stufen, mit Komma]
 * Ausgabe: je Spiel eine JSON-Zeile [Stufe, Blatt, eigene Karten, so gut wie der Meister, Spielpunkte schlechter, Karten mit Wahl, dieselbe Karte]
 */
import { asGoodAsMaster, type BotLevel, DEFAULT_RULES, type Seat, applyAction, botAction, choiceMoves, compareWithMaster, createGame, createRng, dealHands, defaultConfig } from '../packages/engine/src/index.ts';

const [n = '20', start = '0', levels = 'leicht,mittel,schwer,profi'] = process.argv.slice(2);
for (let seed = Number(start); seed < Number(start) + Number(n); seed++) {
  for (const level of levels.split(',') as BotLevel[]) {
    const rng = createRng(7000 + seed);
    let g = createGame(defaultConfig((seed % 4) as Seat), dealHands(30000 + seed, DEFAULT_RULES));
    while (g.phase !== 'finished') {
      const s = (g.turn ?? 0) as Seat;
      g = applyAction(g, botAction(g, s, s === 0 ? level : 'mittel', rng)!);
    }
    const all = choiceMoves(g, 0).map((m) => compareWithMaster(m, 0));
    const cards = g.tricks.length;
    if (cards) console.log(JSON.stringify([level, seed, cards, cards - all.filter((x) => !asGoodAsMaster(x)).length, +all.reduce((a, x) => a + (x.loss ?? 0), 0).toFixed(3), all.length, all.filter((x) => !x.best).length]));
  }
}
