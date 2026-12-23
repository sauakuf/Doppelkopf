import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, DEFAULT_TABLE_SETTINGS, type SessionState, createGame, createRng, createSession, dealHands, nextGame, randomBotAction, recordGame, applyAction, roundFacts } from '../src/index.js';

function play(deals: number): SessionState {
  const rules = { ...DEFAULT_RULES, schweineStacked: false };
  let s = createSession(['A', 'B', 'C', 'D'], { ...DEFAULT_TABLE_SETTINGS, playerCount: 4, rounds: 32, rules });
  const rng = createRng(7);
  for (let i = 0; i < deals && !s.finished; i++) {
    const next = nextGame(s)!;
    let g = createGame(next.config, dealHands(1000 + i));
    while (g.phase !== 'finished') g = applyAction(g, randomBotAction(g, rng)!);
    s = recordGame(s, g, next);
  }
  return s;
}

describe('roundFacts', () => {
  const reports = play(80).games.map((g) => g.report);

  it('verteilt jeden Sonderpunkt an genau einen Sitz der richtigen Partei', () => {
    const seen = { foxes: 0, doppelkopf: 0, karlchen: 0, schweine: 0 };
    for (const r of reports) {
      const f = roundFacts(r);
      if (r.result.scoring === 'kein-spiel') {
        expect(f).toBeNull();
        continue;
      }
      const items = (...keys: string[]) => r.result.items.filter((i) => keys.includes(i.key));
      for (const party of ['re', 'kontra'] as const) {
        const own = f!.seats.filter((s) => s.party === party);
        const of = (...keys: string[]) => items(...keys).filter((i) => i.party === party).length;
        expect(own.reduce((a, s) => a + s.foxes, 0)).toBe(of('fuchs', 'fuchs-am-schwanz'));
        expect(own.reduce((a, s) => a + s.doppelkopf, 0)).toBe(of('doppelkopf'));
        expect(own.filter((s) => s.karlchen)).toHaveLength(of('karlchen'));
        for (const s of own) expect([s.eyes, s.won]).toEqual([r.result.eyes[party], r.result.winner && r.result.winner === party]);
      }
      expect(f!.seats.flatMap((s) => s.schweine).sort()).toEqual([...f!.schweine].sort());
      seen.foxes += items('fuchs', 'fuchs-am-schwanz').length;
      seen.doppelkopf += items('doppelkopf').length;
      seen.karlchen += items('karlchen').length;
      seen.schweine += f!.schweine.length;
    }
    for (const n of Object.values(seen)) expect(n).toBeGreaterThan(0);
  });

  it('liefert nichts bei abgebrochenen Spielen und unstimmigen Berichten', () => {
    const r = reports.find((x) => x.result.scoring === 'normal')!;
    expect(roundFacts({ ...r, result: { ...r.result, aborted: true } })).toBeNull();
    expect(roundFacts({ ...r, actions: r.actions.slice(0, -1) })).toBeNull();
  });
});
