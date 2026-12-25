import { describe, expect, it } from 'vitest';
import { openHandsChoose } from '../src/pimc.js';
import { DEFAULT_RULES, PROFI_TUNING, SEATS, type GameState, type Seat, applyAction, botAction, cardId, createDeck, createGame, createRng, dealHands, defaultConfig, gamePoints, legalReservations, parseCardId, sameCard, sumEyes } from '../src/index.js';

function actorOf(s: GameState): Seat {
  const c = s.contract;
  if (s.phase === 'armut-geben' && c?.type === 'armut') return c.poor;
  if (s.phase === 'armut-rueckgabe' && c?.type === 'armut') return c.partner!;
  return s.turn!;
}

function playUntil(seed: number, stop: (s: GameState) => boolean, level: 'profi' | 'gott' = 'profi'): GameState {
  const rng = createRng(seed);
  let s = createGame(defaultConfig((seed % 4) as Seat), dealHands(seed, DEFAULT_RULES));
  while (s.phase !== 'finished' && !stop(s)) s = applyAction(s, botAction(s, actorOf(s), level, rng)!);
  return s;
}

describe('Gott', () => {
  it('spielt mit offenen Karten regelkonform zu Ende', () => {
    for (let seed = 1; seed <= 2; seed++) {
      const s = playUntil(seed, () => false, 'gott');
      expect(s.phase).toBe('finished');
      expect(s.result!.scores.reduce((a, b) => a + b, 0)).toBe(0);
    }
  });

  // Damensolo, alle Damen weg: Fast jede Karte ist erlaubt. Ohne gemerkte Stellungen dauerte der Zug gut 10 Sekunden.
  it('rechnet auch ein Endspiel ohne Trümpfe schnell und genau', () => {
    const hands = [
      'karo-A-2 pik-B-1 pik-K-1 pik-9-2 karo-K-2',
      'kreuz-K-2 kreuz-B-1 kreuz-A-1 herz-A-2 herz-B-2',
      'pik-A-1 pik-9-1 karo-9-1 karo-K-1 karo-10-1',
      'pik-A-2 herz-K-2 karo-10-2 pik-10-2 karo-B-1',
    ].map((h) => h.split(' ').map(parseCardId));
    const rest = createDeck().filter((c) => !hands.flat().some((h) => sameCard(h, c)));
    let s = createGame(defaultConfig(3), hands.map((h, i) => [...h, ...rest.slice(i * 7, i * 7 + 7)]));
    while (s.phase === 'reservations') {
      const seat = s.turn!;
      const reservation = legalReservations(s, seat).find((r) => (seat === 1 ? r.type === 'solo' && r.kind === 'damen' : r.type === 'gesund'))!;
      s = applyAction(s, { type: 'declare', seat, reservation });
    }
    // Die übrigen Karten liegen in sieben fertigen Stichen, reihum gewonnen.
    const tricks = Array.from({ length: 7 }, (_, i) => {
      const plays = SEATS.map((seat) => ({ seat, card: rest[i + 7 * seat]! }));
      return { leader: 0 as Seat, plays, winner: (i % 4) as Seat, eyes: sumEyes(plays.map((p) => p.card)) };
    });
    s = { ...s, hands, tricks, turn: 1, currentTrick: { leader: 1, plays: [] } };
    const start = performance.now();
    const card = openHandsChoose(s, 1, hands[1]!, 100, 4, { special: 10, exactTricks: 5 });
    // Vier Karten sind gleich gut (volles Minimax), nur der Herz Bube verliert viel: Es fällt die billigste der vier.
    expect(cardId(card)).toBe('kreuz-B-1');
    expect(performance.now() - start).toBeLessThan(3000); // hier etwa 0,15 s, mit Luft für langsame Rechner
  });
});

describe('Profi', () => {
  it('spielt mit allen Zusatzregeln regelkonform zu Ende', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const s = playUntil(seed, () => false);
      expect(s.phase).toBe('finished');
      expect(s.result!.scores.reduce((a, b) => a + b, 0)).toBe(0);
    }
  }, 60000); // Als Solist rechnet Profi beim Ausspielen länger (`soloPlan`).

  it('gamePoints zählt Sieg, unter 90 und Ansagen', () => {
    const s = playUntil(3, (g) => g.phase === 'playing');
    const parties = ['re', 'kontra', 're', 'kontra'] as const;
    const normal = { ...s, contract: { type: 'normal' as const }, announcements: [] };
    expect(gamePoints(normal, 're', 130, parties)).toBe(1);
    expect(gamePoints(normal, 're', 160, parties)).toBe(2);
    expect(gamePoints(normal, 'kontra', 130, parties)).toBe(2); // gewonnen gegen die Alten
    expect(gamePoints(normal, 're', 100, parties)).toBe(-2);
    const ann = { ...normal, announcements: [{ seat: 0 as Seat, party: 're' as const, level: 're-kontra' as const, handSize: 12, trickNumber: 1, reply: false }] };
    expect(gamePoints(ann, 're', 130, parties)).toBe(2);
  });
});
