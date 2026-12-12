import { describe, expect, it } from 'vitest';
import { type GameState, type Seat, applyAction, cardId, legalPlays, simpleBotAction } from '@doppelkopf/engine';
import { actorOf } from '../src/useTable';
import { hintFor, tutorialTable } from '../src/tutorial';

/**
 * Die Computer im Tutorial (Stufe „leicht“) spielen deterministisch. Damit lässt sich jeder Weg durch
 * ein Übungsspiel nachspielen. Geprüft werden alle Wege, auf denen du höchstens `maxDev`-mal vom Tipp
 * abweichst, und an jeder Stelle der Tipp selbst:
 * - die vorgeschlagene Karte ist erlaubt,
 * - Aussagen wie „Damit holst du den Stich“, „Den Stich bekommst du nicht“ oder „Dein Partner liegt
 *   sicher vorn“ stimmen mit dem, was danach tatsächlich im Stich passiert.
 */
const name = (s: number) => (s === 0 ? 'Du' : `Computer ${s}`);

/** Bots bis zur nächsten Entscheidung des Menschen (oder Spielende) ziehen lassen. */
function botsUntilHuman(g: GameState, human: Seat): GameState {
  for (let i = 0; i < 200 && g.phase !== 'finished'; i++) {
    const seat = actorOf(g) as Seat;
    if (seat === human && g.phase === 'playing') return g;
    if (seat === human) g = applyAction(g, { type: 'declare', seat, reservation: { type: 'gesund' } });
    else g = applyAction(g, simpleBotAction(g, seat)!);
  }
  return g;
}

/** Wer gewinnt den laufenden Stich, wenn der Mensch `card` legt und die Computer zu Ende spielen? */
function trickWinnerAfter(g: GameState, human: Seat, card: string): Seat {
  const n = g.tricks.length;
  let s = applyAction(g, { type: 'play', seat: human, card });
  for (let i = 0; i < 20 && s.tricks.length === n; i++) {
    const seat = actorOf(s) as Seat;
    s = applyAction(s, simpleBotAction(s, seat)!);
  }
  return s.tricks[n]!.winner;
}

interface Finding {
  stage: number;
  trick: number;
  text: string;
  problem: string;
}

function walk(stage: 1 | 2, maxDev: number) {
  const t = tutorialTable(stage);
  const human = t.human;
  const findings: Finding[] = [];
  let hints = 0;
  let paths = 0;
  const visit = (g0: GameState, dev: number) => {
    const g = botsUntilHuman(g0, human);
    if (g.phase === 'finished') {
      paths++;
      return;
    }
    const h = hintFor(g, human, name, stage);
    hints++;
    const legal = legalPlays(g).map(cardId);
    const at = { stage, trick: g.tricks.length + 1, text: h.text };
    if (!h.suggest) findings.push({ ...at, problem: 'kein Vorschlag' });
    else if (!legal.includes(h.suggest)) findings.push({ ...at, problem: `Vorschlag ${h.suggest} ist nicht erlaubt` });
    else {
      const w = trickWinnerAfter(g, human, h.suggest);
      const ours = g.parties[w] === g.parties[human];
      if (h.text.includes('Damit holst du den Stich') && w !== human) findings.push({ ...at, problem: 'sagt „holst du den Stich“, aber verliert ihn' });
      if (h.text.includes('Den Stich bekommst du nicht') && w === human) findings.push({ ...at, problem: 'sagt „bekommst du nicht“, aber du gewinnst' });
      if (h.text.includes('liegt sicher vorn') && !ours) findings.push({ ...at, problem: 'sagt „Partner sicher vorn“, aber die Gegner gewinnen' });
      if (h.text.includes('holst du den Stich sicher für euch') && !ours) findings.push({ ...at, problem: 'sagt „sicher für euch“, aber die Gegner gewinnen' });
    }
    for (const c of legal) {
      const follow = c === h.suggest;
      if (!follow && dev >= maxDev) continue;
      visit(applyAction(g, { type: 'play', seat: human, card: c }), follow ? dev : dev + 1);
    }
  };
  visit(t.game, 0);
  return { findings, hints, paths };
}

describe('Tutorial: alle Wege und Tipps', () => {
  for (const stage of [1, 2] as const) {
    it(`Übungsspiel ${stage}: jeder Tipp stimmt, auch wenn du bis zu zweimal anders spielst`, () => {
      const { findings, hints, paths } = walk(stage, 2);
      expect(paths).toBeGreaterThan(100);
      expect(hints).toBeGreaterThan(paths);
      expect(findings).toEqual([]);
    });
  }

  it('der Tipp ist im echten Übungsspiel nie deutlich schlechter als die beste Karte', () => {
    // Exakt, weil die Computer deterministisch spielen: jede erlaubte Karte legen, danach den Tipps folgen,
    // und die Punkte der eigenen Partei am Spielende vergleichen.
    const finish = (g: GameState, human: Seat, stage: 1 | 2): number => {
      let s = botsUntilHuman(g, human);
      while (s.phase !== 'finished') s = botsUntilHuman(applyAction(s, { type: 'play', seat: human, card: hintFor(s, human, name, stage).suggest! }), human);
      const party = s.parties[human];
      return s.tricks.filter((t) => s.parties[t.winner] === party).reduce((x, t) => x + t.eyes, 0);
    };
    const report: string[] = [];
    let worst = 0;
    for (const stage of [1, 2] as const) {
      const t = tutorialTable(stage);
      let g = botsUntilHuman(t.game, t.human);
      while (g.phase !== 'finished') {
        const h = hintFor(g, t.human, name, stage);
        const value = (c: string) => finish(applyAction(g, { type: 'play', seat: t.human, card: c }), t.human, stage);
        const options = legalPlays(g).map((c) => ({ c: cardId(c), v: value(cardId(c)) }));
        const best = options.reduce((a, b) => (b.v > a.v ? b : a));
        const loss = best.v - value(h.suggest!);
        worst = Math.max(worst, loss);
        if (loss > 0) report.push(`Spiel ${stage}, Stich ${g.tricks.length + 1}: Tipp ${h.suggest} ergibt ${loss} Punkte weniger als ${best.c}`);
        g = botsUntilHuman(applyAction(g, { type: 'play', seat: t.human, card: h.suggest! }), t.human);
      }
    }
    console.log(report.join('\n') || 'Alle Tipps optimal');
    // Mit Wissen um alle Karten ginge es höchstens ein paar Punkte besser.
    expect(worst).toBeLessThanOrEqual(10);
  });
});
