/** Vorlesen bei Mau-Mau. Die Live-Region für Bildschirmleser ist schon die Liste neben der Ablage. */
import type { Prefs } from '../../prefs';
import type { SkatDeck } from '../skat/cards';
import { type NewsLine, useTableNews } from '../table-feel';
import { type MauEvent, type MauState, legalMauPlays } from './engine';
import { eventText } from './mau-text';

/** Ereignisse, die in `now` neu sind. Das Protokoll ist gekürzt: Gesucht ist das längste Ende von `before`, mit dem `now` anfängt. */
export function newEvents(before: readonly MauEvent[], now: readonly MauEvent[]): MauEvent[] {
  const [a, b] = [before, now].map((l) => l.map((e) => JSON.stringify(e)));
  for (let k = Math.min(a!.length, b!.length); k > 0; k--) if (a!.slice(-k).every((e, i) => e === b![i])) return now.slice(k);
  return [...now];
}

export function mauNews(before: MauState | null, g: MauState, me: number, name: (p: number) => string, deck: SkatDeck): NewsLine[] {
  const out = newEvents(before?.log ?? [], g.log).map((e): NewsLine => ({ kind: e.type !== 'play' ? 'info' : e.seat === me ? 'own-card' : 'card', text: eventText(e, name, deck) }));
  if (g.winner !== null) out.push({ kind: 'info', text: g.winner === me ? 'Du gewinnst das Spiel.' : `${name(g.winner)} gewinnt das Spiel.` });
  else if (g.turn === me) {
    const n = legalMauPlays(g, me).length;
    out.push({ kind: 'info', text: g.penalty > 0 && !n ? `Du bist dran und musst ${g.penalty} Karten ziehen.` : n ? `Du bist dran. ${n === 1 ? 'Eine Karte passt' : `${n} Karten passen`}.` : 'Du bist dran. Nichts passt.' });
  }
  return out;
}

export const useMauNews = (g: MauState, key: number, me: number, name: (p: number) => string, deck: SkatDeck, prefs: Prefs) => useTableNews(g, key, g.moves, (before) => mauNews(before, g, me, name, deck), prefs);
