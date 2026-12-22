/** Was am Schafkopf-Tisch passiert, als kurze Sätze: für die unsichtbare Live-Region und zum Vorlesen. */
import { useEffect, useRef, useState } from 'react';
import { parseCardId } from '@doppelkopf/skat-engine';
import { type GameState, legalPlays } from '@doppelkopf/schafkopf-engine';
import type { Prefs } from '../../prefs';
import { speak, stopSpeaking } from '../../speech';
import type { SkatDeck } from '../skat/cards';
import { cardLabel, contractLabel, resultText } from './labels';

export interface NewsLine {
  /** Karten werden nur vorgelesen, wenn das eingestellt ist, die eigenen nie. */
  kind: 'card' | 'own-card' | 'info';
  text: string;
}

/** Sätze für alles, was nach den ersten `from` Aktionen passiert ist, und ob man selbst dran ist. */
export function newsSince(g: GameState, from: number, me: number, name: (s: number) => string, deck: SkatDeck): NewsLine[] {
  const out: NewsLine[] = [];
  let plays = g.actions.slice(0, from).filter((a) => a.type === 'play').length;
  for (const a of g.actions.slice(from)) {
    const who = name(a.seat);
    const du = a.seat === me;
    if (a.type === 'pass') out.push({ kind: 'info', text: `${who} ${du ? 'sagst' : 'sagt'} weiter.` });
    else if (a.type === 'declare') out.push({ kind: 'info', text: `${who} ${du ? 'spielst' : 'spielt'} ${contractLabel(a.contract, deck)}.` });
    else if (a.type === 'kontra') out.push({ kind: 'info', text: `${who} ${du ? 'sagst' : 'sagt'} ${a.level === 're' ? 'Re' : 'Kontra'}.` });
    else {
      out.push({ kind: du ? 'own-card' : 'card', text: `${who} ${du ? 'legst' : 'legt'} ${cardLabel(parseCardId(a.card), deck)}.` });
      const trick = ++plays % 4 === 0 ? g.tricks[plays / 4 - 1] : undefined;
      if (trick) out.push({ kind: 'info', text: `${trick.winner === me ? 'Du bekommst' : `${name(trick.winner)} bekommt`} den Stich, ${trick.eyes} Augen.` });
    }
  }
  if (g.phase === 'finished') out.push({ kind: 'info', text: resultText(g.result!, name, deck) });
  else if (g.turn === me) {
    const n = legalPlays(g).length;
    out.push({ kind: 'info', text: g.phase === 'bidding' ? 'Du bist dran: Spiel ansagen oder weiter?' : n === g.hands[me]!.length ? 'Du bist am Zug.' : `Du bist am Zug. ${n === 1 ? 'Eine Karte ist' : `${n} Karten sind`} spielbar.` });
  }
  return out;
}

let seq = 0;

/** Die letzten Meldungen; `key` ist die Nummer des Spiels, damit ein neues Spiel von vorn beginnt. */
export function useNews(g: GameState, key: number, me: number, name: (s: number) => string, deck: SkatDeck, prefs: Prefs): { id: number; text: string }[] {
  const seen = useRef<{ key: number; actions: number } | null>(null);
  const [lines, setLines] = useState<{ id: number; text: string }[]>([]);
  useEffect(() => {
    const prev = seen.current;
    seen.current = { key, actions: g.actions.length };
    // Beim Öffnen nichts nachmelden.
    if (!prev || (prev.key === key && prev.actions === g.actions.length)) return;
    const fresh = prev.key !== key;
    const news = [...(fresh ? [{ kind: 'info', text: 'Neues Spiel.' } as const] : []), ...newsSince(g, fresh ? 0 : prev.actions, me, name, deck)];
    setLines((old) => [...old, ...news.map((n) => ({ id: ++seq, text: n.text }))].slice(-6));
    if (!prefs.speech) return;
    const say = news.filter((n) => n.kind === 'info' || (n.kind === 'card' && prefs.speechCards)).map((n) => n.text);
    if (say.length) speak(say.join(' '), prefs.speechRate, false, prefs.speechVoice);
    // name hängt am Tisch: Ändert sich der, ändert sich auch g.
  }, [g, key, me, deck, prefs]);
  useEffect(() => () => stopSpeaking(), []);
  return lines;
}
