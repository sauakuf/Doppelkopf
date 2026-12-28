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

/** Ein geteiltes Normalspiel von till, `played` Karten weit gespielt (ohne Ansagen). */
function shared(hands: string[], dealer: Seat, played: string): GameState {
  const config = { ...defaultConfig(dealer), rules: { ...DEFAULT_RULES, maxSchwein: 'wildsau' as const } };
  let s = createGame(config, hands.map((h) => h.split(' ').map(parseCardId)));
  while (s.phase === 'reservations') s = applyAction(s, { type: 'declare', seat: s.turn!, reservation: legalReservations(s, s.turn!).find((r) => r.type === 'hochzeit') ?? { type: 'gesund' } });
  for (const card of played.split(' ').filter(Boolean)) s = applyAction(s, { type: 'play', seat: s.turn!, card });
  return s;
}

describe('Gott', () => {
  it('spielt nicht den Fuchs vor, wenn er dabei verloren geht (till)', () => {
    const s = shared(
      [
        'pik-9-1 herz-9-2 karo-K-2 karo-B-1 herz-K-2 pik-K-2 karo-9-2 pik-9-2 herz-K-1 herz-A-2 herz-10-2 karo-A-1',
        'karo-D-1 kreuz-9-2 karo-B-2 karo-9-1 karo-10-2 kreuz-10-2 herz-D-1 karo-10-1 pik-10-1 kreuz-10-1 kreuz-B-1 herz-B-1',
        'pik-A-1 pik-10-2 karo-A-2 kreuz-K-2 kreuz-A-1 karo-K-1 herz-10-1 kreuz-B-2 kreuz-D-2 pik-D-2 pik-B-2 karo-D-2',
        'herz-A-1 kreuz-9-1 kreuz-A-2 kreuz-D-1 pik-K-1 pik-B-1 pik-D-1 herz-9-1 pik-A-2 herz-D-2 herz-B-2 kreuz-K-1',
      ], 3, '');
    for (let i = 0; i < 6; i++) expect(botAction(s, 0, 'gott', createRng(i))).not.toMatchObject({ card: 'karo-A-1' });
  }, 30000);

  it('verschenkt den Fuchs nicht an den künftigen Partner des Hochzeiters (till)', () => {
    const s = shared(
      [
        'kreuz-10-2 karo-K-1 pik-B-1 pik-D-2 kreuz-B-1 karo-D-2 herz-9-1 herz-A-1 kreuz-K-1 kreuz-K-2 kreuz-9-2 herz-K-1',
        'karo-10-1 karo-10-2 pik-D-1 herz-10-1 karo-K-2 pik-A-1 pik-B-2 herz-B-1 herz-K-2 kreuz-10-1 karo-9-2 herz-D-1',
        'pik-9-2 kreuz-D-1 pik-K-2 pik-A-2 pik-9-1 karo-A-1 kreuz-B-2 karo-D-1 kreuz-D-2 karo-9-1 pik-K-1 herz-10-2',
        'herz-D-2 kreuz-A-2 kreuz-9-1 karo-A-2 kreuz-A-1 pik-10-2 herz-A-2 herz-9-2 karo-B-2 pik-10-1 karo-B-1 herz-B-2',
      ], 3, 'pik-D-2 herz-10-1 karo-A-1');
    expect(s.contract).toMatchObject({ type: 'hochzeit', hochzeiter: 2, clarifiedAtTrick: null });
    for (let i = 0; i < 6; i++) expect(botAction(s, 3, 'gott', createRng(i))).not.toMatchObject({ card: 'karo-A-2' });
  }, 30000);

  it('sagt „keine 60“ nicht ohne Chance an (till: Schwein beim Gegner, Re kam auf 159 Augen)', () => {
    let s = shared(
      [
        'karo-A-1 pik-K-2 kreuz-10-1 herz-9-1 kreuz-9-2 pik-D-1 herz-K-1 kreuz-10-2 kreuz-A-2 pik-A-2 pik-B-1 karo-A-2',
        'pik-D-2 herz-10-1 kreuz-B-2 karo-10-1 herz-K-2 kreuz-9-1 pik-A-1 pik-10-1 kreuz-K-2 karo-D-1 pik-9-1 herz-D-2',
        'kreuz-A-1 pik-9-2 pik-K-1 karo-B-2 pik-10-2 herz-10-2 kreuz-D-1 kreuz-K-1 karo-D-2 karo-9-2 herz-9-2 kreuz-B-1',
        'herz-A-1 karo-10-2 kreuz-D-2 karo-K-1 herz-B-2 herz-A-2 karo-9-1 herz-D-1 herz-B-1 karo-K-2 karo-B-1 pik-B-2',
      ], 3, 'karo-A-1 kreuz-B-2 karo-9-2');
    s = applyAction(s, { type: 'announce', seat: 3, level: 'keine90' });
    for (const card of 'karo-9-1 pik-D-1 karo-D-1 kreuz-D-1 herz-B-2 kreuz-A-1 herz-D-1 kreuz-A-2 kreuz-9-1'.split(' ')) s = applyAction(s, { type: 'play', seat: s.turn!, card });
    expect(s.turn).toBe(3);
    for (let i = 0; i < 6; i++) expect(botAction(s, 3, 'gott', createRng(i))!.type).toBe('play');
  });

  it('verlässt sich nicht auf einen Partner, der die Karten nicht kennt', () => {
    const s = shared(
      [
        'kreuz-B-1 karo-A-1 karo-B-2 herz-D-1 kreuz-9-1 herz-9-2 pik-B-1 karo-K-2 karo-10-2 kreuz-A-2 kreuz-D-2 herz-9-1',
        'pik-10-1 kreuz-K-2 herz-A-2 herz-K-2 herz-A-1 kreuz-B-2 karo-K-1 pik-9-1 herz-10-1 kreuz-D-1 kreuz-10-1 herz-D-2',
        'karo-D-2 kreuz-K-1 pik-A-1 kreuz-10-2 pik-D-2 karo-9-2 herz-B-1 pik-A-2 pik-9-2 herz-B-2 kreuz-9-2 karo-10-1',
        'karo-A-2 herz-10-2 karo-D-1 pik-B-2 karo-B-1 pik-D-1 pik-10-2 karo-9-1 herz-K-1 pik-K-2 pik-K-1 kreuz-A-1',
      ], 1, 'kreuz-10-2 kreuz-A-1 kreuz-9-1 kreuz-10-1 pik-B-2 karo-10-2 herz-10-1 karo-9-2 kreuz-B-2 karo-D-2 karo-9-1 herz-D-1 karo-B-2 kreuz-D-1 karo-10-1 herz-10-2 herz-K-1 herz-9-2 herz-A-2 herz-B-1');
    // Mit einem Halbgott als Partner lohnt der Kreuz König: Der sticht ihn passend. Ein Mensch auf Platz 3 sieht das nicht.
    const human = { ...s, config: { ...s.config, seesCards: [true, true, true, false] as [boolean, boolean, boolean, boolean] } };
    for (let i = 0; i < 4; i++) {
      expect(botAction(s, 2, 'gott', createRng(i))).toMatchObject({ card: 'kreuz-K-1' });
      expect(botAction(human, 2, 'gott', createRng(i))).toMatchObject({ card: 'pik-A-1' });
    }
  }, 30000);

  it('spielt mit offenen Karten regelkonform zu Ende', () => {
    for (let seed = 1; seed <= 2; seed++) {
      const s = playUntil(seed, () => false, 'gott');
      expect(s.phase).toBe('finished');
      expect(s.result!.scores.reduce((a, b) => a + b, 0)).toBe(0);
    }
  }, 60000);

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
    const card = openHandsChoose(s, 1, hands[1]!, 100, 4, { special: 10, exactTricks: 5, fastIters: 0 });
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
