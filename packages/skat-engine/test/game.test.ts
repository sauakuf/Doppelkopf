import { describe, expect, it } from 'vitest';
import { type GameAction, type GameState, IllegalActionError, applyActions, legalBids, legalDeclarations, legalPlays, cardId } from '../src/index.js';
import { decl, game } from './helpers.js';

// Geber ist Sitz 2: Vorhand 0, Mittelhand 1, Hinterhand 2.
const run = (s: GameState, ...actions: GameAction[]) => applyActions(s, actions);

describe('Reizen', () => {
  it('Mittelhand sagt Vorhand, Hinterhand sagt dem Gewinner', () => {
    let s = game();
    expect(s.turn).toBe(1);
    expect(legalBids(s)[0]).toBe(18);
    s = run(s, { type: 'bid', seat: 1, value: 18 }, { type: 'hold', seat: 0 }, { type: 'bid', seat: 1, value: 20 }, { type: 'pass', seat: 0 });
    expect(s.bidding.stage).toBe(2);
    expect(s.bidding.listener).toBe(1);
    expect(s.turn).toBe(2);
    expect(legalBids(s)[0]).toBe(22);
    s = run(s, { type: 'bid', seat: 2, value: 22 }, { type: 'pass', seat: 1 });
    expect(s.phase).toBe('skat');
    expect(s.soloist).toBe(2);
    expect(s.bid).toBe(22);
    expect(s.bidding.reached).toEqual([18, 20, 22]);
  });

  it('Mittelhand passt sofort, Hinterhand reizt Vorhand', () => {
    const s = run(game(), { type: 'pass', seat: 1 }, { type: 'bid', seat: 2, value: 18 }, { type: 'hold', seat: 0 }, { type: 'pass', seat: 2 });
    expect(s.soloist).toBe(0);
    expect(s.bid).toBe(18);
  });

  it('Nach zweimal Passe darf Vorhand selbst spielen', () => {
    const s = run(game(), { type: 'pass', seat: 1 }, { type: 'pass', seat: 2 });
    expect(s.bidding.stage).toBe(3);
    expect(s.turn).toBe(0);
    const t = run(s, { type: 'bid', seat: 0, value: 18 });
    expect(t.soloist).toBe(0);
    expect(t.phase).toBe('skat');
  });

  it('Alle passen: nach ISkO eingepasst, mit Hausregel Ramsch', () => {
    const all: GameAction[] = [{ type: 'pass', seat: 1 }, { type: 'pass', seat: 2 }, { type: 'pass', seat: 0 }];
    const isko = run(game(), ...all);
    expect(isko.phase).toBe('finished');
    expect(isko.result?.type).toBe('eingepasst');
    expect(isko.result?.scores).toEqual([0, 0, 0]);
    const ramsch = run(game({}, {}, { ramsch: true }), ...all);
    expect(ramsch.phase).toBe('playing');
    expect(ramsch.kind).toBe('ramsch');
    expect(ramsch.turn).toBe(0);
  });

  it('weist falsche Reihenfolge und Werte zurück', () => {
    const s = game();
    expect(() => run(s, { type: 'bid', seat: 0, value: 18 })).toThrow(IllegalActionError);
    expect(() => run(s, { type: 'bid', seat: 1, value: 19 })).toThrow('Ungültiger Reizwert');
    expect(() => run(s, { type: 'hold', seat: 0 })).toThrow();
    const t = run(s, { type: 'bid', seat: 1, value: 20 });
    expect(() => run(t, { type: 'bid', seat: 1, value: 22 })).toThrow('nicht an der Reihe');
    expect(legalBids(t)).toEqual([]);
    expect(() => run(t, { type: 'pickup', seat: 1 })).toThrow();
  });
});

const toSkat = (seat: 0 | 1 = 1, value = 18): GameAction[] =>
  seat === 1
    ? [{ type: 'bid', seat: 1, value }, { type: 'pass', seat: 0 }, { type: 'pass', seat: 2 }]
    : [{ type: 'bid', seat: 1, value }, { type: 'hold', seat: 0 }, { type: 'pass', seat: 1 }, { type: 'pass', seat: 2 }];

describe('Skat und Ansage', () => {
  it('Skat aufnehmen, zwei Karten drücken, ansagen', () => {
    let s = run(game({ 1: 'kreuz-B pik-B', skat: 'herz-A herz-10' }), ...toSkat());
    s = run(s, { type: 'pickup', seat: 1 });
    expect(s.hands[1]).toHaveLength(12);
    expect(s.phase).toBe('discard');
    expect(() => run(s, { type: 'discard', seat: 1, cards: ['herz-A', 'herz-A'] })).toThrow();
    expect(() => run(s, { type: 'discard', seat: 1, cards: ['herz-A', 'karo-7'] })).toThrow('hat die Karte');
    s = run(s, { type: 'discard', seat: 1, cards: ['herz-A', 'herz-10'] });
    expect(s.discarded.map(cardId)).toEqual(['herz-A', 'herz-10']);
    expect(() => run(s, { type: 'declare', seat: 1, declaration: decl('herz', { hand: true }) })).toThrow('schon aufgenommen');
    expect(() => run(s, { type: 'declare', seat: 1, declaration: decl('herz', { schneider: true }) })).toThrow('Handspiel');
    s = run(s, { type: 'declare', seat: 1, declaration: decl('kreuz') });
    expect(s.phase).toBe('playing');
    expect(s.kind).toBe('kreuz');
    expect(s.turn).toBe(0);
  });

  it('Handspiel: der Skat bleibt liegen und zählt für den Alleinspieler', () => {
    let s = run(game({ skat: 'herz-A herz-10' }), ...toSkat());
    expect(() => run(s, { type: 'declare', seat: 1, declaration: decl('grand') })).toThrow('Handspiel');
    s = run(s, { type: 'declare', seat: 1, declaration: decl('grand', { hand: true, schneider: true }) });
    expect(s.discarded.map(cardId)).toEqual(['herz-A', 'herz-10']);
    expect(s.hands[1]).toHaveLength(10);
  });

  it('prüft Schneider, Schwarz, Ouvert und Null-Werte', () => {
    const s = run(game(), ...toSkat(1, 36));
    const bad = (d: ReturnType<typeof decl>) => () => run(s, { type: 'declare', seat: 1, declaration: d });
    expect(bad(decl('herz', { hand: true, schwarz: true }))).toThrow('schließt Schneider');
    expect(bad(decl('herz', { hand: true, ouvert: true }))).toThrow('schließt Schwarz');
    expect(bad(decl('null', { hand: true, schneider: true }))).toThrow('kein Schneider');
    expect(bad(decl('null', { hand: true }))).toThrow('Überreizt');
    expect(() => run(s, { type: 'declare', seat: 1, declaration: decl('null', { hand: true, ouvert: true }) })).not.toThrow();
    const kinds = legalDeclarations(s);
    expect(kinds.some((d) => d.kind === 'null' && !d.ouvert)).toBe(false);
    expect(kinds.filter((d) => d.kind === 'grand')).toHaveLength(4);
  });
});

describe('Kartenspiel', () => {
  it('Vorhand spielt aus, Bedienpflicht, Stichgewinner spielt aus', () => {
    let s = run(
      game({
        0: 'herz-A herz-7',
        1: 'herz-10 kreuz-B kreuz-A kreuz-10 kreuz-K kreuz-D kreuz-9 kreuz-8 kreuz-7 pik-B',
        2: 'pik-A pik-10 pik-K pik-D pik-9 pik-8 pik-7 karo-A karo-10 karo-K',
      }),
      ...toSkat(),
      { type: 'declare', seat: 1, declaration: decl('grand', { hand: true }) },
    );
    s = run(s, { type: 'play', seat: 0, card: 'herz-7' });
    expect(legalPlays(s).map(cardId)).toEqual(['herz-10']);
    expect(() => run(s, { type: 'play', seat: 1, card: 'kreuz-B' })).toThrow('Bedienpflicht');
    s = run(s, { type: 'play', seat: 1, card: 'herz-10' }, { type: 'play', seat: 2, card: 'pik-A' });
    expect(s.tricks[0]?.winner).toBe(1);
    expect(s.tricks[0]?.eyes).toBe(21);
    expect(s.turn).toBe(1);
  });

  it('Null endet, sobald der Alleinspieler einen Stich macht', () => {
    let s = run(
      game({ 0: 'herz-7', 1: 'herz-A', 2: 'herz-8' }),
      ...toSkat(),
      { type: 'declare', seat: 1, declaration: decl('null', { hand: true }) },
    );
    s = run(s, { type: 'play', seat: 0, card: 'herz-7' }, { type: 'play', seat: 1, card: 'herz-A' }, { type: 'play', seat: 2, card: 'herz-8' });
    expect(s.phase).toBe('finished');
    expect(s.result?.won).toBe(false);
    expect(s.result?.listValue).toBe(-70);
  });
});
