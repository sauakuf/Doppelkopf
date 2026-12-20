import { describe, expect, it } from 'vitest';
import {
  BOT_LEVELS,
  DEFAULT_RULES,
  type BotLevel,
  type GameState,
  type Seat,
  applyAction,
  botAction,
  createGame,
  createRng,
  dealHands,
  defaultConfig,
  legalPlays,
  cardId,
  soloEstimate,
  partyWinChance,
  soloDefenseChance,
  createSession,
  nextGame,
  resolveTableSettings,
} from '../src/index.js';
import { handsWith } from './helpers.js';

function actorOf(s: GameState): Seat {
  const c = s.contract;
  if (s.phase === 'armut-geben' && c?.type === 'armut') return c.poor;
  if (s.phase === 'armut-rueckgabe' && c?.type === 'armut') return c.partner!;
  return s.turn!;
}

function playGame(seed: number, levels: BotLevel[], rules = DEFAULT_RULES): GameState {
  const rng = createRng(seed);
  const cfg = { ...defaultConfig((seed % 4) as Seat), rules, revokeAllowed: levels.map((l) => l === 'random+') as [boolean, boolean, boolean, boolean] };
  let s = createGame(cfg, dealHands(seed, rules));
  while (s.phase !== 'finished') {
    const a = botAction(s, actorOf(s), levels[actorOf(s)]!, rng);
    expect(a).not.toBeNull();
    s = applyAction(s, a!);
  }
  return s;
}

describe('botAction (Stärkestufen)', () => {
  it('jede Stufe spielt Spiele regelkonform zu Ende', () => {
    for (const level of BOT_LEVELS) {
      for (let seed = 1; seed <= (level === 'profi2' || level === 'gott' ? 2 : level === 'schwer' || level === 'mittel' || level === 'profi' ? 6 : 30); seed++) {
        const s = playGame(seed, [level, 'leicht', level, 'leicht']);
        expect(s.result!.scores.reduce((a, b) => a + b, 0)).toBe(0);
      }
    }
  }, 120_000);

  it('random+ darf falsch bedienen, aber nur mit revokeAllowed', () => {
    let s = createGame(
      { ...defaultConfig(3), revokeAllowed: [false, true, false, false] },
      handsWith({ 0: 'pik-A-1', 1: 'pik-9-1 kreuz-A-1' }),
    );
    for (const seat of [0, 1, 2, 3] as Seat[]) s = applyAction(s, { type: 'declare', seat, reservation: { type: 'gesund' } });
    s = applyAction(s, { type: 'play', seat: 0, card: 'pik-A-1' });
    expect(() => applyAction(s, { type: 'play', seat: 1, card: 'kreuz-A-1' })).not.toThrow();
    const strict = { ...s, config: { ...s.config, revokeAllowed: undefined } };
    expect(() => applyAction(strict, { type: 'play', seat: 1, card: 'kreuz-A-1' })).toThrow('Bedienpflicht');
  });

  it('schwer und mittel melden mit beiden Kreuz Damen und schwacher Hand eine Hochzeit', () => {
    const s = createGame(defaultConfig(3), handsWith({ 0: 'kreuz-D-1 kreuz-D-2 pik-9-1 pik-9-2 herz-9-1 herz-9-2 kreuz-9-1 kreuz-9-2 pik-K-1 pik-K-2 herz-K-1 herz-K-2' }));
    expect(botAction(s, 0, 'schwer')).toEqual({ type: 'declare', seat: 0, reservation: { type: 'hochzeit' } });
    expect(botAction(s, 0, 'mittel')).toEqual({ type: 'declare', seat: 0, reservation: { type: 'hochzeit' } });
  });

  it('schwer spielt mit einer sehr starken Hand ein Solo', () => {
    const s = createGame(
      defaultConfig(3),
      handsWith({ 0: 'kreuz-D-1 kreuz-D-2 pik-D-1 pik-D-2 herz-D-1 herz-D-2 karo-D-1 karo-D-2 kreuz-A-1 pik-A-1 herz-A-1 karo-A-1' }),
    );
    const a = botAction(s, 0, 'schwer')!;
    expect(a.type === 'declare' && a.reservation.type).toBe('solo');
  });

  it('schwer und mittel legen nur erlaubte Karten und nutzen kein fremdes Wissen', () => {
    // Gleiche eigene Hand und gleicher Tisch, aber andere fremde Hände: die Wahl bleibt gleich.
    const mine = 'kreuz-D-1 herz-10-1 pik-A-1 pik-9-1 karo-9-1 karo-K-1 herz-K-1 herz-9-1 kreuz-A-1 kreuz-9-1 pik-K-1 karo-B-1';
    const pick = (other: string) => {
      let s = createGame(defaultConfig(3), handsWith({ 0: mine, 1: other }));
      for (const seat of [0, 1, 2, 3] as Seat[]) s = applyAction(s, { type: 'declare', seat, reservation: { type: 'gesund' } });
      const a = botAction(s, 0, 'schwer', createRng(42))!;
      expect(a.type).toBe('play');
      expect(legalPlays(s).map((c) => `${c.suit}-${c.rank}-${c.copy}`)).toContain(a.type === 'play' ? a.card : '');
      return a;
    };
    expect(pick('kreuz-D-2 pik-D-1 pik-D-2')).toEqual(pick('herz-A-1 herz-A-2 pik-A-2'));
  });
});

describe('tills Strategien (schwer)', () => {
  const gesundAll = (s: GameState) => {
    while (s.phase === 'reservations') s = applyAction(s, { type: 'declare', seat: s.turn!, reservation: { type: 'gesund' } });
    return s;
  };

  it('Solo-Schätzung: klare Hand fast sicher, schwache Hand chancenlos', () => {
    const strong = createGame(defaultConfig(3), handsWith({ 0: 'herz-10-1 herz-10-2 kreuz-D-1 kreuz-D-2 pik-D-1 pik-D-2 herz-D-1 herz-D-2 kreuz-A-1 kreuz-A-2 pik-A-1 pik-A-2' }));
    const weak = createGame(defaultConfig(3), handsWith({ 0: 'karo-9-1 karo-9-2 herz-9-1 herz-9-2 kreuz-9-1 kreuz-9-2 pik-9-1 pik-9-2 herz-K-1 pik-K-1 kreuz-K-1 karo-K-1' }));
    expect(soloEstimate(strong, 0, 'damen', 30, createRng(1)).win).toBeGreaterThan(0.9);
    expect(soloEstimate(weak, 0, 'karo', 30, createRng(1)).win).toBeLessThan(0.1);
    // Mit der klaren Hand meldet schwer ein Solo, mit der schwachen nicht.
    const a = botAction(strong, 0, 'schwer', createRng(2));
    expect(a?.type === 'declare' && a.reservation.type).toBe('solo');
  });

  it('tills Beispielhände: Bubensolo D wird gespielt, bei C nie Karo- oder Pik-Solo', () => {
    const decide = (ids: string) => {
      const g = createGame(defaultConfig(3), handsWith({ 0: ids }));
      const a = botAction(g, 0, 'schwer', createRng(1));
      return a?.type === 'declare' && a.reservation.type === 'solo' ? a.reservation.kind : a?.type === 'declare' ? a.reservation.type : null;
    };
    expect(decide('kreuz-B-1 kreuz-B-2 pik-B-1 pik-B-2 karo-B-1 kreuz-K-1 pik-A-1 pik-10-2 pik-K-1 herz-A-1 karo-A-2 karo-10-2')).toBe('buben');
    // C: Kreuz-Solo und gesund liegen fast gleichauf, Karo- oder Pik-Solo wären schlechter.
    expect(['kreuz', 'gesund']).toContain(decide('herz-10-1 herz-10-2 kreuz-D-2 pik-D-2 herz-D-2 kreuz-B-1 pik-B-1 karo-9-1 kreuz-A-1 kreuz-A-2 kreuz-10-1 pik-10-1'));
  });

  it('Re-Ansage nach Faustregel: 7 Trümpfe, Dulle, Asse in zwei Fehlfarben', () => {
    const yes = gesundAll(createGame(defaultConfig(3), handsWith({ 0: 'kreuz-D-1 herz-10-1 karo-D-1 herz-B-1 karo-B-1 karo-10-1 karo-K-1 kreuz-A-1 pik-A-1 pik-9-1 herz-9-1 kreuz-9-1' })));
    const a = botAction(yes, 0, 'schwer', createRng(3));
    expect(a).toEqual({ type: 'announce', seat: 0, level: 're-kontra' });
    // Nur eine Fehlfarbe mit Ass: keine Ansage.
    const no = gesundAll(createGame(defaultConfig(3), handsWith({ 0: 'kreuz-D-1 herz-10-1 karo-D-1 herz-B-1 karo-B-1 karo-10-1 karo-K-1 kreuz-A-1 kreuz-9-1 pik-9-1 herz-9-1 kreuz-K-1' })));
    expect(botAction(no, 0, 'schwer', createRng(3))?.type).toBe('play');
  });

  it('Kontra gegen ein Solo nach Probespielen: früh nur als Stich-Signal, sonst so spät wie möglich', () => {
    const start = (lead: string) => {
      let s = createGame(defaultConfig(3), handsWith({
      1: 'kreuz-B-2 pik-B-2 herz-B-1 herz-B-2 karo-B-1 karo-B-2 herz-10-1 herz-10-2 kreuz-9-1 pik-9-1 karo-9-1 herz-9-1',
      0: 'kreuz-B-1 pik-B-1 kreuz-A-1 kreuz-A-2 pik-A-1 pik-A-2 herz-A-1 herz-A-2 karo-A-1 karo-A-2 kreuz-10-1 pik-10-1',
    }));
      while (s.phase === 'reservations') s = applyAction(s, { type: 'declare', seat: s.turn!, reservation: s.turn === 1 ? { type: 'solo', kind: 'buben' } : { type: 'gesund' } });
      // Der Solist kommt raus (Lustsolo), Sitz 0 sitzt im ersten Stich hinten.
      expect(s.turn).toBe(1);
      s = applyAction(s, { type: 'play', seat: 1, card: lead });
      while (s.turn !== 0) s = applyAction(s, { type: 'play', seat: s.turn!, card: cardId(legalPlays(s)[0]!) });
      return s;
    };
    // Sitz 0 holt den ersten Stich mit dem Kreuz Ass: Kontra als Signal.
    const signal = start('kreuz-9-1');
    expect(partyWinChance(signal, 0, 30, createRng(4))).toBeGreaterThan(0.75);
    expect(botAction(signal, 0, 'schwer', createRng(4))).toEqual({ type: 'announce', seat: 0, level: 're-kontra' });
    // Der Solist führt mit dem Kreuz Buben, den Stich bekommt Sitz 0 nicht: noch warten.
    expect(botAction(start('kreuz-B-2'), 0, 'schwer', createRng(4))?.type).toBe('play');
  });

  it('Kontra gegen ein Solo: wer einen Trumpf des Solisten nur unterbedient, hat nichts Höheres', () => {
    // Der Solist spielt Herz Buben aus, keiner geht drüber: Er hat also die Kreuz und Pik Buben. Kein Kontra.
    let s = createGame(defaultConfig(3), handsWith({
      1: 'kreuz-B-1 kreuz-B-2 pik-B-1 pik-B-2 herz-B-1 kreuz-A-1 kreuz-10-1 pik-A-1 herz-A-1 herz-K-1 karo-A-1 karo-10-1',
      0: 'herz-B-2 kreuz-A-2 kreuz-K-1 kreuz-9-1 pik-A-2 pik-10-1 pik-K-1 herz-A-2 herz-10-1 herz-9-1 karo-A-2 karo-K-1',
      2: 'karo-B-1 kreuz-10-2 kreuz-K-2 kreuz-D-1 pik-10-2 pik-K-2 pik-D-1 pik-9-1 herz-10-2 herz-K-2 herz-D-1 karo-9-1',
    }));
    while (s.phase === 'reservations') s = applyAction(s, { type: 'declare', seat: s.turn!, reservation: s.turn === 1 ? { type: 'solo', kind: 'buben' } : { type: 'gesund' } });
    const play = (card: string) => (s = applyAction(s, { type: 'play', seat: s.turn!, card }));
    for (const c of ['herz-B-1', 'karo-B-1', 'karo-B-2', 'herz-B-2', 'kreuz-A-1']) play(c);
    while (s.turn !== 0) play(cardId(legalPlays(s)[0]!));
    // Letzte Gelegenheit für Kontra: Sitz 0 hat noch 11 Karten.
    expect(s.hands[0]!.length).toBe(11);
    expect(soloDefenseChance(s, 0, createRng(1))!).toBeLessThan(0.75);
    expect(botAction(s, 0, 'schwer', createRng(1))?.type).toBe('play');
  });

  it('Pflichtsolo im letzten Viertel der Runde: kein starkes Blatt beim Solisten unterstellt', () => {
    const base = createGame({ ...defaultConfig(3), dealsLeft: 2, totalDeals: 16 }, handsWith({ 0: 'kreuz-B-1 pik-B-1 kreuz-A-1 kreuz-A-2 pik-A-1 pik-A-2 herz-A-1 herz-A-2 karo-A-1 karo-A-2 kreuz-10-1 pik-10-1' }));
    const s = { ...base, phase: 'playing' as const, turn: 0 as Seat, parties: ['kontra', 're', 'kontra', 'kontra'] as GameState['parties'], contract: { type: 'solo' as const, soloist: 1 as Seat, kind: 'buben' as const, pflicht: true, vorgefuehrt: false } };
    expect(soloDefenseChance(s, 0, createRng(5))).toBe(partyWinChance(s, 0, 30, createRng(5)));
  });

  it('die Spielrunde sagt den Computern, wie viele Spiele noch kommen', () => {
    const session = createSession(['Du'], resolveTableSettings({ playerCount: 1, rounds: 4 }));
    expect(nextGame(session)!.config.dealsLeft).toBe(15);
    expect(nextGame(session)!.config.totalDeals).toBe(16);
  });
});
