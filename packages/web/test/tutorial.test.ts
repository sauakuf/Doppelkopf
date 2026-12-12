import { describe, expect, it } from 'vitest';
import { type Card, applyAction, cardId, legalPlays, simpleBotAction } from '@doppelkopf/engine';

const isRe = (h: readonly Card[]) => h.some((c) => c.suit === 'kreuz' && c.rank === 'D');
import { actorOf } from '../src/useTable';
import { FUNNY_NAMES, announceNotes, explainTrick, hintFor, pickNames, tutorialTable } from '../src/tutorial';
import { nameOf } from '../src/table-info';

const name = (s: number) => (s === 0 ? 'Du' : `Computer ${s}`);

function playOut(stage: 1 | 2) {
  const t = tutorialTable(stage);
  let g = t.game;
  const hints: string[] = [];
  let guard = 0;
  while (g.phase !== 'finished' && guard++ < 200) {
    const seat = actorOf(g)!;
    if (seat === t.human && g.phase === 'playing') {
      const h = hintFor(g, t.human, name, stage);
      hints.push(h.text);
      if (h.suggest) expect(legalPlays(g).map(cardId)).toContain(h.suggest);
      if (h.suggest) {
        g = applyAction(g, { type: 'play', seat, card: h.suggest });
        continue;
      }
    }
    g = applyAction(g, simpleBotAction(g, seat)!);
  }
  return { t, g, hints };
}

describe('Tutorial', () => {
  it('teilt immer dieselben Karten aus, du sitzt auf Platz 0', () => {
    const a = tutorialTable(1), b = tutorialTable(1);
    expect(a.human).toBe(0);
    expect(a.game.hands.map((h) => h.map(cardId))).toEqual(b.game.hands.map((h) => h.map(cardId)));
  });

  it('Spiel 1: du hast eine Kreuz Dame, Computer 2 die andere', () => {
    const { game } = tutorialTable(1);
    expect(isRe(game.hands[0]!)).toBe(true);
    expect(isRe(game.hands[2]!)).toBe(true);
  });

  it('Spiel 2: du hast Fuchs und Karlchen', () => {
    const ids = tutorialTable(2).game.hands[0]!.map(cardId).map((id) => id.replace(/-\d$/, ''));
    expect(ids).toContain('karo-A');
    expect(ids).toContain('kreuz-B');
  });

  it('Tipps schlagen nur erlaubte Karten vor, Spiel 2 warnt vor dem Fuchs', () => {
    const one = playOut(1);
    expect(one.g.phase).toBe('finished');
    expect(one.hints.every((h) => h.length > 0)).toBe(true);
    const two = playOut(2);
    expect(two.hints.some((h) => /Fuchs|Karlchen/.test(h))).toBe(true);
  });

  it('erklärt jeden Stich', () => {
    const { g } = playOut(1);
    for (const tr of g.tricks) expect(explainTrick(g, tr, name)).toMatch(/Computer|Du/);
  });

  it('gibt den Computern drei verschiedene lustige Namen', () => {
    const names = pickNames();
    expect(new Set(names).size).toBe(3);
    for (const n of names) expect(FUNNY_NAMES).toContain(n);
    const t = tutorialTable(1, ['A', 'B', 'C']);
    expect([1, 2, 3].map((s) => nameOf(t, s))).toEqual(['A', 'B', 'C']);
  });

  it('richtiges Deutsch für dich: „Du gewinnst“, „Du spielst auf“', () => {
    const all = [...playOut(1).hints, ...playOut(2).hints].join(' ');
    expect(all).not.toMatch(/Du (gewinnt|sticht)|spielst aus|Augen/);
    expect(all).toMatch(/Du spielst auf/);
  });

  it('schlägt beim Aufspielen ohne neues Fehl-Ass die letzte Karte einer Farbe vor', () => {
    expect(playOut(1).hints.concat(playOut(2).hints).some((h) => /frei: Wird .* noch einmal aufgespielt/.test(h))).toBe(true);
  });

  it('erklärt Ansagen', () => {
    const { g } = playOut(2);
    const fake = { ...g, tricks: g.tricks.slice(0, 2), announcements: [{ seat: 1, party: 'kontra', level: 're-kontra', handSize: 11, trickNumber: 2, reply: false }] } as typeof g;
    const [note] = announceNotes(fake, name);
    expect(note).toMatch(/Computer 1 hat „Kontra“ angesagt.*keine Kreuz Dame/);
  });
});

describe('Bedienen-Hinweis', () => {
  it('sagt „du musst bedienen“, auch wenn nur noch eine Karte übrig ist', () => {
    const t = tutorialTable(1);
    let g = t.game;
    while (g.phase !== 'finished') {
      const seat = actorOf(g)!;
      if (seat === t.human && g.phase === 'playing' && g.currentTrick!.plays.length > 0) {
        const h = hintFor(g, t.human, name, 1).text;
        const led = g.currentTrick!.plays[0]!.card;
        const trumpLed = led.rank === 'D' || led.rank === 'B' || led.suit === 'karo' || (led.suit === 'herz' && led.rank === '10');
        const has = g.hands[seat]!.some((c) => (trumpLed ? c.rank === 'D' || c.rank === 'B' || c.suit === 'karo' || (c.suit === 'herz' && c.rank === '10') : c.suit === led.suit && !(c.rank === 'D' || c.rank === 'B' || (c.suit === 'herz' && c.rank === '10'))));
        expect(h.includes('du hast aber keine')).toBe(!has);
      }
      g = applyAction(g, simpleBotAction(g, seat)!);
    }
  });
});
