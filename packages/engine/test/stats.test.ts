import { describe, expect, it } from 'vitest';
import {
  type GameState,
  type SessionState,
  STAT_MODES,
  applyAction,
  botAction,
  createGame,
  createRng,
  createSession,
  dealHands,
  defaultConfig,
  goalEyes,
  randomBotAction,
  mergeStats,
  nextGame,
  recordGame,
  resolveTableSettings,
  sessionStats,
  statMode,
  totalOf,
} from '../src/index.js';

function playSession(rounds: number, seed0: number): SessionState {
  let session = createSession(['Du'], resolveTableSettings({ playerCount: 1, rounds, rules: { pflichtsolo: false } }));
  let seed = seed0;
  for (let next = nextGame(session); next; next = nextGame(session)) {
    const rng = createRng(seed);
    let g: GameState = createGame(next.config, dealHands(seed++, next.config.rules));
    while (g.phase !== 'finished') {
      const c = g.contract;
      const actor = g.phase === 'armut-geben' && c?.type === 'armut' ? c.poor : g.phase === 'armut-rueckgabe' && c?.type === 'armut' ? c.partner! : g.turn!;
      g = applyAction(g, botAction(g, actor, 'mittel', rng)!);
    }
    session = recordGame(session, g, next);
  }
  return session;
}

describe('Statistik', () => {
  it('Rollen: Solist und Gegner, Armut selbst, angenommen und als Gegner', () => {
    expect(statMode({ type: 'solo', soloist: 2, kind: 'buben', pflicht: false, vorgefuehrt: false }, 2)).toBe('solo-solist');
    expect(statMode({ type: 'solo', soloist: 2, kind: 'buben', pflicht: false, vorgefuehrt: false }, 1)).toBe('solo-gegner');
    expect(statMode({ type: 'stille-hochzeit', soloist: 0 }, 0)).toBe('solo-solist');
    const armut = { type: 'armut', poor: 1, partner: 3, cardCount: 3 } as const;
    expect([0, 1, 2, 3].map((s) => statMode(armut, s as 0))).toEqual(['armut-gegner', 'armut-arm', 'armut-gegner', 'armut-partner']);
    expect(statMode({ type: 'geschmissen', seat: 0, reason: 'schmeissen' }, 0)).toBeNull();
  });

  it('passt zur Runde: Spiele, Punkte und Ansagen stimmen mit den Berichten überein', () => {
    const session = playSession(2, 11);
    const stats = sessionStats(session);
    expect(stats.map((p) => p.name)[0]).toBe('Du');
    const played = session.games.filter((g) => g.report.contract.type !== 'geschmissen' && g.report.result.scoring !== 'kein-spiel');
    // Jeder Spieler hat in jedem Spiel genau eine Rolle; Punkte ergeben die Summen der Runde.
    expect(stats.reduce((a, p) => a + totalOf(p).games, 0)).toBe(played.length * 4);
    stats.forEach((p, i) => expect(totalOf(p).points).toBe(session.totals[i]));
    for (const p of stats) {
      const t = totalOf(p);
      expect(t.announcedLost).toBeLessThanOrEqual(t.announced);
      expect(t.absagen).toBeLessThanOrEqual(t.announced);
      expect(t.leadWon).toBeLessThanOrEqual(t.lead);
      expect(t.lead).toBeLessThanOrEqual(t.announced);
    }
    // Zahl der Spiele mit Ansage je Sitz direkt aus den Berichten.
    const direct = played.reduce((a, g) => a + new Set(g.report.actions.filter((x) => x.type === 'announce').map((x) => g.seatPlayers[x.seat])).size, 0);
    expect(stats.reduce((a, p) => a + totalOf(p).announced, 0)).toBe(direct);
  });

  it('online: „Du“ ist der eigene Teilnehmer, nicht immer der erste', () => {
    const played = playSession(2, 11);
    const session = { ...played, players: played.players.map((p, i) => (i === 0 ? { ...p, name: 'Till' } : p)) };
    const names = sessionStats(session, 'Du', 2).map((p) => p.name);
    expect(names[2]).toBe('Du');
    expect(names[0]).toBe('Till');
    expect(names.filter((n) => n === 'Du')).toHaveLength(1);
  });

  it('mehrere Runden zusammenfassen: gleiche Namen werden addiert', () => {
    const a = sessionStats(playSession(1, 3));
    const b = sessionStats(playSession(1, 40));
    const m = mergeStats(a, b);
    const du = m.find((p) => p.name === 'Du')!;
    for (const mode of STAT_MODES) expect(du.modes[mode].games).toBe(a[0]!.modes[mode].games + b[0]!.modes[mode].games);
  });
});

describe('Siegziel nach Ansagen (für die Probespiele)', () => {
  it('goalEyes stimmt mit der Abrechnung überein (zufällige Spiele mit vielen Ansagen)', () => {
    let checked = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const rng = createRng(seed);
      let g: GameState = createGame(defaultConfig((seed % 4) as 0), dealHands(seed));
      while (g.phase !== 'finished') g = applyAction(g, randomBotAction(g, rng, { announceRate: 0.25, reservationRate: 0.1 })!);
      const r = g.result!;
      if (r.scoring === 'kein-spiel' || r.tricks.re === 0 || r.tricks.kontra === 0) continue;
      for (const party of ['re', 'kontra'] as const) expect(r.eyes[party] >= goalEyes(g, party), `Spiel ${seed}, ${party}`).toBe(r.winner === party);
      checked++;
    }
    expect(checked).toBeGreaterThan(300);
  });
});
