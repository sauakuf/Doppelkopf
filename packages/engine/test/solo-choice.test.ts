import { describe, expect, it } from 'vitest';
import { pflichtCost, realSoloPoints } from '../src/solo-choice.js';
import { DEFAULT_RULES, type Seat, applyAction, botAction, checkAnnouncement, createGame, createRng, defaultConfig, legalReservations } from '../src/index.js';
import { handsWith } from './helpers.js';

const config = (dealsLeft: number, totalDeals = 16) => ({ ...defaultConfig(3), dealsLeft, totalDeals });

describe('Solo-Wahl des Profis', () => {
  it('ein offenes Pflichtsolo kostet umso weniger, je mehr Spiele noch kommen', () => {
    const costs = [0, 1, 4, 8, 15].map((n) => pflichtCost(config(n)));
    expect(costs[0]).toBe(-4); // letztes Spiel: die Strafpunkte aus vier Runden
    for (let i = 1; i < costs.length; i++) expect(costs[i]!).toBeGreaterThan(costs[i - 1]!);
    expect(costs[4]).toBeLessThan(0);
    expect(pflichtCost(config(0, 64))).toBe(-16);
  });

  it('rechnet die Schätzung für Soli herunter', () => {
    expect(realSoloPoints('herz', 0)).toBeLessThan(-2);
    expect(realSoloPoints('herz', 5)).toBeGreaterThan(3);
  });

  // tills Spiel: Herz-Solo mit geschätzt 25 % Gewinnchance, verloren mit 34 Augen.
  const gecko = 'kreuz-D-1 kreuz-D-2 herz-D-1 kreuz-B-1 karo-B-1 karo-B-2 herz-A-1 herz-A-2 herz-9-1 pik-A-1 kreuz-10-1 karo-9-1';
  const choose = (hand: string, dealsLeft: number, extra = {}) => {
    const rules = { ...DEFAULT_RULES, pflichtsolo: true };
    const g = createGame({ ...config(dealsLeft), rules, owesPflichtsolo: [true, false, false, false], ...extra }, handsWith({ 0: hand }));
    const a = botAction(g, 0, 'profi', createRng(1));
    return a?.type === 'declare' ? a.reservation.type : null;
  };

  it('spielt das Pflichtsolo mit schwachem Blatt nicht, solange noch Spiele kommen', () => {
    expect(choose(gecko, 4)).toBe('hochzeit');
  });

  it('spielt ein starkes Solo auch früh in der Runde', () => {
    expect(choose('herz-10-1 herz-10-2 kreuz-D-1 kreuz-D-2 pik-D-1 pik-D-2 herz-D-1 herz-D-2 kreuz-A-1 kreuz-A-2 pik-A-1 pik-A-2', 15)).toBe('solo');
  });

  it('meldet bei der Vorführung auch mit schwachem Blatt ein Solo', () => {
    const rules = { ...DEFAULT_RULES, pflichtsolo: true, pflichtsoloMode: 'vorfuehrung' as const };
    expect(choose(gecko, 0, { rules, forcedSoloist: 0 })).toBe('solo');
  });

  it('sagt im Bubensolo Re an, wenn die Probespiele klar gewinnen, sonst nicht', () => {
    const announces = (hand: string) => {
      let s = createGame(defaultConfig(3), handsWith({ 0: hand }));
      while (s.phase === 'reservations') {
        const seat = s.turn as Seat;
        const reservation = legalReservations(s, seat).find((r) => (seat === 0 ? r.type === 'solo' && r.kind === 'buben' : r.type === 'gesund'))!;
        s = applyAction(s, { type: 'declare', seat, reservation });
      }
      while (checkAnnouncement(s, 0, 're-kontra') === null && !s.announcements.some((a) => a.seat === 0)) s = applyAction(s, botAction(s, s.turn!, 'profi', createRng(s.actions.length))!);
      return s.announcements.some((a) => a.seat === 0);
    };
    expect(announces('kreuz-B-1 kreuz-B-2 pik-B-1 pik-B-2 herz-B-1 herz-B-2 kreuz-A-1 kreuz-A-2 pik-A-1 pik-A-2 herz-A-1 herz-A-2')).toBe(true);
    expect(announces('karo-B-1 karo-B-2 pik-9-1 pik-9-2 herz-K-1 herz-K-2 kreuz-9-1 kreuz-K-2 karo-9-1 karo-K-2 herz-9-1 herz-D-2')).toBe(false);
  });
});
