import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RULES,
  type GameAction,
  type GameState,
  type Seat,
  applyAction,
  botAction,
  createGame,
  createReport,
  createRng,
  dealHands,
  defaultConfig,
  isSoloScoring,
  replayReport,
  resolveTableSettings,
  validateTableSettings,
} from '../src/index.js';
import { autoPlay, declareAll } from './helpers.js';

const cfg = (rules = DEFAULT_RULES) => defaultConfig(0, rules);

function finishedGame(seed = 3): GameState {
  return autoPlay(declareAll(createGame(cfg(), dealHands(seed))));
}

describe('Spielbericht', () => {
  it('nur für beendete Spiele', () => {
    expect(() => createReport(createGame(cfg(), dealHands(1)))).toThrow(/beendet/);
  });

  it('lehnt unbekannte Versionen und verfälschte Ergebnisse ab', () => {
    const report = createReport(finishedGame());
    expect(replayReport(report).phase).toBe('finished');
    expect(() => replayReport({ ...report, formatVersion: 99 as never })).toThrow(/Berichtsversion/);
    const forged = JSON.parse(JSON.stringify(report)) as typeof report;
    forged.result.scores[0] += 1;
    expect(() => replayReport(forged)).toThrow(/inkonsistent/);
  });
});

describe('Tischeinstellungen prüfen', () => {
  it('meldet jede ungültige Regel', () => {
    const bad = resolveTableSettings({
      playerCount: 0,
      rounds: 40,
      rules: {
        secondDulleBeatsFirst: false,
        dulleExceptLastTrick: true,
        pflichtsolo: true,
        pflichtsoloPenaltyPerRound: -1,
        soli: Object.fromEntries(Object.keys(DEFAULT_RULES.soli).map((k) => [k, false])),
        schweinRanks: { schwein: 'A', superschwein: 'A' },
      },
    });
    expect(validateTableSettings(bad)).toHaveLength(6);
    expect(validateTableSettings(resolveTableSettings())).toEqual([]);
  });
});

describe('ungültige Aktionen', () => {
  it('unbekannte Aktion und unbekannte Meldung werden abgelehnt', () => {
    const s = createGame(cfg(), dealHands(2));
    expect(() => applyAction(s, { type: 'quatsch' } as unknown as GameAction)).toThrow(/Unbekannte Aktion/);
    expect(() => applyAction(s, { type: 'declare', seat: s.turn!, reservation: { type: 'quatsch' } as never })).toThrow(/Unbekannte Meldung/);
  });

  it('ein abgelehnter Zug verändert den Zustand nicht', () => {
    const s = declareAll(createGame(cfg(), dealHands(2)));
    const before = JSON.stringify(s);
    const other = ((s.turn! + 1) % 4) as Seat;
    expect(() => applyAction(s, { type: 'play', seat: other, card: 'kreuz-A-1' })).toThrow();
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe('Schweine ohne Neunen', () => {
  it('eine Stufe auf Karo 9 gibt es ohne Neunen nicht; die Stufen darunter gelten', () => {
    const rules = { ...DEFAULT_RULES, withNines: false, schweineStacked: false };
    const hands = dealHands(9, rules).map((h) => h.slice());
    // Seat 1 bekommt beide Karo Asse und beide Karo Zehnen (getauscht gegen andere Karten).
    for (const id of ['karo-A-1', 'karo-A-2', 'karo-10-1', 'karo-10-2']) {
      const [suit, rank, copy] = id.split('-');
      const owner = hands.findIndex((h) => h.some((c) => c.suit === suit && c.rank === rank && String(c.copy) === copy));
      if (owner === 1) continue;
      const i = hands[owner]!.findIndex((c) => c.suit === suit && c.rank === rank && String(c.copy) === copy);
      const j = hands[1]!.findIndex((c) => !(c.suit === 'karo' && (c.rank === 'A' || c.rank === '10')));
      [hands[owner]![i], hands[1]![j]] = [hands[1]![j]!, hands[owner]![i]!];
    }
    const s = declareAll(createGame(defaultConfig(0, rules), hands));
    expect([...s.schweine, ...(s.pendingSchweine ?? [])].map((x) => x.level).sort()).toEqual(['schwein', 'superschwein']);
  });
});

describe('Hochzeit ohne Partner', () => {
  it('wird wie ein Solo gewertet, eine geklärte nicht', () => {
    expect(isSoloScoring({ type: 'hochzeit', hochzeiter: 1, clarifiedAtTrick: 3, partner: null })).toBe(true);
    expect(isSoloScoring({ type: 'hochzeit', hochzeiter: 1, clarifiedAtTrick: null, partner: null })).toBe(false);
    expect(isSoloScoring({ type: 'hochzeit', hochzeiter: 1, clarifiedAtTrick: 2, partner: 3 })).toBe(false);
    expect(isSoloScoring({ type: 'normal' })).toBe(false);
  });
});

describe('Computergegner', () => {
  it('spielen mit gleichem Zufall gleich (nachvollziehbare Partien)', () => {
    const run = () => {
      let s = createGame(cfg(), dealHands(11));
      const rng = createRng(5);
      const actions: GameAction[] = [];
      for (let i = 0; i < 500 && s.phase !== 'finished'; i++) {
        const c = s.contract;
        const seat = (s.phase === 'armut-geben' && c?.type === 'armut' ? c.poor : s.phase === 'armut-rueckgabe' && c?.type === 'armut' ? c.partner : s.turn) as Seat;
        const a = botAction(s, seat, 'schwer', rng);
        if (!a) break;
        actions.push(a);
        s = applyAction(s, a);
      }
      return { actions, phase: s.phase };
    };
    const a = run();
    expect(a.phase).toBe('finished');
    expect(run().actions).toEqual(a.actions);
  });

  it('wer nicht am Zug ist, bekommt keinen Zug vorgeschlagen', () => {
    const s = declareAll(createGame(cfg(), dealHands(4)));
    const other = ((s.turn! + 1) % 4) as Seat;
    for (const level of ['random', 'random+', 'mittel', 'schwer'] as const) expect(botAction(s, other, level)).toBeNull();
  });
});
