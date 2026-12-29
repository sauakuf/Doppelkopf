import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, DEFAULT_TABLE_SETTINGS, type SessionState, createGame, createReport, createRng, createSession, dealHands, levelIndex, nextGame, randomBotAction, recordGame, applyAction, replayReport, roundFacts } from '../src/index.js';

function play(deals: number, seed = 1000): SessionState {
  const rules = { ...DEFAULT_RULES, schweineStacked: false };
  let s = createSession(['A', 'B', 'C', 'D'], { ...DEFAULT_TABLE_SETTINGS, playerCount: 4, rounds: deals, rules });
  const rng = createRng(7);
  for (let i = 0; i < deals && !s.finished; i++) {
    const next = nextGame(s)!;
    let g = createGame(next.config, dealHands(seed + i));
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

  it('erkennt den Fuchs, der den letzten Stich holt, aber kein Schwein und kein Karo Ass ohne Trumpf', () => {
    const found = { fox: 0, other: 0 };
    for (const g of play(400).games.concat(play(400, 5000).games)) {
      const f = roundFacts(g.report);
      if (!f) continue;
      const s = replayReport(g.report);
      const t = s.tricks.at(-1)!;
      const card = t.plays.find((p) => p.seat === t.winner)!.card;
      const ace = card.suit === 'karo' && card.rank === 'A';
      const fox = ace && s.contract!.type !== 'solo' && !f.seats[t.winner]!.schweine.includes('schwein');
      if (s.contract!.type !== 'solo') expect(f.seats.map((x) => x.foxLast)).toEqual([0, 1, 2, 3].map((i) => fox && i === t.winner));
      if (ace) found[fox ? 'fox' : 'other']++;
    }
    expect(found.fox).toBeGreaterThan(0);
    expect(found.other).toBeGreaterThan(0);
  });

  it('erkennt gestochene Dullen, vier Asse, leere Stiche und die bis zuletzt versteckte Kreuz Dame', () => {
    const seen = { dullesCaught: 0, fourAces: 0, emptyTricks: 0, undercover: 0 };
    for (const { report: r } of play(400).games.concat(play(400, 5000).games)) {
      const f = roundFacts(r);
      if (!f) continue;
      const s = replayReport(r);
      const want = f.seats.map(() => ({ dullesCaught: 0, fourAces: 0, emptyTricks: 0, undercover: false }));
      s.tricks.forEach((t, i) => {
        const ids = t.plays.map((p) => `${p.card.suit}-${p.card.rank}`);
        const w = want[t.winner]!;
        const at = ids.indexOf('herz-10');
        const own = ids.lastIndexOf('herz-10');
        // Ohne Trumpf sticht die zweite Herz 10 die erste nie.
        if (own > at && t.plays[own]!.seat === t.winner && f.seats[t.plays[at]!.seat]!.party !== f.seats[t.winner]!.party) w.dullesCaught++;
        const kind = r.contract.type === 'solo' ? r.contract.kind : null;
        if (t.eyes === 44 && kind !== 'asse') w.fourAces++;
        if (ids.every((c) => c.endsWith('-9')) && kind !== 'neunen') w.emptyTricks++;
        if (i === s.tricks.length - 1 && r.contract.type === 'normal') t.plays.forEach((p, k) => { if (ids[k] === 'kreuz-D' && !r.actions.some((a) => a.type === 'announce' && a.seat === p.seat)) want[p.seat]!.undercover = true; });
      });
      const winners = s.tricks.map((t) => t.winner);
      f.seats.forEach(({ tricks, closing }, i) => {
        expect(tricks).toBe(winners.filter((w) => w === i).length);
        expect(winners.slice(winners.length - closing).every((w) => w === i)).toBe(true);
        expect(winners[winners.length - closing - 1]).not.toBe(i);
      });
      f.seats.forEach(({ dullesCaught, fourAces, emptyTricks, undercover }, i) => {
        expect({ dullesCaught, fourAces, emptyTricks, undercover }).toEqual(want[i]);
        seen.dullesCaught += dullesCaught;
        seen.fourAces += fourAces;
        seen.emptyTricks += emptyTricks;
        seen.undercover += +undercover;
        if (undercover) expect(f.seats[i]!.party).toBe('re');
      });
    }
    expect(seen.dullesCaught).toBeGreaterThan(0);
    expect(seen.undercover).toBeGreaterThan(0);
    expect(seen.emptyTricks + seen.fourAces).toBeGreaterThan(0);
  });

  it('erkennt Antworten auf gegnerische Ansagen und das gefangene Karlchen', () => {
    let replies = 0;
    let caught = 0;
    for (const { report: r } of play(400).games) {
      const f = roundFacts(r);
      if (!f) continue;
      expect(f.seats.filter((s) => s.karlchenCaught)).toHaveLength(r.result.items.some((i) => i.key === 'karlchen-gefangen') ? 1 : 0);
      caught += f.seats.filter((s) => s.karlchenCaught).length;
      const calls = r.actions.flatMap((a) => (a.type === 'announce' ? [a] : []));
      f.seats.forEach((s, seat) => {
        const at = calls.findIndex((a) => a.seat === seat && a.level === 're-kontra');
        const foes = calls.filter((a, i) => i < at && r.result.parties[a.seat] !== s.party);
        expect(s.replied >= 0).toBe(foes.length > 0);
        if (foes.length) expect(foes.some((a) => levelIndex(a.level) === s.replied)).toBe(true);
        replies += +(foes.length > 0);
      });
    }
    expect(replies).toBeGreaterThan(0);
    expect(caught).toBeGreaterThan(0);
  });

  it('liefert nichts bei abgebrochenen Spielen und unstimmigen Berichten', () => {
    const r = reports.find((x) => x.result.scoring === 'normal')!;
    expect(roundFacts({ ...r, result: { ...r.result, aborted: true } })).toBeNull();
    expect(roundFacts({ ...r, actions: r.actions.slice(0, -1) })).toBeNull();
  });
});

describe('roundFacts im Asse- und Neunen-Solo', () => {
  it.each([['asse', 'A'], ['neunen', '9']] as const)('zählt im %s-Solo keine Stiche aus vieren davon', (kind, rank) => {
    const rules = { ...DEFAULT_RULES, soli: { ...DEFAULT_RULES.soli, [kind]: true } };
    const s = createSession(['A', 'B', 'C', 'D'], { ...DEFAULT_TABLE_SETTINGS, playerCount: 4, rounds: 1, rules });
    const { config } = nextGame(s)!;
    const rng = createRng(3);
    let found = 0;
    for (let i = 0; i < 300; i++) {
      let g = createGame(config, dealHands(i));
      while (g.phase !== 'finished') g = applyAction(g, g.phase === 'reservations' ? { type: 'declare', seat: g.turn!, reservation: g.turn === 0 ? { type: 'solo', kind } : { type: 'gesund' } } : randomBotAction(g, rng)!);
      found += g.tricks.filter((t) => t.plays.every((p) => p.card.rank === rank)).length;
      const f = roundFacts(createReport(g))!;
      expect(f.seats.map((x) => (kind === 'asse' ? x.fourAces : x.emptyTricks))).toEqual([0, 0, 0, 0]);
    }
    expect(found).toBeGreaterThan(0);
  });
});
