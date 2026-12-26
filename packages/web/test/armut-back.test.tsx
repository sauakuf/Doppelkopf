import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { type GameState, type Seat, applyAction, armutCardCount, cardId, createGame, dealHands, isTrump, simpleBotAction } from '@doppelkopf/engine';
import App from '../src/App';
import { saveTable } from '../src/persist';
import { sanitizePrefs } from '../src/prefs';
import { type Table, newTable } from '../src/useTable';

class MemoryStorage {
  data = new Map<string, string>();
  getItem = (k: string) => this.data.get(k) ?? null;
  setItem = (k: string, v: string) => void this.data.set(k, v);
  removeItem = (k: string) => void this.data.delete(k);
  clear = () => this.data.clear();
}
beforeEach(() => {
  (globalThis as { localStorage?: unknown }).localStorage = new MemoryStorage();
});
afterEach(() => {
  delete (globalThis as { localStorage?: unknown }).localStorage;
});

/** Der Mensch hatte Armut mit 3 und hat drei Karten zurückbekommen; `lead`: Er spielt selbst aus. */
function armutTable(lead: boolean): Table {
  const t = newTable('Du', 4, 12);
  const me = t.human;
  const config = { ...t.next.config, dealer: ((me + (lead ? 3 : 0)) % 4) as Seat };
  const partner = ((me + 1) % 4) as Seat;
  let seed = 1;
  while (armutCardCount(dealHands(seed, config.rules)[me]!, config.rules) !== 3) seed++;
  let g = createGame(config, dealHands(seed, config.rules));
  while (g.phase === 'reservations') g = applyAction(g, { type: 'declare', seat: g.turn!, reservation: { type: g.turn === me ? 'armut' : 'gesund' } });
  g = applyAction(g, { type: 'armut-give', seat: me, cards: g.hands[me]!.filter((c) => isTrump(c, 'karo')).map(cardId) });
  while (g.phase === 'armut-angebot') g = applyAction(g, { type: 'armut-answer', seat: g.turn!, accept: g.turn === partner });
  g = applyAction(g, { type: 'armut-return', seat: partner, cards: g.hands[partner]!.slice(0, 3).map(cardId) });
  return { ...t, next: { ...t.next, config }, game: g };
}
const page = (t: Table, armutBack?: string) => {
  localStorage.setItem('doppelkopf.prefs.v1', JSON.stringify({ armutBack }));
  saveTable(t);
  return renderToStaticMarkup(<App />);
};
const count = (html: string, s: string) => html.split(s).length - 1;

describe('Bei einer Armut zurückbekommene Karten', () => {
  it('Reiter: hochgeschoben, solange man wartet', () => {
    const out = page(armutTable(false));
    expect(count(out, 'class="newtab"')).toBe(3);
    expect(count(out, 'returned waiting')).toBe(3);
    expect(out).not.toContain('back-strip');
  });

  it('Reiter: wer selbst ausspielt, sieht ihn auch, aber nicht hochgeschoben', () => {
    const out = page(armutTable(true));
    expect(count(out, 'class="newtab"')).toBe(3);
    expect(out).not.toContain('returned waiting');
  });

  it('eigene Zeile: kleine Karten über der Hand, die Hand bleibt unverändert', () => {
    const out = page(armutTable(true), 'zeile');
    const strip = out.split('class="back-strip"')[1]!.split('</div>')[0]!;
    expect(count(strip, '<img')).toBe(3);
    expect(out).not.toContain('newtab');
    expect(count(out, '(aus der Armut zurück)')).toBe(3);
  });

  it('nach der ersten eigenen Karte ist beides weg', () => {
    const t = armutTable(true);
    const game: GameState = applyAction(t.game, simpleBotAction(t.game, t.human)!);
    for (const look of ['reiter', 'zeile']) {
      const out = page({ ...t, game }, look);
      expect(out).toContain('Deine Hand, 11 Karten');
      expect(out).not.toContain('newtab');
      expect(out).not.toContain('back-strip');
    }
  });

  it('Standard ist der Reiter, Unbekanntes fällt darauf zurück', () => {
    expect(sanitizePrefs({}).armutBack).toBe('reiter');
    expect(sanitizePrefs({ armutBack: 'x' }).armutBack).toBe('reiter');
    expect(sanitizePrefs({ armutBack: 'zeile' }).armutBack).toBe('zeile');
  });
});
