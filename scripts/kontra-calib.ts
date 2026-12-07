/**
 * Eichung für Kontra gegen ein Solo: Sitz 0 spielt in zufälligen Blättern sein bestes Solo
 * (nur ausreichend starke Hände). Im letzten erlaubten Moment schätzt jeder Gegner mit
 * partyWinChance seine Gewinnchance; am Ende steht, ob die Gegenpartei wirklich gewonnen hat.
 * Aufruf: npx vite-node scripts/kontra-calib.ts [Spiele] [Start]   (Ausgabe: JSON-Zeilen {chance, won, kind})
 */
import { BOT_TUNING, DEFAULT_RULES, SOLO_KINDS, type Seat, applyAction, botAction, createGame, createRng, dealHands, defaultConfig, legalAnnouncements, soloDefenseChance, soloValue, tricksPerGame } from '../packages/engine/src/index.ts';

const [n = '200', start = '0'] = process.argv.slice(2);
BOT_TUNING.soloKontra = false;
const rules = { ...DEFAULT_RULES, pflichtsolo: false };
for (let i = Number(start); i < Number(start) + Number(n); i++) {
  const hands = dealHands(70000 + i, rules);
  const best = SOLO_KINDS.filter((k) => rules.soli[k]).map((k) => ({ k, v: soloValue(hands[0]!, k) })).sort((a, b) => b.v - a.v)[0]!;
  if (best.v < Number(process.env.MINV ?? 8)) continue;
  const rng = createRng(80000 + i);
  let g = createGame(defaultConfig(3, rules), hands);
  while (g.phase === 'reservations') g = applyAction(g, { type: 'declare', seat: g.turn!, reservation: g.turn === 0 ? { type: 'solo', kind: best.k } : { type: 'gesund' } });
  if (g.contract?.type !== 'solo' || g.contract.soloist !== 0) continue;
  const seen: { seat: Seat; chance: number }[] = [];
  while (g.phase !== 'finished') {
    const s = g.turn as Seat;
    if (s !== 0 && g.hands[s]!.length === tricksPerGame(g) - 1 && legalAnnouncements(g, s).includes('re-kontra') && !seen.some((x) => x.seat === s))
      seen.push({ seat: s, chance: soloDefenseChance(g, s, rng) ?? -1 });
    g = applyAction(g, botAction(g, s, 'schwer', rng)!);
  }
  const won = g.result!.scores[1]! > 0;
  for (const x of seen) console.log(JSON.stringify({ i, kind: best.k, v: +best.v.toFixed(2), chance: x.chance, won }));
}
