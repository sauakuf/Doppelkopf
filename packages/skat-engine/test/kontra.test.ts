import { describe, expect, it } from 'vitest';
import { type GameAction, type GameState, type RuleSet, applyActions, legalKontra } from '../src/index.js';
import { decl, game } from './helpers.js';

const run = (s: GameState, ...a: GameAction[]) => applyActions(s, a);

/** Vorhand (0) spielt Grand Hand; Mittelhand (1) hat 18 gereizt, Hinterhand (2) nicht. */
function grandHand(rules: Partial<RuleSet> = {}): GameState {
  return run(
    game({ 0: 'herz-A herz-10', 1: 'herz-K herz-D', 2: 'herz-9 herz-8' }, {}, { kontra: true, ...rules }),
    { type: 'bid', seat: 1, value: 18 },
    { type: 'hold', seat: 0 },
    { type: 'pass', seat: 1 },
    { type: 'pass', seat: 2 },
    { type: 'declare', seat: 0, declaration: decl('grand', { hand: true }) },
  );
}

describe('Kontra/Re', () => {
  it('nur, wenn vereinbart', () => {
    const s = grandHand({ kontra: false });
    expect(legalKontra(s, 1)).toEqual([]);
    expect(() => run(s, { type: 'kontra', seat: 1, level: 'kontra' })).toThrow('nicht vereinbart');
  });

  it('Kontra nur, wer mindestens 18 gereizt hat (Standard)', () => {
    const s = grandHand();
    expect(legalKontra(s, 1)).toEqual(['kontra']);
    expect(legalKontra(s, 2)).toEqual([]);
    expect(() => run(s, { type: 'kontra', seat: 2, level: 'kontra' })).toThrow('18 gereizt');
    expect(legalKontra(grandHand({ kontraWho: 'alle' }), 2)).toEqual(['kontra']);
  });

  it('Re nur vom Alleinspieler, danach Schluss (ohne Bock/Hirsch)', () => {
    let s = run(grandHand(), { type: 'kontra', seat: 1, level: 'kontra' });
    expect(legalKontra(s, 1)).toEqual([]);
    expect(legalKontra(s, 0)).toEqual(['re']);
    s = run(s, { type: 'kontra', seat: 0, level: 're' });
    expect(legalKontra(s, 1)).toEqual([]);
    expect(() => run(s, { type: 'kontra', seat: 1, level: 'bock' })).toThrow('Höher');
  });

  it('mit Bock (Supra) und Hirsch (Zippe) bis ×16', () => {
    const s = run(
      grandHand({ kontraMax: 'hirsch' }),
      { type: 'kontra', seat: 1, level: 'kontra' },
      { type: 'kontra', seat: 0, level: 're' },
      { type: 'kontra', seat: 2, level: 'bock' },
      { type: 'kontra', seat: 0, level: 'hirsch' },
    );
    expect(s.kontra.map((k) => k.level)).toEqual(['kontra', 're', 'bock', 'hirsch']);
    expect(() => run(s, { type: 'kontra', seat: 1, level: 'hirsch' })).toThrow();
  });

  it('Frist: bis zum ersten Ausspielen oder bis zur eigenen ersten Karte', () => {
    const first = run(grandHand(), { type: 'play', seat: 0, card: 'herz-A' });
    expect(legalKontra(first, 1)).toEqual([]);
    const own = run(grandHand({ kontraUntil: 'eigene-karte' }), { type: 'play', seat: 0, card: 'herz-A' });
    expect(legalKontra(own, 1)).toEqual(['kontra']);
    const after = run(own, { type: 'play', seat: 1, card: 'herz-K' });
    expect(legalKontra(after, 1)).toEqual([]);
  });

  it('nicht im Ramsch und nicht vor dem Spiel', () => {
    const ramsch = run(game({}, {}, { ramsch: true, kontra: true, kontraWho: 'alle' }), { type: 'pass', seat: 1 }, { type: 'pass', seat: 2 }, { type: 'pass', seat: 0 });
    expect(legalKontra(ramsch, 1)).toEqual([]);
    expect(legalKontra(game({}, {}, { kontra: true }), 1)).toEqual([]);
  });
});
