/** Vorlesen bei Rommé. Die Live-Region für Bildschirmleser ist schon die Liste neben der Ablage. */
import type { Prefs } from '../../prefs';
import { type NewsLine, useTableNews } from '../table-feel';
import { newEvents } from '../maumau/mau-news';
import type { RommeState } from './engine';
import { eventText } from './romme-text';

export function rommeNews(before: RommeState | null, g: RommeState, me: number, name: (p: number) => string): NewsLine[] {
  const out = newEvents(before?.log ?? [], g.log).map((e): NewsLine => ({ kind: e.type === 'draw' ? 'info' : e.seat === me ? 'own-card' : 'card', text: eventText(e, name) }));
  if (g.winner !== null) out.push({ kind: 'info', text: `${g.winner === me ? 'Du gewinnst' : `${name(g.winner)} gewinnt`} das Spiel${g.hand ? ' mit der ganzen Hand in einem Zug' : ''}.` });
  else if (g.turn === me && !g.drawn) out.push({ kind: 'info', text: 'Du bist dran. Zieh eine Karte.' });
  return out;
}

export const useRommeNews = (g: RommeState, key: number, me: number, name: (p: number) => string, prefs: Prefs) => useTableNews(g, key, g.moves, (before) => rommeNews(before, g, me, name), prefs);
