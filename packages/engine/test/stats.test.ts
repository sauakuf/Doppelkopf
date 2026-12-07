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

  it('mehrere Runden zusammenfassen: gleiche Namen werden addiert', () => {
    const a = sessionStats(playSession(1, 3));
    const b = sessionStats(playSession(1, 40));
    const m = mergeStats(a, b);
    const du = m.find((p) => p.name === 'Du')!;
    for (const mode of STAT_MODES) expect(du.modes[mode].games).toBe(a[0]!.modes[mode].games + b[0]!.modes[mode].games);
  });
});
