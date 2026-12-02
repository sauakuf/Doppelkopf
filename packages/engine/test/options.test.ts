import { describe, expect, it } from 'vitest';
import {
  DDV_RULES,
  DEFAULT_RULES,
  DEFAULT_TABLE_SETTINGS,
  type GameState,
  type RuleSet,
  type Seat,
  createDeck,
  createGame,
  currentWinningPlayIndex,
  dealHands,
  defaultConfig,
  legalAnnouncements,
  resolveTableSettings,
  sumEyes,
  trickWinnerIndex,
  validateTableSettings,
} from '../src/index.js';
import { autoPlay, cards, declareAll, playId } from './helpers.js';

const NO_NINES: RuleSet = { ...DEFAULT_RULES, withNines: false };

describe('Standardeinstellungen', () => {
  it('entsprechen den Wünschen für die finale Version', () => {
    const d = DEFAULT_TABLE_SETTINGS;
    expect(d.playerCount).toBe(4);
    expect(d.rounds).toBe(16);
    expect(d.display).toEqual({ showRoundPoints: false, highlightHighestCard: true, showGamePoints: true });
    expect(d.rules).toMatchObject({
      withNines: true,
      secondDulleBeatsFirst: true,
      dulleExceptLastTrick: true,
      maxSchwein: 'wildsau',
      schweinRanks: { schwein: 'A', superschwein: '10', hyperschwein: 'K', wildsau: '9' },
      armut3: true,
      armut4: true,
      schmeissenVolle: true,
      schmeissenNeunen: true,
      schmeissenNichtsUeberHerzBube: false,
      pflichtsolo: true,
      pflichtsoloMode: 'strafpunkte',
      announcementsDouble: false,
      onePointPerAnnouncement: true,
      specials: {
        doppelkopf: 'alle',
        karlchen: 'ohne-soli',
        karlchenGefangen: 'ohne-soli',
        fuchsGefangen: 'ohne-soli',
        fuchsAmSchwanz: 'ohne-soli',
      },
    });
    const on = Object.entries(d.rules.soli).filter(([, v]) => v).map(([k]) => k);
    expect(on).toEqual(['normal', 'karo', 'herz', 'pik', 'kreuz', 'rein-karo', 'rein-herz', 'rein-pik', 'rein-kreuz', 'damen', 'buben', 'fleischlos']);
    expect(validateTableSettings(d)).toEqual([]);
  });

  it('ergänzt Teilangaben und prüft Grenzen', () => {
    const s = resolveTableSettings({ rounds: 32, rules: { withNines: false, soli: { koehler: true } } });
    expect(s.rules.withNines).toBe(false);
    expect(s.rules.secondDulleBeatsFirst).toBe(true);
    expect(s.rules.soli.koehler).toBe(true);
    expect(s.rules.soli.damen).toBe(true);
    expect(validateTableSettings(s)).toEqual([]);
    expect(validateTableSettings(resolveTableSettings({ playerCount: 8, rounds: 3 }))).toHaveLength(2);
    expect(validateTableSettings(resolveTableSettings({ playerCount: 0 }))).toHaveLength(1);
    expect(
      validateTableSettings(resolveTableSettings({ rules: { secondDulleBeatsFirst: false, dulleExceptLastTrick: true } })),
    ).toHaveLength(1);
    expect(validateTableSettings(resolveTableSettings({ rules: { schweinRanks: { superschwein: 'A' } } }))).toHaveLength(1);
  });
});

describe('Zweite Dulle sticht die erste', () => {
  const two = cards('herz-10-1 kreuz-D-1 herz-10-2 karo-9-1');

  it('als Option der Stichauswertung', () => {
    expect(trickWinnerIndex(two, 'karo')).toBe(0);
    expect(trickWinnerIndex(two, 'karo', { secondDulleBeatsFirst: true })).toBe(2);
    // Gilt nur für die Dulle, nicht für andere gleiche Karten
    expect(trickWinnerIndex(cards('kreuz-D-1 kreuz-D-2 karo-9-1 karo-9-2'), 'karo', { secondDulleBeatsFirst: true })).toBe(0);
    // Im Damensolo ist die Herz 10 keine Dulle
    expect(trickWinnerIndex(cards('herz-10-1 herz-10-2 herz-K-1 herz-9-1'), 'damen', { secondDulleBeatsFirst: true })).toBe(0);
  });

  const withTrick = (rules: RuleSet, completedTricks: number): GameState => {
    const s = declareAll(createGame(defaultConfig(0, rules), dealHands(3, rules)));
    return {
      ...s,
      tricks: Array.from({ length: completedTricks }, () => s.tricks[0]!),
      currentTrick: { leader: 1, plays: two.map((card, i) => ({ seat: ((1 + i) % 4) as Seat, card })) },
    };
  };

  it('im Spiel: zweite gewinnt, außer im letzten Stich', () => {
    expect(currentWinningPlayIndex(withTrick(DEFAULT_RULES, 0))).toBe(2);
    expect(currentWinningPlayIndex(withTrick(DEFAULT_RULES, 11))).toBe(0);
    expect(currentWinningPlayIndex(withTrick({ ...DEFAULT_RULES, dulleExceptLastTrick: false }, 11))).toBe(2);
    expect(currentWinningPlayIndex(withTrick(DDV_RULES, 0))).toBe(0);
    expect(currentWinningPlayIndex(withTrick(NO_NINES, 9))).toBe(0);
    expect(currentWinningPlayIndex(withTrick(NO_NINES, 8))).toBe(2);
  });

  it('wirkt beim tatsächlichen Ausspielen', () => {
    const hands = (rules: RuleSet) => dealHands(3, rules);
    for (const [rules, expected] of [[DEFAULT_RULES, 2], [DDV_RULES, 1]] as const) {
      // Sitz 1 (Vorhand) und Sitz 2 bekommen je eine Dulle
      const h = hands(rules).map((x) => x.slice());
      const swap = (seat: number, id: string) => {
        const from = h.findIndex((x) => x.some((c) => `${c.suit}-${c.rank}-${c.copy}` === id));
        const i = h[from]!.findIndex((c) => `${c.suit}-${c.rank}-${c.copy}` === id);
        const card = h[from]![i]!;
        h[from]![i] = h[seat]![0]!;
        h[seat]![0] = card;
      };
      swap(1, 'herz-10-1');
      swap(2, 'herz-10-2');
      let s = declareAll(createGame(defaultConfig(0, rules), h));
      expect(s.contract!.type).not.toBe('solo');
      s = playId(playId(s, 'herz-10-1'), 'herz-10-2');
      s = autoPlay(s, (x) => x.tricks.length === 1);
      expect(s.tricks[0]!.winner).toBe(expected);
    }
  });
});

describe('Ohne Neunen', () => {
  it('40 Karten, 10 je Spieler, weiterhin 240 Augen', () => {
    expect(createDeck(false)).toHaveLength(40);
    expect(sumEyes(createDeck(false))).toBe(240);
    const hands = dealHands(9, NO_NINES);
    expect(hands.map((h) => h.length)).toEqual([10, 10, 10, 10]);
    expect(hands.flat().some((c) => c.rank === '9')).toBe(false);
  });

  it('Hände mit Neunen werden abgelehnt', () => {
    expect(() => createGame(defaultConfig(0, NO_NINES), dealHands(9, DEFAULT_RULES))).toThrow(/10 Karten/);
  });

  it('Spiel mit 10 Stichen und um 2 Karten früheren Ansagefristen', () => {
    let s = declareAll(createGame(defaultConfig(0, NO_NINES), dealHands(9, NO_NINES)));
    if (s.contract!.type !== 'normal') throw new Error('Testhand sollte ein Normalspiel ergeben');
    const re = s.parties.indexOf('re') as Seat;
    const atCards = (n: number) => autoPlay(s, (x) => x.hands[re]!.length === n);
    expect(legalAnnouncements(atCards(9), re)).toContain('re-kontra');
    expect(legalAnnouncements(atCards(8), re)).toEqual([]);
    s = autoPlay(s);
    expect(s.tricks).toHaveLength(10);
    expect(s.result!.eyes.re + s.result!.eyes.kontra).toBe(240);
  });
});
