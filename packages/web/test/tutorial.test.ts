import { describe, expect, it } from 'vitest';
import { type Card, type GameState, type Seat, applyAction, botAction, cardId, createRng, legalPlays, simpleBotAction } from '@doppelkopf/engine';

const isRe = (h: readonly Card[]) => h.some((c) => c.suit === 'kreuz' && c.rank === 'D');
import { actorOf } from '../src/useTable';
import { FUNNY_NAMES, type ProTip, announceNotes, explainTrick, hintFor, pickNames, proTip, tutorialTable } from '../src/tutorial';
import { nameOf } from '../src/table-info';

const name = (s: number) => (s === 0 ? 'Du' : `Computer ${s}`);

/** Vorschlag vom Computer „Meister“, wie ihn die App im Hintergrund rechnet (hier direkt, mit festem Zufall). */
async function meister(g: GameState, seat: Seat): Promise<ProTip | null> {
  const rng = createRng(7 + g.actions.length);
  return proTip(g, seat, async (s, x) => botAction(s, x, 'profi', rng));
}

const played = new Map<number, Promise<{ t: ReturnType<typeof tutorialTable>; g: GameState; hints: string[]; tips: (ProTip | null)[] }>>();
const playOut = (stage: 1 | 2) => {
  if (!played.has(stage)) played.set(stage, playOutNow(stage));
  return played.get(stage)!;
};

async function playOutNow(stage: 1 | 2) {
  const t = tutorialTable(stage);
  let g = t.game;
  const hints: string[] = [];
  const tips: (ProTip | null)[] = [];
  let guard = 0;
  while (g.phase !== 'finished' && guard++ < 200) {
    const seat = actorOf(g)!;
    if (seat === t.human && g.phase === 'playing') {
      const tip = await meister(g, t.human);
      tips.push(tip);
      const h = hintFor(g, t.human, name, stage, tip);
      if (tip) expect(h.suggest).toBe(tip.card);
      hints.push(h.text);
      if (h.suggest) expect(legalPlays(g).map(cardId)).toContain(h.suggest);
      if (h.suggest) {
        g = applyAction(g, { type: 'play', seat, card: h.suggest });
        continue;
      }
    }
    g = applyAction(g, simpleBotAction(g, seat)!);
  }
  return { t, g, hints, tips };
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

  it('Tipps schlagen nur erlaubte Karten vor, Spiel 2 warnt vor dem Fuchs', async () => {
    const one = await playOut(1);
    expect(one.g.phase).toBe('finished');
    expect(one.hints.every((h) => h.length > 0)).toBe(true);
    const two = await playOut(2);
    expect(two.hints.some((h) => /Fuchs|Karlchen/.test(h))).toBe(true);
  });

  it('erklärt jeden Stich', async () => {
    const { g } = await playOut(1);
    for (const tr of g.tricks) expect(explainTrick(g, tr, name)).toMatch(/Computer|Du/);
  });

  it('gibt den Computern drei verschiedene lustige Namen', () => {
    const names = pickNames();
    expect(new Set(names).size).toBe(3);
    for (const n of names) expect(FUNNY_NAMES).toContain(n);
    const t = tutorialTable(1, ['A', 'B', 'C']);
    expect([1, 2, 3].map((s) => nameOf(t, s))).toEqual(['A', 'B', 'C']);
  });

  it('richtiges Deutsch für dich: „Du gewinnst“, „Du spielst auf“', async () => {
    const all = [...(await playOut(1)).hints, ...(await playOut(2)).hints].join(' ');
    expect(all).not.toMatch(/Du (gewinnt|sticht)|spielst aus|Augen/);
    expect(all).toMatch(/Du spielst auf/);
  });

  it('begründet auch beim Aufspielen, etwa die letzte Karte einer Farbe', async () => {
    expect((await playOut(1)).hints.concat((await playOut(2)).hints).some((h) => /frei: Wird .* noch einmal aufgespielt/.test(h))).toBe(true);
  });

  it('der Meister schlägt jede Karte vor; solange er rechnet, steht nur die Lage da', async () => {
    const one = await playOut(1);
    expect(one.tips.every((x) => x !== null)).toBe(true);
    expect(one.hints.every((h) => h.includes('Vorschlag vom Meister'))).toBe(true);
    const t = tutorialTable(1);
    let g = t.game;
    while (actorOf(g) !== t.human || g.phase !== 'playing') g = applyAction(g, simpleBotAction(g, actorOf(g)!)!);
    const wait = hintFor(g, t.human, name, 1);
    expect(wait.suggest).toBeNull();
    expect(wait.text).toMatch(/überlegt noch/);
  });

  it('Spiel 2: der Meister rät zur Ansage, wenn er selbst ansagen würde', async () => {
    const two = await playOut(2);
    const i = two.tips.findIndex((x) => x?.announce);
    if (i >= 0) expect(two.hints[i]).toMatch(/Der Meister würde jetzt „(Re|Kontra|keine \d+)“/);
  });

  it('erklärt Ansagen', async () => {
    const { g } = await playOut(2);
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
