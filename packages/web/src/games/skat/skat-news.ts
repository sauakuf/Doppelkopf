import { useEffect, useRef, useState } from 'react';
import { type GameState, calledAce, cardId, legalPlays, parseCardId } from '@doppelkopf/skat-engine';
import { type Prefs } from '../../prefs';
import { speak, stopSpeaking } from '../../speech';
import { type SkatDeck, skatCardLabel } from './cards';
import { KONTRA_LABEL, declarationLabel, resultText } from './labels';

/**
 * Vorlesen bei Skat, wie bei Doppelkopf (siehe a11y.ts): Was am Tisch passiert, als kurze Sätze.
 * Sie gehen in eine unsichtbare Live-Region und, wenn „Vorlesen“ an ist, an die Sprachausgabe.
 */

export type SkatNewsKind = 'card' | 'own-card' | 'trick' | 'bid' | 'turn' | 'info';
export interface SkatNews {
  kind: SkatNewsKind;
  text: string;
}

export interface SkatNewsSnapshot {
  /** Welches Spiel (Nummer in der Liste), damit ein neues Spiel nicht alles nachmeldet. */
  key: number;
  actions: number;
  myTurn: string | null;
  finished: boolean;
}

/** Kurzer Satz, was der Mensch gerade tun soll (sonst null). */
function turnText(g: GameState, h: number): string | null {
  if (h < 0 || g.turn !== h) return null;
  switch (g.phase) {
    case 'bidding':
      return g.bidding.awaitingAnswer ? `Du bist dran: ${g.bidding.value} halten oder passen?` : 'Du bist dran mit Reizen.';
    case 'skat':
      return 'Du spielst: Skat aufnehmen oder Hand spielen?';
    case 'discard':
      return 'Du bist dran: Karten drücken.';
    case 'declare':
      return 'Du bist dran: Spiel ansagen.';
    case 'schieben':
      return 'Du bist dran: Skat aufnehmen oder schieben?';
    case 'playing': {
      const n = legalPlays(g).length;
      const all = n === g.hands[h]!.length;
      return all ? 'Du bist am Zug.' : `Du bist am Zug. ${n === 1 ? 'Eine Karte ist' : `${n} Karten sind`} spielbar.`;
    }
    default:
      return null;
  }
}

function skatSnapshot(g: GameState, key: number, h: number): SkatNewsSnapshot {
  return { key, actions: g.actions.length, myTurn: turnText(g, h), finished: g.phase === 'finished' };
}

/** Sätze für alles, was seit `prev` passiert ist. Reine Funktion, damit sie sich testen lässt. */
export function skatNews(prev: SkatNewsSnapshot | null, g: GameState, key: number, h: number, name: (s: number) => string, deck: SkatDeck): { news: SkatNews[]; snap: SkatNewsSnapshot } {
  const snap = skatSnapshot(g, key, h);
  const out: SkatNews[] = [];
  if (!prev) return { news: out, snap };
  const fresh = prev.key !== key || snap.actions < prev.actions;
  if (fresh) {
    out.push({ kind: 'info', text: 'Neues Spiel.' });
  } else {
    const trickSize = g.tricks[0]?.plays.length ?? (g.currentTrick?.plays.length || 3);
    let playsBefore = g.actions.slice(0, prev.actions).filter((a) => a.type === 'play').length;
    for (const a of g.actions.slice(prev.actions)) {
      const who = name(a.seat);
      const du = a.seat === h;
      switch (a.type) {
        case 'bid':
          out.push({ kind: 'bid', text: `${who} ${du ? 'sagst' : 'sagt'} ${a.value}.` });
          break;
        case 'hold':
          out.push({ kind: 'bid', text: `${who} ${du ? 'hältst' : 'hält'}.` });
          break;
        case 'pass':
          out.push({ kind: 'bid', text: `${who} passt.` });
          break;
        case 'pickup':
          out.push({ kind: 'info', text: `${who} ${du ? 'nimmst' : 'nimmt'} den Skat auf.` });
          break;
        case 'schieben':
          out.push({ kind: 'info', text: `${who} ${du ? 'schiebst' : 'schiebt'}.` });
          break;
        case 'declare':
          out.push({ kind: 'bid', text: `${who} ${du ? 'spielst' : 'spielt'} ${declarationLabel(a.declaration, deck)}.` });
          break;
        case 'kontra':
          out.push({ kind: 'bid', text: `${who} ${du ? 'sagst' : 'sagt'} ${KONTRA_LABEL[a.level]}.` });
          break;
        case 'play': {
          out.push({ kind: du ? 'own-card' : 'card', text: `${who} ${du ? 'legst' : 'legt'} ${skatCardLabel(parseCardId(a.card), deck)}.` });
          const ace = calledAce(g);
          if (ace && a.card === cardId(ace)) out.push({ kind: 'info', text: `${who} ${du ? 'bist' : 'ist'} der Partner.` });
          playsBefore++;
          if (playsBefore % trickSize === 0) {
            const trick = g.tricks[playsBefore / trickSize - 1];
            if (trick) out.push({ kind: 'trick', text: `${trick.winner === h ? 'Du bekommst' : `${name(trick.winner)} bekommt`} den Stich, ${trick.eyes} Augen.` });
          }
          break;
        }
        default:
          break;
      }
    }
  }
  if (snap.finished && !prev.finished && g.result) out.push({ kind: 'info', text: resultText(g.result, name, deck) });
  if (snap.myTurn && (snap.myTurn !== prev.myTurn || snap.actions !== prev.actions || fresh)) out.push({ kind: 'turn', text: snap.myTurn });
  return { news: out, snap };
}

/** Ob eine Meldung laut vorgelesen wird (die Live-Region bekommt immer alles). */
export function skatSpoken(n: SkatNews, prefs: Pick<Prefs, 'speechCards'>): boolean {
  if (n.kind === 'own-card') return false;
  if (n.kind === 'card') return prefs.speechCards;
  return true;
}

let seq = 0;

/** Meldet das Geschehen am Skat-Tisch: Zeilen für die Live-Region, und vorlesen, wenn eingeschaltet. */
export function useSkatNews(g: GameState, key: number, h: number, name: (s: number) => string, deck: SkatDeck, prefs: Prefs): { id: number; text: string }[] {
  const snap = useRef<SkatNewsSnapshot | null>(null);
  const [lines, setLines] = useState<{ id: number; text: string }[]>([]);
  useEffect(() => {
    const { news, snap: next } = skatNews(snap.current, g, key, h, name, deck);
    snap.current = next;
    if (news.length === 0) return;
    setLines((old) => [...old, ...news.map((n) => ({ id: ++seq, text: n.text }))].slice(-6));
    if (prefs.speech) {
      const say = news.filter((n) => skatSpoken(n, prefs)).map((n) => n.text);
      if (say.length) speak(say.join(' '), prefs.speechRate, false, prefs.speechVoice);
    }
    // name hängt am Tisch: neu berechnet, wenn sich der Tisch ändert, also reicht g.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g, key, h, deck, prefs]);
  useEffect(() => () => stopSpeaking(), []);
  return lines;
}
