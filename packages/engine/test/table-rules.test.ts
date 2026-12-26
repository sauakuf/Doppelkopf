import { describe, expect, it } from 'vitest';
import { type GameState, type Seat, applyAction, botAction, createGame, createRng, defaultConfig, legalPlays, tableRules } from '../src/index.js';
import { cards } from './helpers.js';

// Seat 0 und 2 sind Re (je eine Kreuz Dame), 1 und 3 Kontra. Seat 0 hat kein Pik.
const HANDS = [
  'kreuz-D-1 karo-9-1 kreuz-A-1 kreuz-10-1 kreuz-K-1 kreuz-9-1 herz-D-1 pik-B-1 herz-A-1 herz-K-1 herz-9-1 karo-B-1',
  'herz-10-1 pik-A-1 pik-A-2 pik-10-1 pik-10-2 pik-K-1 kreuz-A-2 kreuz-10-2 herz-A-2 herz-K-2 herz-9-2 karo-K-1',
  'kreuz-D-2 karo-10-1 herz-10-2 pik-D-1 pik-D-2 herz-B-1 herz-B-2 karo-D-1 kreuz-K-2 kreuz-9-2 karo-A-1 karo-9-2',
  'pik-K-2 pik-9-1 pik-9-2 herz-D-2 karo-D-2 kreuz-B-1 kreuz-B-2 pik-B-2 karo-B-2 karo-A-2 karo-10-2 karo-K-2',
].map(cards);

function start(): GameState {
  let s = createGame(defaultConfig(3), HANDS.map((h) => h.slice()));
  for (const seat of [0, 1, 2, 3] as Seat[]) s = applyAction(s, { type: 'declare', seat, reservation: { type: 'gesund' } });
  return s;
}
const play = (s: GameState, seat: Seat, id: string) => applyAction(s, { type: 'play', seat, card: id });
const choices = (s: GameState, seat: Seat) => {
  const legal = legalPlays(s);
  const faces = legal.filter((c, i) => legal.findIndex((d) => d.suit === c.suit && d.rank === c.rank) === i);
  return tableRules(s, seat, faces).map((c) => `${c.suit}-${c.rank}`);
};

describe('Faustregeln vor dem Durchrechnen (schwer)', () => {
  it('sticht den sicheren Stich des bekannten Partners nicht ab, sondern schmiert', () => {
    let s = start();
    s = play(s, 0, 'karo-9-1');
    s = play(s, 1, 'herz-10-1');
    s = applyAction(s, { type: 'announce', seat: 2, level: 're-kontra' });
    s = play(s, 2, 'karo-9-2');
    s = play(s, 3, 'karo-K-2');
    // Stich 2: Kontra spielt Pik aus, der Partner sticht mit Pik Dame, Seat 0 sitzt hinten.
    s = play(s, 1, 'pik-A-1');
    s = play(s, 2, 'pik-D-1');
    s = play(s, 3, 'pik-9-1');
    const c = choices(s, 0);
    expect(c).toContain('kreuz-A');
    expect(c).not.toContain('kreuz-D');
    const a = botAction(s, 0, 'schwer', createRng(3));
    expect(a).toMatchObject({ type: 'play' });
    expect(['kreuz-A-1', 'kreuz-10-1', 'herz-A-1']).toContain((a as { card: string }).card);
  });

  it('sticht eine Fehlfarbe mindestens mit dem Karo Buben ab, solange der Fuchs unterwegs ist', () => {
    let s = start();
    s = play(s, 0, 'karo-9-1');
    s = play(s, 1, 'herz-10-1');
    s = play(s, 2, 'karo-9-2');
    s = play(s, 3, 'karo-K-2');
    s = play(s, 1, 'pik-A-1');
    // Seat 2 ist pikfrei und sticht ab; dahinter sitzt Seat 3, der den Fuchs durchbringen könnte.
    const c = choices(s, 2);
    expect(c).not.toContain('karo-10');
    expect(c).not.toContain('karo-A');
    expect(c.some((x) => /-(B|D)$/.test(x))).toBe(true);
  });

  it('legt den Fuchs nicht in einen Stich, den ein Gegner dahinter noch übernehmen kann', () => {
    let s = start();
    s = play(s, 0, 'karo-9-1');
    s = play(s, 1, 'herz-10-1');
    s = play(s, 2, 'karo-9-2');
    s = play(s, 3, 'karo-K-2');
    s = play(s, 1, 'karo-K-1');
    expect(choices(s, 2)).not.toContain('karo-A');
  });

  it('wirft den Fuchs im vorletzten Stich in den sicheren Partnerstich, statt ihn zu behalten', () => {
    const s = structuredClone(start());
    const C = (id: string) => cards(id);
    // Nachgestellt: zwei Karten je Hand, eine Dulle ist noch unterwegs.
    s.hands = [C('kreuz-K-1'), C('pik-K-1'), C('karo-A-1 pik-D-1'), C('pik-9-1')];
    s.tricks = [{ leader: 1, plays: [{ seat: 1, card: C('herz-10-1')[0]! }], winner: 1, eyes: 10 }] as GameState['tricks'];
    s.currentTrick = {
      leader: 3,
      plays: [
        { seat: 3, card: C('herz-9-1')[0]! },
        { seat: 0, card: C('kreuz-D-1')[0]! },
        { seat: 1, card: C('herz-9-2')[0]! },
      ],
    } as GameState['currentTrick'];
    s.turn = 2;
    expect(choices(s, 2)).toEqual(['karo-A']);
  });

  it('schmiert den Fuchs in den fast sicheren Partnerstich statt einer Zehn (tills Spiel)', () => {
    // Nachgestellt aus einem geteilten Spiel: Re sind Seat 0 und 1. Stich 8: Seat 3 spielt Herz König,
    // Seat 0 sticht mit der letzten Kreuz Dame, nur noch die zweite Dulle (unbekannt wo) schlägt sie.
    // Früher legte Seat 1 die Kreuz Zehn, hob den Fuchs auf und verlor ihn im letzten Stich.
    const hands = [
      'pik-A-1 kreuz-10-1 pik-K-1 karo-10-2 kreuz-9-2 herz-A-1 herz-D-2 pik-D-2 herz-B-1 kreuz-D-2 pik-K-2 karo-A-2',
      'kreuz-10-2 pik-B-2 pik-9-2 kreuz-D-1 kreuz-A-1 herz-9-1 karo-D-1 herz-B-2 kreuz-B-2 karo-A-1 karo-K-2 kreuz-K-2',
      'karo-9-2 kreuz-B-1 pik-10-1 karo-K-1 herz-A-2 herz-D-1 pik-D-1 karo-D-2 kreuz-A-2 kreuz-K-1 pik-B-1 pik-9-1',
      'herz-K-1 karo-10-1 herz-K-2 pik-A-2 karo-B-2 herz-9-2 karo-9-1 kreuz-9-1 karo-B-1 herz-10-1 pik-10-2 herz-10-2',
    ].map(cards);
    let s = createGame(defaultConfig(3), hands);
    for (const seat of [0, 1, 2, 3] as Seat[]) s = applyAction(s, { type: 'declare', seat, reservation: { type: 'gesund' } });
    const moves =
      '0:pik-A-1 1:pik-9-2 2:pik-9-1 3:pik-10-2 0:herz-A-1 1:herz-9-1 2:herz-A-2 3:herz-9-2 0:herz-D-2 1:kreuz-D-1 2:karo-9-2 3:karo-9-1 ' +
      '1:kreuz-A-1 2:kreuz-K-1 3:kreuz-9-1 0:kreuz-10-1 1:kreuz-B-2 2:karo-D-2 3:karo-B-2 0:pik-D-2 0:pik-K-1 1:pik-B-2 2:pik-10-1 3:pik-A-2 ' +
      '1:herz-B-2 2:karo-K-1 3:herz-10-2 0:herz-B-1 3:herz-K-2 0:kreuz-D-2';
    for (const m of moves.split(' ')) {
      const [seat, id] = m.split(':');
      s = play(s, Number(seat) as Seat, id!);
    }
    expect(choices(s, 1)).toEqual(['karo-A']);
    expect(botAction(s, 1, 'mittel', createRng(1))).toMatchObject({ type: 'play', card: 'karo-A-1' });
  });

  it('legt den Fuchs in den sicheren Partnerstich, auch wenn eine Zehn mehr Augen hätte', () => {
    let s = start();
    s = play(s, 0, 'karo-9-1');
    s = play(s, 1, 'herz-10-1');
    s = applyAction(s, { type: 'announce', seat: 2, level: 're-kontra' });
    s = play(s, 2, 'karo-9-2');
    s = play(s, 3, 'karo-K-2');
    // Stich 2: Seat 1 spielt Pik Ass aus, Seat 2 (Re) sticht mit Pik Dame, Seat 3 bedient, Seat 0 (Re)
    // ist hinten. Seat 0 bekommt den zweiten Fuchs (getauscht gegen seinen Karo Buben).
    s = play(s, 1, 'pik-A-1');
    s = play(s, 2, 'pik-D-1');
    s = play(s, 3, 'pik-9-1');
    s = structuredClone(s);
    s.hands[0] = cards('kreuz-D-1 karo-A-2 kreuz-A-1 kreuz-10-1 kreuz-K-1 kreuz-9-1 herz-D-1 pik-B-1 herz-A-1 herz-K-1 herz-9-1');
    s.hands[3] = cards('pik-K-2 pik-9-2 herz-D-2 karo-D-2 kreuz-B-1 kreuz-B-2 pik-B-2 karo-B-2 karo-B-1 karo-10-2');
    expect(choices(s, 0)).toEqual(['karo-A']);
  });

  it('darf den Fuchs im vorletzten Stich auch in einen unsicheren Stich geben (Probespiele rechnen genau)', () => {
    const s = structuredClone(start());
    const C = (id: string) => cards(id);
    // Zwei Trümpfe auf der Hand, dahinter ein Gegner: Behalten hieße, ihn im letzten Stich sicher zu verlieren.
    s.hands = [C('kreuz-K-1'), C('karo-10-2 karo-A-1'), C('herz-D-1 pik-D-1'), C('herz-K-1 karo-B-1')];
    s.tricks = [{ leader: 1, plays: [{ seat: 1, card: C('herz-10-1')[0]! }], winner: 1, eyes: 10 }] as GameState['tricks'];
    s.currentTrick = { leader: 3, plays: [{ seat: 3, card: C('herz-K-2')[0]! }, { seat: 0, card: C('kreuz-K-2')[0]! }] } as GameState['currentTrick'];
    s.hands[3] = C('karo-B-1');
    s.hands[0] = C('kreuz-9-1');
    s.turn = 1;
    expect(choices(s, 1).sort()).toEqual(['karo-10', 'karo-A']);
  });

  describe('Dulle in tills Spiel (zweite Dulle noch beim Gegner)', () => {
    const hands = [
      'pik-B-1 herz-9-1 karo-B-1 pik-K-2 herz-D-1 kreuz-10-1 karo-D-1 karo-K-1 pik-D-2 pik-A-1 pik-K-1 herz-K-1',
      'herz-10-1 kreuz-9-2 herz-D-2 kreuz-D-1 pik-D-1 kreuz-B-1 herz-B-1 pik-A-2 herz-B-2 karo-10-1 pik-9-2 pik-10-2',
      'herz-9-2 kreuz-K-1 kreuz-A-2 herz-10-2 karo-A-2 pik-10-1 herz-K-2 karo-9-2 pik-B-2 karo-9-1 karo-D-2 karo-K-2',
      'kreuz-B-2 kreuz-A-1 pik-9-1 kreuz-9-1 kreuz-10-2 herz-A-1 herz-A-2 kreuz-K-2 karo-10-2 kreuz-D-2 karo-B-2 karo-A-1',
    ].map(cards);
    const moves =
      '0:pik-A-1 1!re-kontra 1:pik-9-2 2:pik-10-1 3:pik-9-1 0:herz-D-1 1:herz-B-1 2:karo-9-2 3:kreuz-D-2 3:herz-A-1 0:herz-9-1 1:pik-A-2 2:herz-9-2 ' +
      '3:kreuz-A-1 0:kreuz-10-1 1:kreuz-9-2 2:kreuz-K-1 3:kreuz-K-2 0:pik-K-2 1:karo-10-1 2:kreuz-A-2 1:herz-D-2 2:karo-K-2 3:kreuz-B-2 0:pik-D-2 ' +
      '0:karo-B-1 1:herz-B-2 2:pik-B-2 3:karo-B-2 2:herz-K-2 3:herz-A-2 0:herz-K-1 1:pik-10-2 3:kreuz-9-1 0:pik-K-1 1:kreuz-B-1 2:karo-D-2 ' +
      '2:karo-A-2 3:karo-10-2 0:pik-B-1 1:pik-D-1 1:herz-10-1';
    const replay = (upTo: number) => {
      let s = createGame(defaultConfig(3), hands.map((h) => h.slice()));
      for (const seat of [0, 1, 2, 3] as Seat[]) s = applyAction(s, { type: 'declare', seat, reservation: { type: 'gesund' } });
      for (const m of moves.split(' ').slice(0, upTo)) {
        const [seat, id] = m.split(/[:!]/);
        s = m.includes('!') ? applyAction(s, { type: 'announce', seat: Number(seat) as Seat, level: 're-kontra' }) : play(s, Number(seat) as Seat, id!);
      }
      return s;
    };

    it('holt als Letzter die eigene Dulle heim statt mit der Pik Dame zu stechen', () => {
      // Stich 10: Karo Ass, Karo 10, Pik Bube liegen; Seat 1 gewinnt mit Dulle oder Pik Dame sicher.
      expect(choices(replay(40), 1)).toEqual(['herz-10']);
    });

    it('spielt im vorletzten Stich nicht nur die Dulle in die zweite hinein aus', () => {
      // Stich 11 nach Pik Dame im Stich davor: Dulle und Kreuz Dame auf der Hand.
      expect(choices(replay(41), 1).sort()).toEqual(['herz-10', 'kreuz-D']);
    });
  });

  it('spielt ein Fehl-Ass aus, dessen Farbe noch nicht lief, statt Trumpf', () => {
    const s = start();
    expect(choices(s, 0).sort()).toEqual(['herz-A', 'kreuz-A']);
  });
});

describe('Partner aus dem Spiel erschließen', () => {
  it('Abwerfen einer Zehn in einen fremden Stich ist ein Hinweis, Bedienen erst mit späterer Wahl', async () => {
    const { partnerSignals } = await import('../src/index.js');
    let s = start();
    // Stich 1: Seat 0 spielt Kreuz Ass, alle bedienen bis auf Seat 2 (wirft Kreuz König? nein: bedient)
    s = play(s, 0, 'kreuz-A-1');
    s = play(s, 1, 'kreuz-10-2'); // bedient mit der Zehn: noch kein Hinweis
    s = play(s, 2, 'kreuz-K-2');
    s = play(s, 3, 'karo-K-2'); // sticht
    expect(partnerSignals(s)).toEqual([]);
    // Stich 2 (Seat 3 kommt raus): Pik, Seat 0 ist pikfrei und wirft die Kreuz Zehn ab.
    s = play(s, 3, 'pik-K-2');
    s = play(s, 0, 'kreuz-10-1');
    expect(partnerSignals(s)).toEqual([{ a: 0, b: 3 }]);
  });

  it('schließt aus der eigenen Karte nicht auf den eigenen Partner (till, Fuchs im 6. Stich)', async () => {
    const { partnerSignals } = await import('../src/index.js');
    const { pimcScores } = await import('../src/pimc.js');
    let s = start();
    s = play(s, 0, 'kreuz-A-1');
    s = play(s, 1, 'kreuz-10-2');
    s = play(s, 2, 'kreuz-K-2');
    s = play(s, 3, 'karo-K-2');
    s = play(s, 3, 'pik-K-2');
    s = play(s, 0, 'kreuz-10-1');
    s = play(s, 1, 'pik-A-1');
    s = play(s, 2, 'karo-9-2');
    // Seat 2 hat den Stich und spielt aus; Seat 3 und Seat 0 folgen.
    s = play(s, 2, 'karo-D-1');
    s = play(s, 3, 'karo-B-2');
    expect(partnerSignals(s)).toEqual([{ a: 0, b: 3 }]);
    const scores = (seat: Seat, signals: number) => pimcScores(s, seat, legalPlays(s), 40, createRng(1), { special: 10, signals });
    // Seat 0 hat selbst geschmiert: Der Hinweis sagt ihm nichts.
    expect(s.turn).toBe(0);
    expect(scores(0, 0.75)).toEqual(scores(0, 0));
  });
});
