import { describe, expect, it } from 'vitest';
import { type GameState, type Seat, applyAction, createRng, simpleBotAction } from '@doppelkopf/engine';
import { type Table, actorOf, advance, announcementTracker, botDelay, gameKeyOf, newTable, undoLastPlay } from '../src/useTable';
import { contractLabel, dealInfo, leadSeatOf, nameOf } from '../src/table-info';
import { intensityOf } from '../src/notify';
import { itemLabel } from '../src/labels';

const applyBot = (g: GameState, seat: Seat) => applyAction(g, simpleBotAction(g, seat)!);

/** Lässt alle vier Plätze (auch den Menschen) vom einfachen Bot spielen, bis das Spiel endet. */
function playOut(t: Table): Table {
  let g: GameState = t.game;
  for (let i = 0; i < 500 && g.phase !== 'finished'; i++) {
    const actor = actorOf(g)!;
    g = applyBot(g, actor);
  }
  return { ...t, game: g };
}

describe('Spielrunde an der Oberfläche', () => {
  it('spielt eine ganze Runde durch: Punkte gehen auf, Geber wandert, Spiele zählen hoch', () => {
    const rng = createRng(42);
    let t = newTable('Du', 4, 7);
    expect(t.session.players.map((p) => p.computer)).toEqual([false, true, true, true]);
    let games = 0;
    while (!t.session.finished && games < 40) {
      expect(nameOf(t, t.human)).toBe('Du');
      expect(t.next.seatPlayers[t.human]).toBe(0);
      const key = gameKeyOf(t);
      t = playOut(t);
      const info = dealInfo(t);
      expect(info.now).toMatch(/gibs?t, .* komms?t raus\.$/);
      t = advance(t, Math.floor(rng() * 1e9));
      games++;
      expect(gameKeyOf(t)).toBe(key + 1);
    }
    expect(t.session.finished).toBe(true);
    expect(t.session.dealsDone).toBe(16);
    expect(games).toBeGreaterThanOrEqual(16);
    expect(t.session.totals.reduce((a, b) => a + b, 0)).toBeCloseTo(0);
  });

  it('„Nächstes Spiel“ nennt den richtigen Geber und Aufspieler', () => {
    let t = newTable('Du', 4, 3);
    t = playOut(t);
    const info = dealInfo(t);
    const after = advance(t, 1);
    if (after.game.phase !== 'finished') {
      const g = after.game;
      const dealer = after.next.seatPlayers[g.config.dealer]!;
      const lead = after.next.seatPlayers[leadSeatOf(g)]!;
      const n = (p: number) => (p === 0 ? 'Du' : after.session.players[p]!.name);
      expect(info.next).toBe(`${n(dealer)} ${dealer === 0 ? 'gibst' : 'gibt'}, ${n(lead)} ${lead === 0 ? 'kommst' : 'kommt'} raus.`);
    }
  });

  it('im Pflichtsolo steht schon während des Spiels: derselbe gibt noch einmal', () => {
    const t = newTable('Du', 4, 3);
    const dealer = t.session.dealer;
    const giver = (p: number) => (p === 0 ? 'Du gibst' : `${t.session.players[p]!.name} gibt`);
    const during = (pflicht: boolean) =>
      dealInfo({ ...t, game: { ...t.game, phase: 'playing', contract: { type: 'solo', soloist: 0, kind: 'buben', pflicht, vorgefuehrt: false } } }).next;
    expect(during(true)).toContain(giver(dealer));
    expect(during(false)).toContain(giver((dealer + 1) % 4));
  });
});

describe('Ansagen erkennen', () => {
  it('meldet nur neue Ansagen im selben Spiel, auch über Spielwechsel hinweg', () => {
    const fresh = announcementTracker();
    expect(fresh(0, 0)).toBe(false);
    expect(fresh(0, 1)).toBe(true);
    expect(fresh(0, 1)).toBe(false);
    expect(fresh(1, 0)).toBe(false); // neues Spiel
    expect(fresh(1, 1)).toBe(true); // erste Ansage im neuen Spiel, obwohl die Zahl gleich der alten ist
  });

  it('Meldungen werden mit Stufe und Zahl der Ansagen stärker, höchstens 5', () => {
    expect(intensityOf('re-kontra', 1)).toBe(0);
    expect(intensityOf('re-kontra', 2)).toBe(1);
    expect(intensityOf('keine90', 2)).toBe(2);
    expect(intensityOf('schwarz', 6)).toBe(5);
  });
});

describe('Wartezeit der Computer', () => {
  const t = newTable('Du', 4, 11);
  it('wartet in der Vorbehaltsabfrage kürzer und respektiert die Sperre nach einer Ansage', () => {
    expect(botDelay(t.game, 'normal', 0, 0)).toBe(325);
    let g = t.game;
    while (g.phase === 'reservations') g = applyBot(g, actorOf(g)!);
    if (g.phase === 'playing') {
      expect(botDelay(g, 'schnell', 0, 1000)).toBe(250);
      expect(botDelay(g, 'schnell', 4000, 1000)).toBe(3150);
    }
  });
});

describe('Bezeichnungen', () => {
  it('passt die Grammatik für „Du“ an', () => {
    const name = (s: number) => (s === 0 ? 'Du' : 'Computer 1');
    expect(contractLabel({ type: 'solo', soloist: 0, kind: 'karo', pflicht: false, vorgefuehrt: false }, name)).toBe('Karo-Solo von dir');
    expect(contractLabel({ type: 'geschmissen', seat: 0, reason: 'schmeissen' }, name)).toBe('Du hast geschmissen');
    expect(contractLabel({ type: 'armut', poor: 1, partner: 0, cardCount: 3 }, name)).toBe('Armut mit 3: Computer 1 mit dir');
    // Namen, die mit „Du“ anfangen, bleiben heil.
    expect(contractLabel({ type: 'solo', soloist: 0, kind: 'karo', pflicht: false, vorgefuehrt: false }, () => 'Dustin')).toBe('Karo-Solo von Dustin');
  });

  it('benennt alle Wertungspunkte der Spiellogik', () => {
    const keys = ['gewonnen', 'unter90', 'unter60', 'unter30', 'schwarz', 're-angesagt', 'kontra-angesagt', 're-keine90', 'kontra-schwarz',
      'gegen-keine90', 'gegen-schwarz', 'gegen-die-alten', 'doppelkopf', 'fuchs', 'karlchen', 'karlchen-gefangen', 'fuchs-am-schwanz', 're-verdoppelt'];
    for (const key of keys) expect(itemLabel({ key, party: 're', points: 1, special: false })).not.toBe(key);
    expect(itemLabel({ key: 're-keine90', party: 're', points: 1, special: false })).toBe('Re „keine 90“ abgesagt');
  });
});

describe('Karte zurücknehmen', () => {
  /** Spielt mit einfachen Computern, bis `stop` zutrifft. */
  const until = (t: Table, stop: (g: GameState) => boolean): Table => {
    let g = t.game;
    for (let i = 0; i < 300 && !stop(g) && g.phase !== 'finished'; i++) g = applyBot(g, actorOf(g)!);
    return { ...t, game: g };
  };
  const humanPlayed = (t: Table) => (g: GameState) => g.phase === 'playing' && !!g.currentTrick?.plays.some((p) => p.seat === t.human);

  it('nimmt die eigene Karte samt allem, was danach kam, zurück; der Mensch ist wieder dran', () => {
    let ok = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const t0 = newTable('Du', 1, seed);
      const t = until(t0, humanPlayed(t0));
      if (t.game.phase !== 'playing') continue;
      const hand = t.game.hands[t.human]!.length;
      const u = undoLastPlay(t)!;
      expect(u).not.toBeNull();
      expect(actorOf(u.game)).toBe(t.human);
      expect(u.game.hands[t.human]!.length).toBe(hand + 1);
      expect(u.game.currentTrick?.plays.some((p) => p.seat === t.human) ?? false).toBe(false);
      ok++;
    }
    expect(ok).toBeGreaterThan(5);
  });

  it('nicht nach vollem Stich, nicht vor der ersten Karte, nicht wenn die Regel aus ist', () => {
    const t0 = newTable('Du', 1, 3);
    expect(undoLastPlay(t0)).toBeNull();
    const t = until(t0, humanPlayed(t0));
    const off = { ...t, game: { ...t.game, config: { ...t.game.config, rules: { ...t.game.config.rules, undoAllowed: false } } } };
    expect(undoLastPlay(off)).toBeNull();
    const done = until(t, (g) => g.tricks.length >= 1 && (g.currentTrick?.plays.length ?? 0) === 0);
    if (done.game.phase === 'playing' && !done.game.currentTrick?.plays.some((p) => p.seat === t.human)) expect(undoLastPlay(done)).toBeNull();
  });
});
