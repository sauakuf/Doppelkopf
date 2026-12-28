import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, type Seat, type Trick, plainScores, scoreGame, withAccusations } from '../src/index.js';
import { cards, keys, score, syntheticState } from './helpers.js';

const trick = (winner: Seat, ids: string, leader: Seat = 0): Trick => {
  const cs = cards(ids);
  return {
    leader,
    winner,
    eyes: cs.reduce((s, c) => s + ({ A: 11, '10': 10, K: 4, D: 3, B: 2, '9': 0 })[c.rank], 0),
    plays: cs.map((card, i) => ({ seat: ((leader + i) % 4) as Seat, card })),
  };
};

describe('Gewinnbedingungen und Spielwert (TSR 7)', () => {
  it('Re gewinnt mit 121 Augen', () => {
    const r = score({ reEyes: 121, reTricks: 6 });
    expect(r.winner).toBe('re');
    expect(keys(r)).toEqual(['re:gewonnen']);
    expect(r.scores).toEqual([1, 1, -1, -1]);
  });

  it('Kontra gewinnt mit 120 Augen, plus "gegen die Kreuz Damen"', () => {
    const r = score({ reEyes: 120, reTricks: 6 });
    expect(r.winner).toBe('kontra');
    expect(keys(r)).toEqual(['kontra:gegen-die-alten', 'kontra:gewonnen']);
    expect(r.scores).toEqual([-2, -2, 2, 2]);
  });

  it('unter 90, unter 60, unter 30 und schwarz', () => {
    expect(score({ reEyes: 151, reTricks: 8 }).reValue).toBe(2); // Kontra 89
    expect(score({ reEyes: 210, reTricks: 10 }).reValue).toBe(3); // Kontra 30 → nicht unter 30
    expect(score({ reEyes: 211, reTricks: 10 }).reValue).toBe(4); // Kontra 29
    const black = score({ reEyes: 0, reTricks: 0 });
    expect(keys(black)).toEqual([
      'kontra:gegen-die-alten', 'kontra:gewonnen', 'kontra:schwarz', 'kontra:unter30', 'kontra:unter60', 'kontra:unter90',
    ]);
  });

  it('Hat nur Kontra angesagt, gewinnt Re mit 120 und Kontra braucht 121', () => {
    const ann = [{ party: 'kontra' as const, level: 're-kontra' as const }];
    const re = score({ reEyes: 120, reTricks: 6, announcements: ann });
    expect(re.winner).toBe('re');
    expect(re.reValue).toBe(3); // gewonnen + Kontra angesagt (2)
    const kontra = score({ reEyes: 119, reTricks: 6, announcements: ann });
    expect(kontra.winner).toBe('kontra');
    expect(kontra.reValue).toBe(-4);
  });

  it('Re mit "keine 90": Re braucht 151, Kontra gewinnt schon mit 90', () => {
    const ann = [{ party: 're' as const, level: 'keine90' as const }];
    const lost = score({ reEyes: 150, reTricks: 7, announcements: ann });
    expect(lost.winner).toBe('kontra');
    expect(keys(lost)).toEqual(['kontra:gegen-die-alten', 'kontra:gewonnen', 'kontra:re-angesagt', 'kontra:re-keine90']);
    expect(lost.reValue).toBe(-5);
    const won = score({ reEyes: 151, reTricks: 7, announcements: ann });
    expect(won.winner).toBe('re');
    expect(won.reValue).toBe(5); // gewonnen, unter 90, Re (2), keine 90
  });

  it('Re erreicht 120 gegen "keine 90" von Kontra', () => {
    const ann = [{ party: 'kontra' as const, level: 'keine90' as const }];
    const r = score({ reEyes: 120, reTricks: 6, announcements: ann });
    expect(r.winner).toBe('re');
    expect(keys(r)).toEqual(['re:gegen-keine90', 're:gewonnen', 're:kontra-angesagt', 're:kontra-keine90']);
    expect(score({ reEyes: 90, reTricks: 5, announcements: ann }).winner).toBe('re');
    expect(score({ reEyes: 89, reTricks: 5, announcements: ann }).winner).toBe('kontra');
  });

  it('Schwarz abgesagt: Gegner gewinnt mit einem Stich', () => {
    const ann = [{ party: 're' as const, level: 'schwarz' as const }];
    expect(score({ reEyes: 240, reTricks: 11, announcements: ann }).winner).toBe('kontra');
    expect(score({ reEyes: 240, reTricks: 12, announcements: ann }).winner).toBe('re');
  });

  it('Erreichen beide ihre Absage nicht, gewinnt niemand (TSR 7.1.3)', () => {
    const ann = [
      { party: 're' as const, level: 'keine60' as const },
      { party: 'kontra' as const, level: 'keine90' as const },
    ];
    const r = score({ reEyes: 170, reTricks: 8, announcements: ann });
    expect(r.winner).toBeNull();
    // Nur (a), (e), (f): Kontra unter 90, Re hat 120 gegen "keine 90" erreicht.
    expect(keys(r)).toEqual(['re:gegen-keine90', 're:unter90']);
    expect(r.reValue).toBe(2);
  });
});

describe('Sonderpunkte (TSR 7.2.3)', () => {
  it('Fuchs gefangen, Doppelkopf, Karlchen', () => {
    const r = score({
      reEyes: 130,
      reTricks: 6,
      extraTricks: [
        // Re (Sitz 0) fängt das Karo Ass von Kontra (Sitz 2): Fuchs
        trick(0, 'karo-10-1 karo-9-1 karo-A-1 karo-K-1', 0),
        // Eigenes Karo Ass (Sitz 1 ist Re): kein Fuchs
        trick(0, 'karo-9-2 karo-A-2 karo-K-2 karo-B-2', 0),
        // Doppelkopf für Kontra: 41 Augen
        trick(2, 'pik-A-1 pik-A-2 pik-10-1 kreuz-10-1', 0),
        // Letzter Stich mit Kreuz Bube von Kontra (Sitz 3): Karlchen
        trick(3, 'herz-9-1 kreuz-9-1 kreuz-9-2 kreuz-B-1', 0),
      ],
    });
    expect(r.winner).toBe('re');
    expect(keys(r)).toEqual(['kontra:doppelkopf', 'kontra:karlchen', 're:fuchs', 're:gewonnen']);
    expect(r.reValue).toBe(0);
    expect(r.items.find((i) => i.key === 'fuchs')!.trickNumber).toBe(9);
  });

  it('Beim Solo gibt es keine Sonderpunkte, der Solist zählt dreifach', () => {
    const r = score({
      contract: { type: 'solo', soloist: 0, kind: 'buben', pflicht: true, vorgefuehrt: false },
      parties: ['re', 'kontra', 'kontra', 'kontra'],
      reEyes: 121,
      reTricks: 6,
      announcements: [{ party: 're', level: 're-kontra' }],
      extraTricks: [trick(1, 'pik-A-1 pik-A-2 pik-10-1 kreuz-10-1', 0)],
    });
    expect(r.scoring).toBe('solo');
    expect(keys(r)).toEqual(['re:gewonnen', 're:re-angesagt']);
    expect(r.scores).toEqual([9, -3, -3, -3]);
  });

  it('Verlorenes Solo: kein "gegen die Alten"', () => {
    const r = score({
      contract: { type: 'solo', soloist: 2, kind: 'damen', pflicht: false, vorgefuehrt: false },
      parties: ['kontra', 'kontra', 're', 'kontra'],
      reEyes: 100,
      reTricks: 5,
    });
    expect(keys(r)).toEqual(['kontra:gewonnen']);
    expect(r.scores).toEqual([1, 1, -3, 1]);
  });
});

describe('Hausregeln der Wertung (Standardeinstellungen)', () => {
  const rules = DEFAULT_RULES;

  it('Re/Kontra zählen nur 1 Punkt', () => {
    const r = score({ rules, reEyes: 121, reTricks: 6, announcements: [{ party: 're', level: 're-kontra' }, { party: 'kontra', level: 're-kontra' }] });
    expect(keys(r)).toEqual(['re:gewonnen', 're:kontra-angesagt', 're:re-angesagt']);
    expect(r.reValue).toBe(3);
  });

  it('Option: Ansagen verdoppeln den Spielwert', () => {
    const doubled = { ...rules, announcementsDouble: true };
    // Gewonnen + unter 90 = 2, Re verdoppelt → 4, Kontra verdoppelt → 8
    const r = score({ rules: doubled, reEyes: 151, reTricks: 8, announcements: [{ party: 're', level: 're-kontra' }, { party: 'kontra', level: 're-kontra' }] });
    expect(r.reValue).toBe(8);
    expect(keys(r)).toEqual(['re:gewonnen', 're:kontra-verdoppelt', 're:re-verdoppelt', 're:unter90']);
    expect(score({ rules: doubled, reEyes: 151, reTricks: 8 }).reValue).toBe(2);
  });

  const solo = { type: 'solo' as const, soloist: 0 as Seat, kind: 'buben' as const, pflicht: false, vorgefuehrt: false };
  const soloParties = ['re', 'kontra', 'kontra', 'kontra'] as const;

  it('Doppelkopf gilt auch im Solo', () => {
    const r = score({
      rules, contract: solo, parties: [...soloParties], reEyes: 121, reTricks: 6,
      extraTricks: [trick(1, 'pik-A-1 pik-A-2 pik-10-1 kreuz-10-1', 0)],
    });
    expect(keys(r)).toEqual(['kontra:doppelkopf', 're:gewonnen']);
    expect(r.scores).toEqual([0, 0, 0, 0]);
  });

  it('Karlchen gefangen und Fuchs am Schwanz, aber nicht im Solo', () => {
    // Letzter Stich: Re (Sitz 0) gewinnt mit Kreuz Dame, fängt Fuchs und Karlchen von Kontra (Sitz 2 und 3)
    const last = trick(0, 'kreuz-D-1 pik-9-1 karo-A-1 kreuz-B-1', 0);
    const normal = score({ rules, reEyes: 130, reTricks: 6, extraTricks: [last] });
    expect(keys(normal)).toEqual(['re:fuchs-am-schwanz', 're:gewonnen', 're:karlchen-gefangen']);
    expect(normal.items.find((i) => i.key === 'fuchs-am-schwanz')!.points).toBe(2);
    expect(normal.reValue).toBe(4); // gewonnen 1, Fuchs am Schwanz 2, Karlchen gefangen 1
    const inSolo = score({ rules, contract: solo, parties: [...soloParties], reEyes: 130, reTricks: 6, extraTricks: [last] });
    expect(keys(inSolo)).toEqual(['re:gewonnen']);
  });

  it('Fuchs am Schwanz: nur der im letzten Stich gefangene Fuchs zählt doppelt', () => {
    // Eigener Fuchs gewinnt den letzten Stich: kein Sonderpunkt (anders als beim Karlchen)
    const own = score({ rules, reEyes: 130, reTricks: 6, extraTricks: [trick(0, 'karo-A-1 pik-9-1 karo-9-1 pik-9-2', 0)] });
    expect(keys(own)).toEqual(['re:gewonnen']);
    // Fuchs des Partners im letzten Stich: kein Sonderpunkt
    const partner = score({ rules, reEyes: 130, reTricks: 6, extraTricks: [trick(0, 'kreuz-D-1 karo-A-1 pik-9-1 pik-9-2', 0)] });
    expect(keys(partner)).toEqual(['re:gewonnen']);
    // Kontra fängt beide Füchse von Re im letzten Stich: 2 × 2 Punkte
    const both = score({ rules, reEyes: 130, reTricks: 6, extraTricks: [trick(2, 'karo-A-1 karo-A-2 kreuz-D-1 pik-9-2', 0)] });
    expect(keys(both)).toEqual(['kontra:fuchs-am-schwanz', 'kontra:fuchs-am-schwanz', 're:gewonnen']);
    expect(both.reValue).toBe(1 - 4);
    // Vorher gefangen: normaler Fuchs, 1 Punkt
    const early = score({ rules, reEyes: 130, reTricks: 6, extraTricks: [
      trick(0, 'kreuz-D-1 pik-9-1 karo-A-1 pik-9-2', 0),
      trick(0, 'kreuz-D-2 pik-K-1 karo-9-1 pik-K-2', 0),
    ] });
    expect(early.items.filter((i) => i.special).map((i) => [i.key, i.points])).toEqual([['fuchs', 1]]);
  });

  it('Fuchs am Schwanz aus: im letzten Stich gefangen zählt wie jeder Fuchs 1 Punkt', () => {
    const off = { ...rules, specials: { ...rules.specials, fuchsAmSchwanz: 'aus' as const } };
    const r = score({ rules: off, reEyes: 130, reTricks: 6, extraTricks: [trick(0, 'kreuz-D-1 pik-9-1 karo-A-1 pik-9-2', 0)] });
    expect(keys(r)).toEqual(['re:fuchs', 're:gewonnen']);
    expect(r.reValue).toBe(2);
    // Ohne „Fuchs gefangen“ gilt die Hausregel trotzdem für den letzten Stich
    const onlyTail = { ...rules, specials: { ...rules.specials, fuchsGefangen: 'aus' as const } };
    expect(keys(score({ rules: onlyTail, reEyes: 130, reTricks: 6, extraTricks: [trick(0, 'kreuz-D-1 pik-9-1 karo-A-1 pik-9-2', 0)] })))
      .toEqual(['re:fuchs-am-schwanz', 're:gewonnen']);
  });

  it('Sonderpunkte lassen sich abschalten', () => {
    const off = { ...rules, specials: { ...rules.specials, fuchsGefangen: 'aus' as const, fuchsAmSchwanz: 'aus' as const, karlchenGefangen: 'aus' as const } };
    const last = trick(0, 'kreuz-D-1 pik-9-1 karo-A-1 kreuz-B-1', 0);
    expect(keys(score({ rules: off, reEyes: 130, reTricks: 6, extraTricks: [last] }))).toEqual(['re:gewonnen']);
  });
});

describe('plainScores: Punkte ohne Hausregeln zum Erhöhen', () => {
  const both = { reEyes: 160, reTricks: 8, announcements: [{ party: 're' as const, level: 're-kontra' as const }, { party: 'kontra' as const, level: 're-kontra' as const }] };
  // Gewonnen, keine 90, Re, Kontra.
  it('ist an jedem Tisch gleich, egal was eine Ansage bringt', () => {
    for (const over of [{ announcementsDouble: true }, { announcementsDouble: false, onePointPerAnnouncement: true }, { announcementsDouble: false, onePointPerAnnouncement: false }]) {
      expect(plainScores(score({ ...both, rules: { ...DEFAULT_RULES, ...over } }))).toEqual([4, 4, -4, -4]);
    }
  });

  it('lässt Bock und Strafpunkte weg, das Solo zählt dreifach', () => {
    const state = syntheticState({ ...both, contract: { type: 'solo', soloist: 0, kind: 'damen', pflicht: false, vorgefuehrt: false }, parties: ['re', 'kontra', 'kontra', 'kontra'] });
    const bock = scoreGame({ ...state, config: { ...state.config, bock: true } });
    expect(bock.scores[0]).toBeGreaterThan(12);
    expect(plainScores(withAccusations(bock, [{ seat: 1, accused: 0, suit: 'pik', correct: false, culprit: 1, value: 1 }]))).toEqual([12, -4, -4, -4]);
  });
});
