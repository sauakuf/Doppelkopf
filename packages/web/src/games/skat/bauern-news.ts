/** Vorlesen bei Bauernskat: was am Tisch passiert, als kurze Sätze. */
import { type BauernState, legalBauernPlays, parseCardId } from '@doppelkopf/skat-engine';
import type { NewsLine } from '../table-feel';
import { type SkatDeck, skatCardLabel } from './cards';
import { bauernResultText, kindName } from './labels';

/** Sätze für alles nach den ersten `from` Aktionen, und ob man selbst dran ist. */
export function bauernNews(g: BauernState, from: number, me: number, name: (s: number) => string, deck: SkatDeck): NewsLine[] {
  const out: NewsLine[] = [];
  let plays = g.actions.slice(0, from).filter((a) => a.type === 'play').length;
  for (const a of g.actions.slice(from)) {
    const du = a.seat === me;
    const say = (duText: string, er: string) => `${name(a.seat)} ${du ? duText : er}`;
    if (a.type === 'pass') out.push({ kind: 'info', text: `${say('passt', 'passt')}.` });
    else if (a.type === 'declare') out.push({ kind: 'info', text: `${say('spielst', 'spielt')} ${kindName(a.kind, deck)}.` });
    else if (a.type === 'kontra') out.push({ kind: 'info', text: `${say('sagst', 'sagt')} ${a.level === 're' ? 'Re' : 'Kontra'}.` });
    else {
      out.push({ kind: du ? 'own-card' : 'card', text: `${say('legst', 'legt')} ${skatCardLabel(parseCardId(a.card), deck)}.` });
      const trick = ++plays % 2 === 0 ? g.tricks[plays / 2 - 1] : undefined;
      if (trick) out.push({ kind: 'info', text: `${trick.winner === me ? 'Du bekommst' : `${name(trick.winner)} bekommt`} den Stich, ${trick.eyes} Augen.` });
    }
  }
  if (g.phase === 'finished') out.push({ kind: 'info', text: bauernResultText(g.result!, name, deck) });
  else if (g.turn === me) {
    const n = g.phase === 'declare' ? 0 : legalBauernPlays(g).length;
    out.push({ kind: 'info', text: g.phase === 'declare' ? 'Du bist dran: Spiel ansagen.' : `Du bist am Zug. ${n === 1 ? 'Eine Karte ist' : `${n} Karten sind`} spielbar.` });
  }
  return out;
}
