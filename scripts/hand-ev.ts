/**
 * Erwartungswert einer festen Hand: dieselbe Hand (Sitz 0, Vorhand) wird mit vielen zufälligen
 * Verteilungen der übrigen Karten gespielt, einmal gesund (die anderen dürfen selbst Vorbehalte
 * melden, auch ein Solo), einmal als Solo. Alle vier spielen „schwer“, mit Ansagen.
 * Gleiche Verteilungen für alle Varianten (gepaarter Vergleich).
 * Aufruf: npx vite-node scripts/hand-ev.ts "<karten>" gesund,kreuz,buben [Spiele] [Start]
 * Ausgabe: je Spiel eine JSON-Zeile {v, i, pts, c}.
 */
import { BOT_TUNING, DEFAULT_RULES, type Card, type Reservation, type Seat, type SoloKind, applyAction, botAction, cardId, createDeck, createGame, createRng, defaultConfig, parseCardId } from '../packages/engine/src/index.ts';

const [ids, variants, n = '1000', start = '0'] = process.argv.slice(2);
if (process.env.TUNE) Object.assign(BOT_TUNING, JSON.parse(process.env.TUNE));
const rules = { ...DEFAULT_RULES, pflichtsolo: false };
const mine = ids!.split(' ').map(parseCardId);
const rest = createDeck().filter((c) => !mine.some((m) => cardId(m) === cardId(c)));

for (let i = Number(start); i < Number(start) + Number(n); i++) {
  const shuf = createRng(50000 + i);
  const r = rest.slice();
  for (let j = r.length - 1; j > 0; j--) {
    const k = Math.floor(shuf() * (j + 1));
    [r[j], r[k]] = [r[k]!, r[j]!];
  }
  const hands: Card[][] = [mine, r.slice(0, 12), r.slice(12, 24), r.slice(24)];
  for (const v of variants!.split(',')) {
    const rng = createRng(90000 + i);
    let g = createGame(defaultConfig(3, rules), hands);
    while (g.phase !== 'finished') {
      const c = g.contract;
      const actor = (g.phase === 'armut-geben' && c?.type === 'armut' ? c.poor : g.phase === 'armut-rueckgabe' && c?.type === 'armut' ? c.partner : g.turn) as Seat;
      if (g.phase === 'reservations' && actor === 0) {
        const res: Reservation = v === 'gesund' ? { type: 'gesund' } : { type: 'solo', kind: v as SoloKind };
        g = applyAction(g, { type: 'declare', seat: 0, reservation: res });
      } else g = applyAction(g, botAction(g, actor, 'schwer', rng)!);
    }
    const ann = g.announcements.filter((a) => g.parties[a.seat] !== g.parties[0]).length;
    console.log(JSON.stringify({ v, i, pts: g.result!.scores[0], c: g.contract!.type, oppAnn: ann }));
  }
}
