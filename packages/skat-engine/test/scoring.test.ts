import { describe, expect, it } from 'vitest';
import { type GameState, type Seat, ISKO_RULES, scoreGame } from '../src/index.js';
import { decl, finishedState, game } from './helpers.js';

const HERZ_MIT_2 = 'kreuz-B pik-B herz-A';
const GRAND_OHNE_3 = 'karo-B herz-A herz-10 herz-K herz-D herz-9 herz-8 herz-7 pik-A pik-10';

describe('Farbspiel und Grand', () => {
  it('Herz mit 2, Spiel 3: 30, nach Seeger-Fabian +80', () => {
    const r = scoreGame(finishedState({ declaration: decl('herz'), soloHand: HERZ_MIT_2, soloEyes: 61, soloTricks: 4 }));
    expect(r.matadors).toBe(2);
    expect(r.multiplier).toBe(3);
    expect(r.won).toBe(true);
    expect(r.value).toBe(30);
    expect(r.listValue).toBe(30);
    expect(r.scores).toEqual([80, 0, 0]);
  });

  it('60 Augen verloren: doppelt, −50 und 40 je Gegenspieler', () => {
    const r = scoreGame(finishedState({ declaration: decl('herz'), soloHand: HERZ_MIT_2, soloEyes: 60, soloTricks: 4 }));
    expect(r.won).toBe(false);
    expect(r.listValue).toBe(-60);
    expect(r.scores).toEqual([-110, 40, 40]);
  });

  it('Grand Hand ohne 3: 5 × 24 = 120', () => {
    const r = scoreGame(finishedState({ declaration: decl('grand', { hand: true }), soloHand: GRAND_OHNE_3, soloEyes: 70, soloTricks: 5 }));
    expect(r.matadors).toBe(-3);
    expect(r.value).toBe(120);
  });

  it('Schneider erreicht erhöht um eine Stufe, Schwarz um eine weitere', () => {
    const schneider = scoreGame(finishedState({ declaration: decl('herz'), soloHand: HERZ_MIT_2, soloEyes: 90, soloTricks: 8 }));
    expect(schneider.schneider).toBe(true);
    expect(schneider.value).toBe(40);
    const schwarz = scoreGame(finishedState({ declaration: decl('herz', { hand: true }), soloHand: HERZ_MIT_2, soloEyes: 120, soloTricks: 10 }));
    expect(schwarz.schwarz).toBe(true);
    expect(schwarz.multiplier).toBe(6);
    expect(schwarz.value).toBe(60);
  });

  it('Alleinspieler Schneider: verloren mit Schneiderstufe', () => {
    const r = scoreGame(finishedState({ declaration: decl('herz'), soloHand: HERZ_MIT_2, soloEyes: 30, soloTricks: 2 }));
    expect(r.schneider).toBe(true);
    expect(r.listValue).toBe(-80);
  });

  it('Schneider angesagt, aber nicht erreicht: verloren, die Ansage zählt mit', () => {
    const r = scoreGame(finishedState({ declaration: decl('herz', { hand: true, schneider: true }), soloHand: HERZ_MIT_2, soloEyes: 85, soloTricks: 7 }));
    expect(r.won).toBe(false);
    expect(r.multiplier).toBe(5);
    expect(r.listValue).toBe(-100);
  });

  it('Schwarz angesagt, aber ein Stich abgegeben: verloren', () => {
    const r = scoreGame(
      finishedState({ declaration: decl('herz', { hand: true, schneider: true, schwarz: true }), soloHand: HERZ_MIT_2, soloEyes: 118, soloTricks: 9 }),
    );
    expect(r.won).toBe(false);
  });

  it('Überreizt: verloren mit dem nächsten Vielfachen des Grundwerts', () => {
    const r = scoreGame(finishedState({ declaration: decl('herz'), soloHand: 'kreuz-B herz-A', bid: 36, soloEyes: 80, soloTricks: 6 }));
    expect(r.matadors).toBe(1);
    expect(r.ueberreizt).toBe(true);
    expect(r.won).toBe(false);
    expect(r.value).toBe(40);
    expect(r.listValue).toBe(-80);
  });

  it('Kontra/Re und Bock vervielfachen den Spielwert', () => {
    const kontraRe = scoreGame(finishedState({ declaration: decl('herz'), soloHand: HERZ_MIT_2, soloEyes: 61, soloTricks: 4, kontra: 2 }));
    expect(kontraRe.kontraFactor).toBe(4);
    expect(kontraRe.value).toBe(120);
    const bock = scoreGame(finishedState({ declaration: decl('herz'), soloHand: HERZ_MIT_2, soloEyes: 61, soloTricks: 4, config: { bockFactor: 2 } }));
    expect(bock.value).toBe(60);
  });

  it('Einfache Wertung und Prämie am Vierertisch', () => {
    const einfach = scoreGame(
      finishedState({ declaration: decl('herz'), soloHand: HERZ_MIT_2, soloEyes: 50, soloTricks: 4, config: { rules: { ...ISKO_RULES, scoring: 'einfach' } } }),
    );
    expect(einfach.scores).toEqual([-60, 0, 0]);
    const vier = scoreGame(finishedState({ declaration: decl('herz'), soloHand: HERZ_MIT_2, soloEyes: 50, soloTricks: 4, config: { tableSize: 4 } }));
    expect(vier.scores).toEqual([-110, 30, 30]);
  });
});

describe('Null', () => {
  it('Festwerte 23, 35, 46, 59; verloren doppelt', () => {
    const won = scoreGame(finishedState({ declaration: decl('null'), soloHand: HERZ_MIT_2, soloEyes: 0, soloTricks: 0 }));
    expect(won.won).toBe(true);
    expect(won.scores).toEqual([73, 0, 0]);
    const lost = scoreGame(finishedState({ declaration: decl('null', { hand: true, ouvert: true }), soloHand: HERZ_MIT_2, soloEyes: 10, soloTricks: 1 }));
    expect(lost.won).toBe(false);
    expect(lost.listValue).toBe(-118);
    expect(lost.scores).toEqual([-168, 40, 40]);
    const handNull = scoreGame(finishedState({ declaration: decl('null', { hand: true }), soloHand: HERZ_MIT_2, soloEyes: 0, soloTricks: 0 }));
    expect(handNull.value).toBe(35);
    const ouvert = scoreGame(finishedState({ declaration: decl('null', { ouvert: true }), soloHand: HERZ_MIT_2, soloEyes: 0, soloTricks: 0 }));
    expect(ouvert.value).toBe(46);
  });
});

describe('Bockrunden-Ereignisse', () => {
  const bockRules = { ...ISKO_RULES, bock: true, bockTriggers: { ...ISKO_RULES.bockTriggers, schneider: true, 'grand-hand': true, ueberreizt: true, schwarz: true } };
  it('60:60, Kontra verloren, Re, Schneider, Grand Hand, überreizt', () => {
    const sechzig = scoreGame(finishedState({ declaration: decl('herz'), soloHand: HERZ_MIT_2, soloEyes: 60, soloTricks: 4, kontra: 2, config: { rules: bockRules } }));
    expect(sechzig.bockEvents).toEqual(['kontra-verloren', 're', 'sechzig']);
    const grand = scoreGame(finishedState({ declaration: decl('grand', { hand: true }), soloHand: GRAND_OHNE_3, soloEyes: 95, soloTricks: 8, config: { rules: bockRules } }));
    expect(grand.bockEvents).toEqual(['schneider', 'grand-hand']);
    const over = scoreGame(finishedState({ declaration: decl('herz'), soloHand: 'kreuz-B herz-A', bid: 36, soloEyes: 80, soloTricks: 6, config: { rules: bockRules } }));
    expect(over.bockEvents).toEqual(['ueberreizt']);
  });
  it('nur eingeschaltete Auslöser und nur mit Bockrunden', () => {
    const off = scoreGame(finishedState({ declaration: decl('herz'), soloHand: HERZ_MIT_2, soloEyes: 60, soloTricks: 4 }));
    expect(off.bockEvents).toEqual([]);
    const onlySechzig = { ...ISKO_RULES, bock: true, bockTriggers: { ...ISKO_RULES.bockTriggers, 'kontra-verloren': false } };
    const r = scoreGame(finishedState({ declaration: decl('herz'), soloHand: HERZ_MIT_2, soloEyes: 60, soloTricks: 4, kontra: 1, config: { rules: onlySechzig } }));
    expect(r.bockEvents).toEqual(['sechzig']);
  });
});

/** Ramsch-Zustand mit Stichen je Sitz (Augen, Anzahl). Der letzte Stich geht an `last`. */
function ramschState(perSeat: [number, number][], last: Seat, rules = {}, skat = 'karo-7 karo-8'): GameState {
  const base = game({ skat }, { forceRamsch: true }, { ramsch: true, ...rules });
  const tricks: GameState['tricks'] = [];
  perSeat.forEach(([eyes, count], seat) => {
    for (let i = 0; i < count; i++) tricks.push({ leader: 0, plays: [], winner: seat as Seat, eyes: i === 0 ? eyes : 0 });
  });
  const i = tricks.findIndex((t) => t.winner === last && t.eyes === 0);
  if (i >= 0) tricks.push(tricks.splice(i, 1)[0]!);
  else tricks.push(tricks.splice(tricks.findIndex((t) => t.winner === last), 1)[0]!);
  return { ...base, phase: 'finished', tricks };
}

describe('Ramsch', () => {
  it('Wer die meisten Augen hat, verliert sie; der Skat geht an den letzten Stich', () => {
    const r = scoreGame(ramschState([[40, 4], [45, 3], [35, 3]], 0));
    expect(r.type).toBe('ramsch');
    expect(r.eyes).toEqual([40, 45, 35]);
    expect(r.ramsch?.losers).toEqual([1]);
    expect(r.scores).toEqual([0, -45, 0]);
  });
  it('Skat zählt für den letzten Stich und kann den Verlierer ändern', () => {
    const r = scoreGame(ramschState([[40, 4], [45, 3], [24, 3]], 0, {}, 'herz-A karo-7'));
    expect(r.eyes[0]).toBe(51);
    expect(r.ramsch?.losers).toEqual([0]);
    expect(r.listValue).toBe(-51);
  });
  it('Jungfrau verdoppelt, Gleichstand trifft beide', () => {
    const r = scoreGame(ramschState([[60, 5], [60, 5], [0, 0]], 0));
    expect(r.ramsch?.losers).toEqual([0, 1]);
    expect(r.ramsch?.jungfrau).toEqual([2]);
    expect(r.scores).toEqual([-120, -120, 0]);
    const ohne = scoreGame(ramschState([[60, 5], [60, 5], [0, 0]], 0, { ramschJungfrau: false }));
    expect(ohne.scores).toEqual([-60, -60, 0]);
  });
  it('Durchmarsch: alle Stiche bringen 120 Punkte', () => {
    const r = scoreGame(ramschState([[120, 10], [0, 0], [0, 0]], 0));
    expect(r.ramsch?.durchmarsch).toBe(0);
    expect(r.scores).toEqual([120, 0, 0]);
    const ohne = scoreGame(ramschState([[120, 10], [0, 0], [0, 0]], 0, { ramschDurchmarsch: false }));
    expect(ohne.scores).toEqual([-480, 0, 0]);
  });
});
