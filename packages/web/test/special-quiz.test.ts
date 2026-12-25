import { describe, expect, it } from 'vitest';
import { type Seat, applyAction, canSchmeissen, cardId, createDeck, createGame, currentWinningPlayIndex, defaultConfig, DEFAULT_RULES, legalReservations, parseCardId } from '@doppelkopf/engine';
import { SPECIAL_TASKS, type SpecialTask } from '../src/special-quiz';

const task = (id: SpecialTask['id']) => SPECIAL_TASKS.find((t) => t.id === id)!;

/** Spiel, in dem Sitz 0 zuerst gefragt wird und genau diese Karten hat (`fixed` legt Karten der anderen fest). */
function gameWith(hand: string[], fixed: Partial<Record<1 | 2 | 3, string[]>> = {}) {
  const hands = [hand, fixed[1] ?? [], fixed[2] ?? [], fixed[3] ?? []].map((h) => [...h]);
  const used = new Set(hands.flat());
  const rest = createDeck().map(cardId).filter((id) => !used.has(id));
  for (const h of hands) while (h.length < 12) h.push(rest.shift()!);
  return createGame(defaultConfig(3), hands.map((h) => h.map(parseCardId)));
}
const allowed = (id: SpecialTask['id']) => legalReservations(gameWith(task(id).hand), 0).map((r) => (r.type === 'solo' ? r.kind : r.type));

describe('Tutorial: Aufgaben zu den Sonderspielen', () => {
  it('jede Aufgabe hat gültige Karten ohne Dopplung und eine richtige Antwort', () => {
    const deck = new Set(createDeck().map(cardId));
    for (const t of SPECIAL_TASKS) {
      const ids = [...t.hand, ...(t.shown ?? []).map(([, id]) => id)];
      expect(new Set(ids).size, t.id).toBe(ids.length);
      for (const id of ids) expect(deck.has(id), id).toBe(true);
      expect(t.options[t.best], t.id).toBeTruthy();
    }
    expect(new Set(SPECIAL_TASKS.map((t) => t.id)).size).toBe(SPECIAL_TASKS.length);
  });

  it('was die Lösungen über erlaubte Meldungen sagen, stimmt mit der Spiellogik überein', () => {
    expect(allowed('hochzeit')).toContain('hochzeit');
    expect(allowed('hochzeit')).not.toContain('armut');
    expect(allowed('armut')).toContain('armut');
    expect(allowed('armut')).not.toContain('schmeissen');
    expect(allowed('keine-armut')).not.toContain('armut');
    expect(canSchmeissen(task('keine-armut').hand.map(parseCardId), DEFAULT_RULES)).toBe(false);
    expect(allowed('solo')).toEqual(expect.arrayContaining(['gesund', 'damen', 'buben']));
    expect(allowed('solo')).not.toContain('schmeissen');
    expect(allowed('schweine')).not.toEqual(expect.arrayContaining(['armut']));
  });

  it('Schweine: gesund gemeldet gelten beide Karo Asse als höchste Trümpfe', () => {
    let g = gameWith(task('schweine').hand);
    for (const seat of [0, 1, 2, 3] as Seat[]) g = applyAction(g, { type: 'declare', seat, reservation: { type: 'gesund' } });
    expect(g.schweine).toMatchObject([{ level: 'schwein', holder: 0, rank: 'A' }]);
  });

  it('Superschwein: nur die Karo 10 auf das erste Schwein gewinnt, sonst bleiben die Zehnen klein', () => {
    const t = task('superschwein');
    const start = () => {
      // Der Gegner (Sitz 0) hat die Schweine und spielt aus, du sitzt auf Platz 1.
      let g = gameWith(['karo-A-1', 'karo-A-2'], { 1: t.hand });
      for (const seat of [0, 1, 2, 3] as Seat[]) g = applyAction(g, { type: 'declare', seat, reservation: { type: 'gesund' } });
      return applyAction(g, { type: 'play', seat: 0, card: 'karo-A-1' });
    };
    const ten = applyAction(start(), { type: 'play', seat: 1, card: 'karo-10-1' });
    expect(currentWinningPlayIndex(ten)).toBe(1);
    expect(ten.schweine.map((s) => s.level)).toEqual(['superschwein', 'schwein']);
    expect(currentWinningPlayIndex(applyAction(start(), { type: 'play', seat: 1, card: 'herz-10-1' }))).toBe(0);
    // Erst später gelegt: Die Zehnen bleiben gewöhnliches Karo.
    let late = applyAction(start(), { type: 'play', seat: 1, card: 'karo-9-1' });
    for (const seat of [2, 3] as Seat[]) late = applyAction(late, { type: 'play', seat, card: cardId(late.hands[seat]!.find((c) => c.rank === 'D' || c.rank === 'B' || c.suit === 'karo') ?? late.hands[seat]![0]!) });
    late = applyAction(late, { type: 'play', seat: 0, card: 'karo-A-2' });
    late = applyAction(late, { type: 'play', seat: 1, card: 'karo-10-1' });
    expect(currentWinningPlayIndex(late)).toBe(0);
  });
});
