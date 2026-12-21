import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RULES,
  type GameConfig,
  type RuleSet,
  createDeck,
  createGame,
  defaultConfig,
  isTrump,
  legalReservations,
  parseCardId,
  pigActivation,
  trumpOrder,
  botAction,
  visibleSchweine,
} from '../src/index.js';
import { act, autoPlay, declareAll, handsWith, playId } from './helpers.js';

const cfg = (rules: Partial<RuleSet> = {}, over: Partial<GameConfig> = {}): GameConfig => ({
  ...defaultConfig(0, { ...DEFAULT_RULES, ...rules }),
  ...over,
});
const types = (rs: { type: string }[]) => [...new Set(rs.map((r) => r.type))];

describe('Weitere Soli', () => {
  const count = (scheme: Parameters<typeof isTrump>[1]) => createDeck().filter((c) => isTrump(c, scheme)).length;

  it('Trumpfanzahl und Reihenfolge', () => {
    expect(count('rein-herz')).toBe(12);
    expect(count('buben-damen')).toBe(16);
    expect(count('koehler')).toBe(24);
    expect(count('asse')).toBe(8);
    expect(count('neunen')).toBe(8);
    expect(trumpOrder('rein-herz').map((f) => f.rank)).toEqual(['A', '10', 'K', 'D', 'B', '9']);
    expect(trumpOrder('koehler').map((f) => `${f.suit}-${f.rank}`).slice(0, 5)).toEqual([
      'kreuz-K', 'pik-K', 'herz-K', 'karo-K', 'kreuz-D',
    ]);
    expect(trumpOrder('zehnen')[0]).toEqual({ suit: 'kreuz', rank: '10' });
  });

  it('nur erlaubte Soli dürfen gemeldet werden', () => {
    const s = createGame(cfg(), handsWith({}));
    const soli = legalReservations(s, 1).flatMap((r) => (r.type === 'solo' ? [r.kind] : []));
    expect(soli).toEqual(['normal', 'karo', 'herz', 'pik', 'kreuz', 'rein-karo', 'rein-herz', 'rein-pik', 'rein-kreuz', 'damen', 'buben', 'fleischlos']);
    expect(() => act(s, { type: 'declare', seat: 1, reservation: { type: 'solo', kind: 'koehler' } })).toThrow(/nicht erlaubt/);
    const all = { ...DEFAULT_RULES.soli, koehler: true, neunen: true };
    expect(legalReservations(createGame(cfg({ soli: all }), handsWith({})), 1).some((r) => r.type === 'solo' && r.kind === 'koehler')).toBe(true);
  });
});

describe('Schweine', () => {
  // Kreuz Damen getrennt, Karo-Karten so verteilt, dass nur Sitz 2 ein Schwein (beide Karo Asse) hat.
  const base = {
    1: 'herz-10-1',
    2: 'karo-A-1 karo-A-2',
    3: 'kreuz-D-1 karo-10-1 karo-K-1 karo-9-1',
    0: 'kreuz-D-2 karo-10-2 karo-K-2 karo-9-2',
  } as const;

  describe('Superschwein erst durch Abstechen (till)', () => {
    // Sitz 1 spielt auf (Geber 0); Sitz 2 hat das Schwein, Sitz 3 beide Karo Zehnen.
    const hands = handsWith({ 1: 'karo-K-1 karo-K-2 karo-B-1', 2: 'karo-A-1 karo-A-2 karo-B-2', 3: 'kreuz-D-1 karo-10-1 karo-10-2', 0: 'kreuz-D-2 karo-9-1 karo-9-2' });
    const start = () => declareAll(createGame(cfg({ maxSchwein: 'superschwein' }), hands));

    it('am Anfang gilt nur das Schwein, die Karo Zehnen warten', () => {
      const s = start();
      expect(s.schweine.map((x) => x.level)).toEqual(['schwein']);
      expect(s.pendingSchweine!.map((x) => `${x.level}@${x.holder}`)).toEqual(['superschwein@3']);
    });

    it('erste Zehn auf das Schwein: Superschwein sticht es und gilt ab jetzt', () => {
      let s = start();
      s = playId(s, 'karo-K-1');
      s = playId(s, 'karo-A-1');
      s = playId(s, 'karo-10-1');
      expect(s.schweine.map((x) => x.level)).toEqual(['superschwein', 'schwein']);
      expect(s.pendingSchweine).toEqual([]);
      s = playId(s, 'karo-9-1');
      expect(s.tricks[0]!.winner).toBe(3);
    });

    it('erste Zehn ohne Schwein im Stich: beide bleiben normale Karo Zehnen', () => {
      let s = start();
      s = playId(s, 'karo-K-1');
      s = playId(s, 'karo-B-2');
      s = playId(s, 'karo-10-1');
      expect(s.pendingSchweine).toEqual([]);
      s = playId(s, 'karo-9-1');
      expect(s.tricks[0]!.winner).toBe(2); // Karo Bube sticht Karo 10
      // Später: Die zweite Zehn auf das Schwein bleibt eine Karo 10, das Schwein gewinnt.
      s = playId(s, 'karo-A-1');
      s = playId(s, 'karo-10-2');
      expect(s.schweine.map((x) => x.level)).toEqual(['schwein']);
      s = playId(s, 'karo-9-2');
      s = playId(s, 'karo-K-2');
      expect(s.tricks[1]!.winner).toBe(2);
    });

    it('der Computer sticht das Schwein mit der ersten Zehn ab', () => {
      let s = start();
      s = playId(s, 'karo-K-1');
      s = playId(s, 'karo-A-1');
      for (const level of ['leicht', 'mittel', 'schwer'] as const) expect(botAction(s, 3, level, () => 0.5)).toEqual({ type: 'play', seat: 3, card: 'karo-10-1' });
    });

    it('erste Zehn auf das zweite Schwein: kein Superschwein', () => {
      let s = start();
      for (const id of ['karo-K-1', 'karo-A-1', 'kreuz-D-1', 'karo-9-1', 'karo-A-2']) s = playId(s, id);
      expect(s.turn).toBe(3);
      expect(pigActivation(s, 3, parseCardId('karo-10-1'))).toBe('drop');
      s = playId(s, 'karo-10-1');
      expect(s.schweine.map((x) => x.level)).toEqual(['schwein']);
      expect(s.pendingSchweine).toEqual([]);
      s = playId(s, 'karo-9-2');
      s = playId(s, 'karo-K-2');
      expect(s.tricks[1]!.winner).toBe(2);
    });

    it('Hyperschwein und Wildsau: alle Stufen der Reihe nach im selben Stich, jeweils die erste Karte', () => {
      const chain = handsWith({ 1: 'karo-A-1 karo-A-2', 2: 'karo-10-1 karo-10-2 karo-B-1', 3: 'karo-K-1 karo-K-2 kreuz-D-1', 0: 'karo-9-1 karo-9-2 kreuz-D-2' });
      const deal = () => declareAll(createGame(cfg(), chain));
      let s = deal();
      for (const id of ['karo-A-1', 'karo-10-1', 'karo-K-1', 'karo-9-1']) s = playId(s, id);
      expect(s.schweine.map((x) => x.level)).toEqual(['wildsau', 'hyperschwein', 'superschwein', 'schwein']);
      expect(s.tricks[0]!.winner).toBe(0);
      // Fehlt im Stich eine Stufe, gibt es auch die darüber nicht.
      s = deal();
      for (const id of ['karo-A-1', 'karo-B-1', 'karo-K-1', 'karo-9-1']) s = playId(s, id);
      expect(s.schweine.map((x) => x.level)).toEqual(['schwein']);
      expect(s.tricks[0]!.winner).toBe(1);
      // Superschwein gilt schon aus dem ersten Stich: Der König auf die zweite Zehn ist kein Hyperschwein.
      s = deal();
      for (const id of ['karo-A-1', 'karo-10-1', 'kreuz-D-1', 'kreuz-D-2', 'karo-10-2', 'karo-K-1']) s = playId(s, id);
      expect(s.schweine.map((x) => x.level)).toEqual(['superschwein', 'schwein']);
    });

    it('andere sehen das wartende Superschwein nicht', () => {
      const s = start();
      expect(visibleSchweine(s, 1).pendingSchweine).toEqual([]);
      expect(visibleSchweine(s, 3).pendingSchweine!.length).toBe(1);
    });
  });

  it('Schwein sticht die Dulle', () => {
    let s = declareAll(createGame(cfg(), handsWith(base)));
    expect(s.schweine).toEqual([{ suit: 'karo', rank: 'A', level: 'schwein', holder: 2 }]);
    s = playId(s, 'herz-10-1');
    s = playId(s, 'karo-A-1');
    s = autoPlay(s, (x) => x.tricks.length === 1);
    expect(s.tricks[0]!.winner).toBe(2);
  });

  it('Stufen bauen aufeinander auf: keine Wildsau ohne Super- und Hyperschwein', () => {
    const hands = handsWith({ ...base, 3: 'kreuz-D-1 karo-10-1 karo-K-1', 0: 'kreuz-D-2 karo-10-2 karo-K-2 karo-9-1 karo-9-2' });
    expect(declareAll(createGame(cfg(), hands)).schweine.map((x) => x.level)).toEqual(['schwein']);
    const chain = handsWith({ 1: 'herz-10-1 karo-K-1 karo-K-2 karo-9-1 karo-9-2', 2: 'karo-A-1 karo-A-2', 3: 'kreuz-D-1 karo-10-1 karo-10-2', 0: 'kreuz-D-2' });
    const c = declareAll(createGame(cfg(), chain));
    // Aktiv ist zunächst nur das Schwein; die höheren Stufen warten aufs Abstechen.
    expect(c.schweine.map((x) => `${x.level}@${x.holder}`)).toEqual(['schwein@2']);
    expect(c.pendingSchweine!.map((x) => `${x.level}@${x.holder}`)).toEqual(['wildsau@1', 'hyperschwein@1', 'superschwein@3']);
    const noSchwein = handsWith({ 1: 'karo-A-1 karo-9-1 karo-9-2', 2: 'karo-A-2', 3: 'kreuz-D-1', 0: 'kreuz-D-2' });
    expect(declareAll(createGame(cfg(), noSchwein)).schweine).toEqual([]);
  });

  it('Wildsau über Schwein, Stufen über dem Maximum gelten nicht (Stufen einzeln)', () => {
    const hands = handsWith({ ...base, 3: 'kreuz-D-1 karo-10-1 karo-K-1', 0: 'kreuz-D-2 karo-10-2 karo-K-2 karo-9-1 karo-9-2' });
    const single = (r: Partial<RuleSet> = {}) => cfg({ schweineStacked: false, ...r });
    const s = declareAll(createGame(single(), hands));
    expect(s.schweine.map((x) => `${x.level}@${x.holder}`)).toEqual(['wildsau@0', 'schwein@2']);
    const limited = declareAll(createGame(single({ maxSchwein: 'hyperschwein' }), hands));
    expect(limited.schweine.map((x) => x.level)).toEqual(['schwein']);
    const none = declareAll(createGame(single({ maxSchwein: null }), hands));
    expect(none.schweine).toEqual([]);
  });

  it('Schwein-Karten sind einstellbar; im Solo nur beim normalen Solo', () => {
    const hands = handsWith(base);
    const s = declareAll(createGame(cfg({ schweineStacked: false, schweinRanks: { schwein: 'K', superschwein: '10', hyperschwein: 'A', wildsau: '9' } }), hands));
    expect(s.schweine.map((x) => `${x.level}:${x.rank}`)).toEqual(['hyperschwein:A']);
    const farbsolo = declareAll(createGame(cfg(), hands), { 1: { type: 'solo', kind: 'karo' } });
    expect(farbsolo.schweine).toEqual([]);
    // Nur im "normalen" Solo gelten Schweine
    const solo = declareAll(createGame(cfg(), hands), { 1: { type: 'solo', kind: 'normal' } });
    expect(solo.schweine.map((x) => x.level)).toEqual(['schwein']);
    expect(declareAll(createGame(cfg(), hands), { 1: { type: 'solo', kind: 'damen' } }).schweine).toEqual([]);
  });
});

describe('Schmeißen', () => {
  const volle = 'kreuz-A-1 kreuz-A-2 kreuz-10-1 kreuz-10-2 pik-A-1 pik-A-2 pik-10-1';

  it('bei 7 Vollen: Spiel endet ohne Wertung', () => {
    const s = createGame(cfg(), handsWith({ 1: volle, 3: 'kreuz-D-1' }));
    expect(types(legalReservations(s, 1))).toContain('schmeissen');
    expect(types(legalReservations(s, 2))).not.toContain('schmeissen');
    const done = declareAll(s, { 1: { type: 'schmeissen' } });
    expect(done.phase).toBe('finished');
    expect(done.contract).toEqual({ type: 'geschmissen', seat: 1, reason: 'schmeissen' });
    expect(done.result!.scores).toEqual([0, 0, 0, 0]);
  });

  it('bei 5 Neunen, nicht aber ohne die Regel', () => {
    const hand = { 2: 'kreuz-9-1 kreuz-9-2 pik-9-1 pik-9-2 herz-9-1', 3: 'kreuz-D-1' };
    expect(types(legalReservations(createGame(cfg(), handsWith(hand)), 1))).not.toContain('schmeissen');
    const s = act(createGame(cfg(), handsWith(hand)), { type: 'declare', seat: 1, reservation: { type: 'gesund' } });
    expect(types(legalReservations(s, 2))).toContain('schmeissen');
    const off = act(createGame(cfg({ schmeissenNeunen: false }), handsWith(hand)), { type: 'declare', seat: 1, reservation: { type: 'gesund' } });
    expect(types(legalReservations(off, 2))).not.toContain('schmeissen');
  });

  it('optional: keine Karte über Herz Bube', () => {
    const weak = 'herz-B-1 karo-B-1 karo-9-1 kreuz-A-1 kreuz-9-1 kreuz-K-1 pik-9-1 pik-K-1 herz-9-1 herz-K-1 herz-A-1 pik-B-1';
    const strong = weak.replace('pik-B-1', 'pik-K-2');
    const has = (rules: Partial<RuleSet>, hand: string) =>
      types(legalReservations(createGame(cfg(rules), handsWith({ 1: hand })), 1)).includes('schmeissen');
    expect(has({}, strong)).toBe(false);
    expect(has({ schmeissenNichtsUeberHerzBube: true }, strong)).toBe(true);
    expect(has({ schmeissenNichtsUeberHerzBube: true }, weak)).toBe(false); // Pik Bube ist höher als Herz Bube
  });

  it('Solo geht vor Schmeißen, Schmeißen vor Armut', () => {
    const hands = handsWith({ 1: volle, 2: 'kreuz-9-1 kreuz-9-2 pik-9-1 pik-9-2 herz-9-1 herz-9-2 herz-K-1 herz-K-2 herz-A-1 herz-A-2 karo-9-1 kreuz-K-1' });
    const solo = declareAll(createGame(cfg(), hands), { 1: { type: 'schmeissen' }, 3: { type: 'solo', kind: 'buben' } });
    expect(solo.contract!.type).toBe('solo');
    const thrown = declareAll(createGame(cfg(), hands), { 1: { type: 'schmeissen' }, 2: { type: 'armut' } });
    expect(thrown.contract!.type).toBe('geschmissen');
  });
});

describe('Armut', () => {
  const poor3 = 'kreuz-A-1 kreuz-A-2 kreuz-10-1 kreuz-10-2 kreuz-K-1 kreuz-K-2 pik-A-1 pik-A-2 pik-9-1 karo-9-1 karo-9-2 pik-K-1';
  const poor4 = 'karo-A-1 karo-10-1 karo-K-1 karo-9-1 kreuz-A-1 kreuz-K-1 kreuz-9-1 pik-A-1 pik-K-1 pik-9-1 herz-A-1 herz-K-1';

  it('Armut ohne Auffüllen (till): nur die Trümpfe gehen weiter, genauso viele kommen zurück', () => {
    let s = declareAll(createGame(cfg(), handsWith({ 1: poor3 })), { 1: { type: 'armut' } });
    expect(s.contract).toMatchObject({ type: 'armut', cardCount: 2 });
    expect(() => act(s, { type: 'armut-give', seat: 1, cards: ['karo-9-1', 'karo-9-2', 'pik-K-1'] })).toThrow(/genau 2/);
    s = act(s, { type: 'armut-give', seat: 1, cards: ['karo-9-1', 'karo-9-2'] });
    s = act(s, { type: 'armut-answer', seat: 2, accept: true });
    s = act(s, { type: 'armut-return', seat: 2, cards: s.hands[2]!.slice(0, 2).map((c) => `${c.suit}-${c.rank}-${c.copy}`) });
    expect(s.hands.map((h) => h.length)).toEqual([12, 12, 12, 12]);
  });

  it('Armut mit 3: Trümpfe abgeben, Mitnehmen, Zurückgeben, Re = Arme + Partner', () => {
    let s = createGame(cfg({ armutFill: true }), handsWith({ 1: poor3 }));
    expect(types(legalReservations(s, 1))).toContain('armut');
    s = declareAll(s, { 1: { type: 'armut' } });
    expect(s.phase).toBe('armut-geben');
    expect(s.contract).toEqual({ type: 'armut', poor: 1, partner: null, cardCount: 3 });
    expect(() => act(s, { type: 'armut-give', seat: 1, cards: ['karo-9-1', 'pik-K-1', 'pik-9-1'] })).toThrow(/alle Trümpfe/);
    expect(() => act(s, { type: 'armut-give', seat: 1, cards: ['karo-9-1', 'karo-9-2'] })).toThrow(/genau 3/);
    s = act(s, { type: 'armut-give', seat: 1, cards: ['karo-9-1', 'karo-9-2', 'pik-K-1'] });
    expect(s.hands[1]).toHaveLength(9);
    expect(s.turn).toBe(2);
    s = act(s, { type: 'armut-answer', seat: 2, accept: false });
    expect(() => act(s, { type: 'armut-answer', seat: 0, accept: true })).toThrow(/nicht an der Reihe/);
    s = act(s, { type: 'armut-answer', seat: 3, accept: true });
    expect(s.phase).toBe('armut-rueckgabe');
    expect(s.hands[3]).toHaveLength(15);
    const back = s.hands[3]!.slice(0, 3).map((c) => `${c.suit}-${c.rank}-${c.copy}`);
    s = act(s, { type: 'armut-return', seat: 3, cards: back });
    expect(s.phase).toBe('playing');
    expect(s.hands.map((h) => h.length)).toEqual([12, 12, 12, 12]);
    expect(s.parties).toEqual(['kontra', 're', 'kontra', 're']);
    expect(s.turn).toBe(1); // Vorhand spielt aus
    const done = autoPlay(s);
    expect(done.result!.scoring).toBe('normal');
    expect(done.result!.scores.reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('Armut mit 4: mindestens ein Trumpf Karo Ass oder niedriger, Schweine zählen nicht als Karo', () => {
    // Schweine, Herz 10, Karo 9 (till): Karo 9 zählt, also Armut.
    const pigs4 = 'karo-A-1 karo-A-2 herz-10-1 karo-9-1 pik-A-1 pik-A-2 herz-A-1 herz-A-2 kreuz-10-1 herz-K-1 herz-9-1 pik-9-1';
    expect(types(legalReservations(createGame(cfg(), handsWith({ 1: pigs4 })), 1))).toContain('armut');
    // Schweine, Herz 10, Kreuz Dame: kein Karo außer den Schweinen, also keine Armut.
    const pigsHigh = 'karo-A-1 karo-A-2 herz-10-1 kreuz-D-1 pik-A-1 pik-A-2 herz-A-1 herz-A-2 kreuz-10-1 herz-K-1 herz-9-1 pik-9-1';
    expect(types(legalReservations(createGame(cfg(), handsWith({ 1: pigsHigh })), 1))).not.toContain('armut');
    // Ohne Schweine-Regel zählen beide Karo Asse als Karo.
    expect(types(legalReservations(createGame(cfg({ maxSchwein: null }), handsWith({ 1: pigsHigh })), 1))).toContain('armut');
    expect(types(legalReservations(createGame(cfg(), handsWith({ 1: poor4 })), 1))).toContain('armut');
    expect(types(legalReservations(createGame(cfg({ armut4: false }), handsWith({ 1: poor4 })), 1))).not.toContain('armut');
    // Herz Bube, Karo Ass, Karo König, Karo König (till) zählt.
    expect(types(legalReservations(createGame(cfg(), handsWith({ 1: 'herz-B-1 karo-A-1 karo-K-1 karo-K-2 kreuz-A-1 kreuz-A-2 pik-A-1 pik-A-2 herz-A-1 herz-A-2 kreuz-K-1 pik-K-1' })), 1))).toContain('armut');
    // Nur hohe Trümpfe zählen nicht.
    expect(types(legalReservations(createGame(cfg(), handsWith({ 1: 'herz-B-1 herz-B-2 pik-B-1 pik-B-2 kreuz-A-1 kreuz-A-2 pik-A-1 pik-A-2 herz-A-1 herz-A-2 kreuz-K-1 pik-K-1' })), 1))).not.toContain('armut');
    let s = declareAll(createGame(cfg(), handsWith({ 1: poor4, 2: 'kreuz-D-1 kreuz-D-2 pik-D-1 pik-10-1' })), { 1: { type: 'armut' } });
    expect(s.contract).toMatchObject({ type: 'armut', cardCount: 4 });
    s = act(s, { type: 'armut-give', seat: 1, cards: ['karo-A-1', 'karo-10-1', 'karo-K-1', 'karo-9-1'] });
    s = act(s, { type: 'armut-answer', seat: 2, accept: true });
    // Mit 4 muss mindestens ein Trumpf zurück
    const hand2 = s.hands[2]!.filter((c) => !isTrump(c, 'karo') && !(c.suit === 'pik' && c.rank === '10')).slice(0, 4).map((c) => `${c.suit}-${c.rank}-${c.copy}`);
    expect(() => act(s, { type: 'armut-return', seat: 2, cards: hand2 })).toThrow(/mindestens ein Trumpf/);
    s = act(s, { type: 'armut-return', seat: 2, cards: ['karo-A-1', 'pik-10-1', ...hand2.slice(0, 2)] });
    expect(s.phase).toBe('playing');
  });

  describe('Keine zusammengesetzten Schweine (till)', () => {
    /** Sitz 1 meldet Armut und gibt `give`, Sitz 2 nimmt an und gibt `back` zurück. */
    const armut = (hands: Parameters<typeof handsWith>[0], give: string, back: string, rules: Partial<RuleSet> = {}) => {
      let s = declareAll(createGame(cfg(rules), handsWith(hands)), { 1: { type: 'armut' } });
      s = act(s, { type: 'armut-give', seat: 1, cards: give.split(' ') });
      s = act(s, { type: 'armut-answer', seat: 2, accept: true });
      s = act(s, { type: 'armut-return', seat: 2, cards: back.split(' ') });
      expect(s.phase).toBe('playing');
      return s;
    };
    const pigs = (s: ReturnType<typeof armut>) => [...s.schweine, ...s.pendingSchweine!].map((p) => `${p.level}@${p.holder}`).sort();
    const fehl = 'kreuz-A-1 kreuz-K-1 kreuz-9-1 pik-A-1 pik-K-1 pik-9-1 herz-A-1 herz-K-1';
    const levels = [['A', 'schwein'], ['10', 'superschwein'], ['K', 'hyperschwein'], ['9', 'wildsau']] as const;

    it.each(levels)('Karo %s je einmal bei Armem und Partner: kein %s', (rank, level) => {
      const give = `karo-${rank}-1 herz-B-1 pik-B-1 karo-B-1`;
      const hands = { 1: `${give} ${fehl}`, 2: `karo-${rank}-2 kreuz-D-1 kreuz-D-2 pik-D-1` };
      // Ohne Aufbau der Stufen, damit jede Stufe für sich geprüft wird.
      const s = armut(hands, give, 'pik-D-1 herz-B-1 pik-B-1 karo-B-1', { schweineStacked: false });
      expect(s.hands[2]!.filter((c) => c.suit === 'karo' && c.rank === rank)).toHaveLength(2);
      expect(pigs(s).filter((p) => p.startsWith(`${level}@`))).toEqual([]);
    });

    it.each(levels)('Karo %s kommt durch die Rückgabe beim Armen zusammen: kein %s', (rank, level) => {
      // Der Partner hatte beide und gibt beide ab.
      const give = 'herz-B-1 pik-B-1 karo-B-1 ' + (rank === 'A' ? 'karo-10-1' : 'karo-A-1');
      const hands = { 1: `${give} ${fehl}`, 2: `karo-${rank}-1 karo-${rank}-2 kreuz-D-1 kreuz-D-2 pik-D-1` };
      const s = armut(hands, give, `karo-${rank}-1 karo-${rank}-2 herz-B-1 pik-B-1`, { schweineStacked: false });
      expect(s.hands[1]!.filter((c) => c.suit === 'karo' && c.rank === rank)).toHaveLength(2);
      expect(pigs(s).filter((p) => p.startsWith(`${level}@`))).toEqual([]);
    });

    it('Partner behält beide Füchse und gibt beide Karo Zehnen ab: Schwein ja, Superschwein nein', () => {
      const give = 'karo-K-1 herz-B-1 pik-B-1 karo-B-1';
      const hands = { 1: `${give} ${fehl}`, 2: 'karo-A-1 karo-A-2 karo-10-1 karo-10-2 kreuz-D-1 kreuz-D-2' };
      expect(pigs(armut(hands, give, 'karo-10-1 karo-10-2 herz-B-1 pik-B-1'))).toEqual(['schwein@2']);
      // Behält er alles selbst, gelten beide Stufen weiter.
      expect(pigs(armut(hands, give, give))).toEqual(['schwein@2', 'superschwein@2']);
    });

    it('Der Arme gibt beide Füchse ab: kein Schwein beim Partner; bekommt er beide zurück, ist es wieder seins', () => {
      const give = 'karo-A-1 karo-A-2 karo-K-1 herz-B-1';
      const hands = { 1: `${give} ${fehl}`, 2: 'kreuz-D-1 kreuz-D-2 pik-D-1 pik-D-2', 3: 'karo-10-1', 0: 'karo-10-2' };
      expect(pigs(armut(hands, give, 'karo-K-1 herz-B-1 pik-D-1 pik-D-2'))).toEqual([]);
      expect(pigs(armut(hands, give, give))).toEqual(['schwein@1']);
    });

    it('Ein zusammengesetzter Fuchs wird von einer Pik Dame gestochen', () => {
      const give = 'karo-A-1 herz-B-1 pik-B-1 karo-B-1';
      const hands = { 1: `${give} ${fehl}`, 2: 'karo-A-2 kreuz-D-1 kreuz-D-2 pik-D-1', 3: 'pik-D-2', 0: 'karo-9-1' };
      let s = armut(hands, give, 'pik-D-1 herz-B-1 pik-B-1 karo-B-1');
      for (const id of ['herz-B-1', 'karo-A-1', 'pik-D-2', 'karo-9-1']) s = playId(s, id);
      expect(s.tricks[0]!.winner).toBe(3);
    });
  });

  it('Nimmt niemand mit, wird neu gegeben', () => {
    let s = declareAll(createGame(cfg({ armutFill: true }), handsWith({ 1: poor3 })), { 1: { type: 'armut' } });
    s = act(s, { type: 'armut-give', seat: 1, cards: ['karo-9-1', 'karo-9-2', 'pik-K-1'] });
    for (const seat of [2, 3, 0] as const) s = act(s, { type: 'armut-answer', seat, accept: false });
    expect(s.phase).toBe('finished');
    expect(s.contract).toEqual({ type: 'geschmissen', seat: 1, reason: 'armut-abgelehnt' });
    expect(s.hands[1]).toHaveLength(12);
  });

  it('Armut geht vor Hochzeit, Solo vor Armut', () => {
    const hands = handsWith({ 1: poor3, 2: 'kreuz-D-1 kreuz-D-2' });
    expect(declareAll(createGame(cfg(), hands), { 1: { type: 'armut' }, 2: { type: 'hochzeit' } }).contract!.type).toBe('armut');
    expect(declareAll(createGame(cfg(), hands), { 1: { type: 'armut' }, 0: { type: 'solo', kind: 'damen' } }).contract!.type).toBe('solo');
  });
});
