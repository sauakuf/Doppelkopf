/** Vorlesen bei „Stiche ansagen“, wie bei Skat: was am Tisch passiert, als kurze Sätze für Live-Region und Sprachausgabe. */
import { useEffect, useRef, useState } from 'react';
import { type GameState, cardLabel, legalPlays, suitLabel, trumpOf } from '@doppelkopf/stiche-engine';
import type { Prefs } from '../../prefs';
import { speak, stopSpeaking } from '../../speech';

export interface StNews {
  kind: 'card' | 'own-card' | 'info' | 'turn';
  text: string;
}
/** Stand der letzten Meldung: Nummer des Spiels und Zahl der Züge. */
export interface StSeen {
  key: number;
  actions: number;
}

export const tricksText = (n: number): string => (n === 0 ? 'keinen Stich' : n === 1 ? 'einen Stich' : `${n} Stiche`);
export const trumpText = (g: GameState): string => (trumpOf(g) ? `Trumpf ist ${suitLabel(trumpOf(g)!)}.` : 'Ohne Trumpf.');

/** Sätze für alles, was seit `prev` passiert ist. */
export function stNews(prev: StSeen | null, g: GameState, key: number, me: number, name: (s: number) => string): StNews[] {
  if (!prev) return [];
  const out: StNews[] = [];
  const fresh = prev.key !== key || g.actions.length < prev.actions;
  if (fresh) out.push({ kind: 'info', text: `Neues Spiel mit ${g.cards === 1 ? 'einer Karte' : `${g.cards} Karten`}. ${trumpText(g)}` });
  const from = fresh ? 0 : prev.actions;
  const plays = [...g.tricks.flatMap((t) => t.plays), ...g.current];
  const n = g.hands.length;
  for (let i = from; i < g.actions.length; i++) {
    const a = g.actions[i]!;
    const du = a.seat === me;
    if (a.type === 'bid') {
      out.push({ kind: 'info', text: `${name(a.seat)} ${du ? 'sagst' : 'sagt'} ${tricksText(a.tricks)} an.` });
      continue;
    }
    const no = i - n; // Vor den Karten steht von jedem genau eine Ansage.
    out.push({ kind: du ? 'own-card' : 'card', text: `${name(a.seat)} ${du ? 'legst' : 'legt'} ${cardLabel(plays[no]!.card)}.` });
    if ((no + 1) % n === 0) {
      const { winner } = g.tricks[(no + 1) / n - 1]!;
      out.push({ kind: 'info', text: `${winner === me ? 'Du bekommst' : `${name(winner)} bekommt`} den Stich.` });
    }
  }
  if (g.scores && (fresh || g.actions.length > prev.actions)) out.push({ kind: 'info', text: me < 0 ? 'Spiel beendet.' : `Spiel beendet. Du hast ${tricksText(g.won[me]!)} von ${g.bids[me]} und bekommst ${g.scores[me]!} Punkte.` });
  if (g.turn === me && (fresh || g.actions.length > prev.actions)) out.push({ kind: 'turn', text: g.phase === 'bidding' ? 'Wie viele Stiche machst du?' : `Du bist am Zug. ${legalPlays(g).length === 1 ? 'Eine Karte ist' : `${legalPlays(g).length} Karten sind`} spielbar.` });
  return out;
}

let seq = 0;

export function useStNews(g: GameState, key: number, me: number, name: (s: number) => string, prefs: Prefs): { id: number; text: string }[] {
  const seen = useRef<StSeen | null>(null);
  const [lines, setLines] = useState<{ id: number; text: string }[]>([]);
  useEffect(() => {
    const news = stNews(seen.current, g, key, me, name);
    seen.current = { key, actions: g.actions.length };
    if (!news.length) return;
    setLines((old) => [...old, ...news.map((x) => ({ id: ++seq, text: x.text }))].slice(-6));
    const say = news.filter((x) => (x.kind === 'card' ? prefs.speechCards : x.kind !== 'own-card')).map((x) => x.text);
    if (prefs.speech && say.length) speak(say.join(' '), prefs.speechRate, false, prefs.speechVoice);
  }, [g, key, me, prefs]);
  useEffect(() => () => stopSpeaking(), []);
  return lines;
}
