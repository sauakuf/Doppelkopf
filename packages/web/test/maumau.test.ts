import { describe, expect, it } from 'vitest';
import { createRng } from '@doppelkopf/skat-engine';
import { type MauAction, type MauCard, type MauRules, type MauState, MAU_RULES, applyMau, canSayMau, createMauGame, handPoints, isActionCard, legalMauPlays, mauId, topCard } from '../src/games/maumau/engine';
import { type MauLevel, MAU_PROFI, mauBotAction, mauSlots } from '../src/games/maumau/bot';
import { mauFinished, mauLeaders, mauNextGame, mauPlayOn, newMauTable, queueMauLevel, sanitizeMauOptions, sanitizeMauRules } from '../src/games/maumau/mau-table';

const card = (id: string): MauCard => {
  const [suit, rank, b] = id.split('-');
  return { suit, rank, ...(b ? { pack: 1 } : {}) } as MauCard;
};
const cards = (s: string) => s.split(' ').filter(Boolean).map(card);

/** Fester Stand: Hände, oberste Karte und Stapel (letzte Karte wird zuerst gezogen); Spieler 0 ist dran. */
function state(hands: string[], top: string, stock = 'karo-D karo-K pik-9 pik-10', rules: Partial<MauRules> = {}): MauState {
  const g = createMauGame({ ...MAU_RULES, ...rules }, hands.length, hands.length - 1, 1);
  return { ...g, hands: hands.map(cards), discard: [card(top)], stock: cards(stock) };
}
const play = (seat: number, id: string, wish?: string) => ({ type: 'play', seat, card: id, ...(wish ? { wish } : {}) }) as MauAction;
const ids = (cs: MauCard[]) => cs.map(mauId);
const rest = 'herz-K herz-D herz-A';
const allCards = (g: MauState) => [...g.hands.flat(), ...g.stock, ...g.discard].map(mauId);

describe('Mau-Mau: Geben', () => {
  it('ein Blatt bis vier Spieler, zwei ab fünf; die erste Karte hat keine Wirkung', () => {
    for (let seed = 0; seed < 60; seed++)
      for (const n of [2, 4, 5, 6]) {
        const rules = { ...MAU_RULES, nineReverses: true, aceAgain: true, handSize: 7 };
        const g = createMauGame(rules, n, 0, seed);
        const all = allCards(g);
        expect(all).toHaveLength(n > 4 ? 64 : 32);
        expect(new Set(all).size).toBe(all.length);
        expect(g.hands.every((h) => h.length === 7)).toBe(true);
        if (g.stock.some((c) => !isActionCard(c, rules))) expect(isActionCard(topCard(g), rules)).toBe(false);
        expect(g.turn).toBe(1);
      }
  });
});

describe('Mau-Mau: Legen und Ziehen', () => {
  it('Farbe oder Wert muss passen, Buben passen fast immer', () => {
    const g = state(['herz-9 kreuz-K pik-9 karo-B kreuz-A', rest], 'pik-K');
    expect(ids(legalMauPlays(g, 0))).toEqual(['kreuz-K', 'pik-9', 'karo-B']);
    expect(legalMauPlays(g, 1)).toEqual([]);
    expect(() => applyMau(g, play(0, 'herz-9'))).toThrow();
    expect(() => applyMau(g, play(1, 'herz-K'))).toThrow();
    expect(() => applyMau(g, play(0, 'karo-B'))).toThrow(/Wunschfarbe/);
  });

  it('wer zieht und legen kann, darf legen oder weitergeben; sonst ist der Nächste dran', () => {
    const g = state(['herz-9 herz-8 herz-7', rest], 'pik-K', 'karo-D pik-10');
    const drew = applyMau(g, { type: 'draw', seat: 0 });
    expect(drew.turn).toBe(0);
    expect(ids(legalMauPlays(drew, 0))).toEqual(['pik-10']);
    expect(() => applyMau(drew, { type: 'draw', seat: 0 })).toThrow();
    expect(applyMau(drew, { type: 'pass', seat: 0 }).turn).toBe(1);
    expect(() => applyMau(g, { type: 'pass', seat: 0 })).toThrow();
    expect(applyMau({ ...g, stock: cards('karo-D') }, { type: 'draw', seat: 0 }).turn).toBe(1);
    expect(applyMau({ ...g, rules: { ...g.rules, playDrawn: false } }, { type: 'draw', seat: 0 }).turn).toBe(1);
  });

  it('leerer Stapel: Die Ablage wird ohne die oberste Karte neu gemischt', () => {
    const g = { ...state(['herz-9 herz-8 herz-7', rest], 'pik-K', ''), discard: cards('karo-7 karo-8 pik-K') };
    const s = applyMau(g, { type: 'draw', seat: 0 });
    expect(ids(s.discard)).toEqual(['pik-K']);
    expect(s.hands[0]).toHaveLength(4);
    expect(s.stock).toHaveLength(1);
    expect(allCards(s).sort()).toEqual(allCards(g).sort());
    // Gar keine Karte mehr da: Es geht trotzdem weiter.
    const none = applyMau({ ...g, discard: cards('pik-K') }, { type: 'draw', seat: 0 });
    expect(none.hands[0]).toHaveLength(3);
    expect(none.turn).toBe(1);
  });
});

describe('Mau-Mau: Sonderkarten', () => {
  it('7: zwei ziehen, mit weiterer 7 vier; danach ist man nicht mehr dran', () => {
    let g = state(['herz-7 herz-8 herz-9', 'pik-7 pik-B pik-A', 'karo-9 karo-10 karo-A'], 'herz-K');
    g = applyMau(g, play(0, 'herz-7'));
    expect(ids(legalMauPlays(g, 1))).toEqual(['pik-7']);
    g = applyMau(g, play(1, 'pik-7'));
    expect(g.penalty).toBe(4);
    g = applyMau(g, { type: 'draw', seat: 2 });
    expect(g.hands[2]).toHaveLength(7);
    expect(g.penalty).toBe(0);
    expect(g.turn).toBe(0);
    expect(g.log.at(-1)).toEqual({ type: 'draw', seat: 2, n: 4, penalty: true });
  });

  it('7 ohne Weitergeben, mit Legen nach dem Ziehen', () => {
    let g = state(['herz-7 herz-8 herz-9', 'pik-7 herz-B herz-A'], 'herz-K', undefined, { stackSevens: false, playAfterSeven: true });
    g = applyMau(g, play(0, 'herz-7'));
    expect(legalMauPlays(g, 1)).toEqual([]);
    g = applyMau(g, { type: 'draw', seat: 1 });
    expect(g.turn).toBe(1);
    expect(ids(legalMauPlays(g, 1))).toEqual(['pik-7', 'herz-B', 'herz-A']);
  });

  it('8 lässt den Nächsten aussetzen, zu zweit ist man gleich noch einmal dran', () => {
    const three = state(['herz-8 karo-8 karo-9', rest, rest], 'herz-K');
    expect(applyMau(three, play(0, 'herz-8')).turn).toBe(2);
    expect(applyMau(state(['herz-8 karo-8 karo-9', rest], 'herz-K'), play(0, 'herz-8')).turn).toBe(0);
  });

  it('Bube: Die gewünschte Farbe gilt bis zur nächsten Karte, Bube auf Bube nur nach Hausregel', () => {
    const g = applyMau(state(['pik-B karo-8 karo-9', 'herz-B pik-9 kreuz-10'], 'herz-K'), play(0, 'pik-B', 'kreuz'));
    expect(g.wish).toBe('kreuz');
    expect(ids(legalMauPlays(g, 1))).toEqual(['kreuz-10']);
    expect(ids(legalMauPlays({ ...g, rules: { ...g.rules, jackOnJack: true } }, 1))).toEqual(['herz-B', 'kreuz-10']);
    expect(applyMau(g, play(1, 'kreuz-10')).wish).toBeNull();
  });

  it('9 dreht um und Ass legt noch einmal, nur wenn eingeschaltet', () => {
    const hands = ['herz-9 herz-A karo-9', rest, rest];
    expect(applyMau(state(hands, 'herz-K'), play(0, 'herz-9')).turn).toBe(1);
    expect(applyMau(state(hands, 'herz-K'), play(0, 'herz-A')).turn).toBe(1);
    const on = { nineReverses: true, aceAgain: true };
    expect(applyMau(state(hands, 'herz-K', undefined, on), play(0, 'herz-9')).turn).toBe(2);
    expect(applyMau(state(hands, 'herz-K', undefined, on), play(0, 'herz-A')).turn).toBe(0);
  });
});

describe('Mau-Mau: „Mau“ sagen und Ende', () => {
  const hands = ['herz-9 herz-10', 'herz-K herz-D herz-A'];
  it('vorher oder direkt danach gesagt ist gut, vergessen kostet eine Karte', () => {
    const g = state(hands, 'herz-K');
    expect(canSayMau(g, 0)).toBe(true);
    expect(canSayMau(g, 1)).toBe(false);
    const before = applyMau(applyMau(g, { type: 'mau', seat: 0 }), play(0, 'herz-9'));
    expect(before.mauOpen).toBeNull();
    const open = applyMau(g, play(0, 'herz-9'));
    expect(open.mauOpen).toBe(0);
    expect(applyMau(applyMau(open, { type: 'mau', seat: 0 }), play(1, 'herz-K')).hands[0]).toHaveLength(1);
    const late = applyMau(open, play(1, 'herz-K'));
    expect(late.hands[0]).toHaveLength(2);
    expect(late.log.map((e) => e.type)).toContain('forgot');
    // Ein ungültiger Zug löst die Strafe nicht aus.
    expect(() => applyMau(open, play(1, 'pik-K'))).toThrow();
    expect(applyMau(applyMau({ ...g, rules: { ...g.rules, sayMau: false } }, play(0, 'herz-9')), play(1, 'herz-K')).hands[0]).toHaveLength(1);
  });

  it('mit der letzten Karte ist das Spiel aus, die anderen bekommen Minuspunkte', () => {
    const g = applyMau(state(['herz-7', 'herz-B pik-7 karo-A'], 'herz-K'), play(0, 'herz-7'));
    expect(g.winner).toBe(0);
    expect(g.turn).toBeNull();
    expect(handPoints(g.hands[1]!)).toBe(38);
    expect(() => applyMau(g, { type: 'draw', seat: 1 })).toThrow();
  });
});

/** Ein Spiel zwischen Computern; liefert den Gewinner. */
function botGame(levels: MauLevel[], seed: number, rules: Partial<MauRules> = {}): MauState {
  const rng = createRng(seed + 1000);
  let g = createMauGame({ ...MAU_RULES, ...rules }, levels.length, seed % levels.length, seed);
  const total = allCards(g).length;
  for (let i = 0; g.winner === null; i++) {
    if (i > 5000) throw new Error('hängt');
    g = applyMau(g, mauBotAction(g, g.turn!, levels[g.turn!]!, rng)!);
    expect(new Set(allCards(g)).size).toBe(total);
  }
  return g;
}

describe('Mau-Mau: Computer', () => {
  it('spielt mit allen Regeln und Spielerzahlen jedes Spiel zu Ende, ohne eine Karte zu verlieren', () => {
    for (let seed = 0; seed < 64; seed++) {
      const bit = (i: number) => ((seed >> i) & 1) === 1;
      botGame(Array.from({ length: 2 + (seed % 5) }, (_, i) => (i % 2 ? 'mittel' : 'leicht')), seed, { stackSevens: bit(0), playAfterSeven: bit(1), jackOnJack: bit(2), playDrawn: bit(3), nineReverses: bit(4), aceAgain: bit(5), handSize: 5 + (seed % 3) });
    }
  });

  it('jede Stufe gewinnt zu zweit öfter gegen die darunter', () => {
    const wins = (a: MauLevel, b: MauLevel, n: number) => Array.from({ length: n }, (_, s) => botGame(s % 2 ? [a, b] : [b, a], s >> 1).winner === (s % 2 ? 0 : 1)).filter(Boolean).length / n;
    expect(wins('mittel', 'leicht', 400)).toBeGreaterThan(0.55);
    expect(wins('schwer', 'mittel', 120)).toBeGreaterThan(0.5);
  });

  it('Profi spielt mit allen Regeln und Spielerzahlen zu Ende', () => {
    const { samples } = MAU_PROFI;
    MAU_PROFI.samples = 10;
    for (let seed = 0; seed < 32; seed++) {
      const bit = (i: number) => ((seed >> i) & 1) === 1;
      botGame(Array.from({ length: 2 + (seed % 5) }, (_, i) => (i % 2 ? 'mittel' : 'profi')), seed, { stackSevens: bit(0), playAfterSeven: bit(1), jackOnJack: bit(2), playDrawn: bit(3), nineReverses: bit(4), aceAgain: !bit(0), handSize: 5 + (seed % 3) });
    }
    MAU_PROFI.samples = samples;
  });

  it('Profi merkt sich, wer nicht bedienen konnte, und irrt sich dabei fast nie', () => {
    let known = 0;
    let wrong = 0;
    for (let seed = 0; seed < 60; seed++) {
      const rng = createRng(seed);
      let g = createMauGame(MAU_RULES, 2 + (seed % 3), 0, seed);
      while (g.winner === null) {
        g = applyMau(g, mauBotAction(g, g.turn!, 'mittel', rng)!);
        mauSlots(g).forEach((slots, p) => {
          expect(slots).toHaveLength(g.hands[p]!.length);
          for (const slot of slots) if (slot.length) known++;
          // Zu jeder Ausschlussliste muss es genug passende Karten auf der Hand geben.
          for (const slot of slots) if (slot.length && !g.hands[p]!.some((c) => c.rank === 'B' || !slot.some((b) => b.suit === c.suit || b.rank === c.rank))) wrong++;
        });
      }
    }
    expect(known).toBeGreaterThan(500);
    // Welche Karte jemand gelegt hat, ist manchmal geraten.
    expect(wrong / known).toBeLessThan(0.01);
  });

  it('entscheidet nicht nach fremden Karten', () => {
    const g = createMauGame(MAU_RULES, 3, 2, 5);
    const other = { ...g, hands: [g.hands[0]!, g.hands[2]!, g.hands[1]!] };
    for (const level of ['leicht', 'mittel', 'profi'] as const) expect(mauBotAction(g, 0, level, createRng(3))).toEqual(mauBotAction(other, 0, level, createRng(3)));
  });
});

describe('Mau-Mau: Partie', () => {
  const o = sanitizeMauOptions({ games: 5, seats: 3 });
  const finish = (t: ReturnType<typeof newMauTable>, winner: number) => ({ ...t, game: { ...t.game, winner, turn: null, hands: t.game.hands.map((h, i) => (i === winner ? [] : h)) } });
  it('zählt Minuspunkte und Siege, gibt reihum und geht nach dem Ende auf Wunsch weiter', () => {
    let t = newMauTable(['Du'], o, 4);
    expect(t.players.map((p) => p.computer)).toEqual([false, true, true]);
    const dealer = t.dealer;
    t = queueMauLevel(t, 1, 'schwer');
    expect(t.levels[1]).toBe('mittel');
    expect(mauNextGame(t)).toBe(t);
    for (let i = 0; i < 5; i++) t = mauNextGame(finish(t, 1));
    expect(t.levels[1]).toBe('schwer');
    expect(mauFinished(t)).toBe(true);
    expect(t.wins).toEqual([0, 5, 0]);
    expect(t.totals[1]).toBe(0);
    expect(t.totals[0]).toBe(t.history.reduce((x, h) => x + h.points[0]!, 0));
    expect(mauLeaders(t)).toEqual([1]);
    const on = mauPlayOn(t, 5);
    expect(on.games).toBe(10);
    expect(on.game.winner).toBeNull();
    expect(on.dealer).toBe((dealer + 5) % 3);
  });

  it('Computer heißen anders als die Menschen', () => {
    const names = newMauTable(['Herbert', 'Till'], { ...o, seats: 6 }, 1).players.map((p) => p.name);
    expect(new Set(names).size).toBe(6);
  });

  it('übernimmt nur gültige Einstellungen', () => {
    expect(sanitizeMauRules({ handSize: 99, sayMau: 'ja', aceAgain: true, x: 1 })).toEqual({ ...MAU_RULES, aceAgain: true });
    expect(sanitizeMauOptions(null)).toEqual({ rules: MAU_RULES, games: 10, level: 'mittel', seats: 4 });
    expect(sanitizeMauOptions({ games: 0, seats: 9 })).toMatchObject({ games: 0, seats: 4 });
  });
});
