import { useEffect, useRef, useState } from 'react';
import { type GameState, cardLabel, legalPlays, parseCardId } from '@doppelkopf/engine';
import { type Table, actorOf, gameKeyOf, isWatching } from './useTable';
import { isSpectator } from './table-logic';
import { announcementLabel } from './labels';
import { gameNews, schweineNews } from './hooks';
import { dealInfo, nameOf } from './table-info';
import { type Prefs } from './prefs';
import { speak, stopSpeaking } from './speech';

/**
 * Barrierefreiheit am Tisch: Was am Tisch passiert, als kurze Sätze.
 * Die Sätze gehen in eine unsichtbare Live-Region (Bildschirmleser lesen sie selbst vor)
 * und, wenn eingeschaltet, an die eingebaute Sprachausgabe.
 */

export type NewsKind = 'card' | 'own-card' | 'trick' | 'announce' | 'contract' | 'turn' | 'info';
export interface News {
  kind: NewsKind;
  text: string;
}

/** Was sich der Melder vom letzten Stand merkt. */
export interface NewsSnapshot {
  key: number;
  actions: number;
  contract: string | null;
  pigs: string | null;
  myTurn: string | null;
  finished: boolean;
}

/** „Du bekommst den Stich“ / „Wildes Wiesel bekommt den Stich“ (ohne Beugung der Tiernamen). */
const winnerText = (who: string) => (who === 'Du' ? 'Du bekommst den Stich' : `${who} bekommt den Stich`);

/** Kurzer Satz, wer am Zug ist, wenn es der Mensch ist (sonst null). */
function turnText(t: Table): string | null {
  const g = t.game;
  if (actorOf(g) !== t.human) return null;
  switch (g.phase) {
    case 'playing': {
      const n = legalPlays(g).length;
      const all = n === g.hands[t.human]!.length;
      return all ? 'Du bist am Zug.' : `Du bist am Zug. ${n === 1 ? 'Eine Karte ist' : `${n} Karten sind`} spielbar.`;
    }
    case 'reservations':
      return 'Du bist dran: gesund oder Vorbehalt?';
    case 'hochzeit-stich':
      return 'Du bist dran: Welcher Stich entscheidet über deinen Partner?';
    case 'armut-angebot':
      return 'Du bist dran: Armut mitnehmen oder ablehnen?';
    case 'armut-rueckgabe':
      return 'Du bist dran: Karten an die Armut zurückgeben.';
    default:
      return null;
  }
}

function snapshotOf(t: Table): NewsSnapshot {
  const name = (s: number) => nameOf(t, s);
  return {
    key: gameKeyOf(t),
    actions: t.game.actions.length,
    contract: gameNews(t.game, name),
    pigs: schweineNews(t.game, name),
    myTurn: turnText(t),
    finished: t.game.phase === 'finished',
  };
}

/** Sätze für alles, was seit `prev` passiert ist. Reine Funktion, damit sie sich testen lässt. */
export function tableNews(prev: NewsSnapshot | null, t: Table): { news: News[]; snap: NewsSnapshot } {
  const snap = snapshotOf(t);
  const out: News[] = [];
  if (!prev) return { news: out, snap };
  const g: GameState = t.game;
  const name = (s: number) => nameOf(t, s);
  const freshGame = prev.key !== snap.key || snap.actions < prev.actions;
  // Nach dem Rundenende weitergespielt: Die Nummer des Spiels bleibt gleich, es ist trotzdem neu gegeben.
  const redealt = prev.finished && !snap.finished;
  if (freshGame) {
    // Neues Spiel (oder Karte zurückgenommen): nicht alles nachmelden, nur den Anfang.
    if (snap.actions < prev.actions && prev.key === snap.key && !redealt) out.push({ kind: 'info', text: 'Karte zurückgenommen.' });
    else if (g.actions.length <= 4) out.push({ kind: 'info', text: `Neues Spiel. ${dealInfo(t).now}` });
  } else {
    let playsBefore = g.actions.slice(0, prev.actions).filter((a) => a.type === 'play').length;
    for (const a of g.actions.slice(prev.actions)) {
      const who = name(a.seat);
      const du = who === 'Du';
      switch (a.type) {
        case 'declare':
          out.push({ kind: 'announce', text: `${who}: ${a.reservation.type === 'gesund' ? 'gesund' : 'Vorbehalt'}.` });
          break;
        case 'hochzeit-finding':
          // Welcher Stich zählt, sagt gleich die Meldung zum Spiel.
          break;
        case 'armut-give':
          out.push({ kind: 'info', text: `${who} ${du ? 'gibst' : 'gibt'} die Armut ab.` });
          break;
        case 'armut-answer':
          out.push({ kind: 'announce', text: a.accept ? `${who} ${du ? 'nimmst' : 'nimmt'} die Armut mit.` : `${who} ${du ? 'lehnst' : 'lehnt'} die Armut ab.` });
          break;
        case 'armut-return':
          out.push({ kind: 'info', text: `${who} ${du ? 'gibst' : 'gibt'} Karten zurück.` });
          break;
        case 'announce': {
          const party = g.announcements.find((x) => x.seat === a.seat && x.level === a.level)?.party ?? g.parties[a.seat] ?? 're';
          out.push({ kind: 'announce', text: `${who} ${du ? 'sagst' : 'sagt'} ${announcementLabel(a.level, party)}.` });
          break;
        }
        case 'play': {
          out.push({ kind: du ? 'own-card' : 'card', text: `${who} ${du ? 'legst' : 'legt'} ${cardLabel(parseCardId(a.card))}.` });
          playsBefore++;
          if (playsBefore % 4 === 0) {
            const trick = g.tricks[playsBefore / 4 - 1];
            if (trick) out.push({ kind: 'trick', text: `${winnerText(name(trick.winner))}, ${trick.eyes} Punkte.` });
          }
          break;
        }
      }
    }
  }
  if (snap.contract && snap.contract !== (freshGame ? null : prev.contract)) out.push({ kind: 'contract', text: snap.contract });
  if (snap.pigs && snap.pigs !== (freshGame ? null : prev.pigs)) out.push({ kind: 'contract', text: snap.pigs });
  if (snap.finished && !prev.finished) out.push({ kind: 'info', text: 'Spiel beendet.' });
  if (snap.myTurn && (snap.myTurn !== prev.myTurn || snap.actions !== prev.actions || freshGame)) out.push({ kind: 'turn', text: snap.myTurn });
  return { news: out, snap };
}

/** Ob eine Meldung laut vorgelesen wird (die Live-Region bekommt immer alles). */
export function spoken(n: News, prefs: Pick<Prefs, 'speechCards'>): boolean {
  if (n.kind === 'own-card') return false;
  if (n.kind === 'card') return prefs.speechCards;
  return true;
}

let seq = 0;

/**
 * Meldet das Tischgeschehen: liefert die letzten Sätze für die Live-Region und spricht sie, wenn eingeschaltet.
 * `repeat` liest die letzte Meldung noch einmal.
 */
export function useTableNews(table: Table, prefs: Prefs): { lines: { id: number; text: string }[]; repeat: () => void; summary: () => void } {
  const snap = useRef<NewsSnapshot | null>(null);
  const [lines, setLines] = useState<{ id: number; text: string }[]>([]);
  useEffect(() => {
    const { news, snap: next } = tableNews(snap.current, table);
    snap.current = next;
    if (news.length === 0) return;
    setLines((old) => [...old, ...news.map((n) => ({ id: ++seq, text: n.text }))].slice(-6));
    if (prefs.speech) {
      const say = news.filter((n) => spoken(n, prefs)).map((n) => n.text);
      if (say.length) speak(say.join(' '), prefs.speechRate, false, prefs.speechVoice);
    }
  }, [table, prefs]);
  // Beim Verlassen des Tisches nicht weiterreden.
  useEffect(() => () => stopSpeaking(), []);
  const say = (text: string) => {
    setLines((old) => [...old, { id: ++seq, text }].slice(-6));
    if (prefs.speech) speak(text, prefs.speechRate, true, prefs.speechVoice);
  };
  const repeat = () => {
    const last = lines[lines.length - 1];
    if (last) say(last.text);
  };
  const summary = () => say(trickSummary(table));
  return { lines, repeat, summary };
}

/** Wer was im laufenden Stich gelegt hat und wer dran ist (Taste T). */
export function trickSummary(t: Table): string {
  const g = t.game;
  const name = (s: number) => nameOf(t, s);
  const plays = g.currentTrick?.plays ?? [];
  const parts: string[] = [];
  if (g.phase === 'playing' || g.phase === 'finished') {
    if (plays.length === 0) {
      const last = g.tricks[g.tricks.length - 1];
      parts.push(last ? `Letzter Stich: ${winnerText(name(last.winner))}. Gelegt: ${last.plays.map((p) => `${name(p.seat)} ${cardLabel(p.card)}`).join(', ')}.` : 'Noch keine Karte gelegt.');
    } else parts.push(`Im Stich: ${plays.map((p) => `${name(p.seat)} ${cardLabel(p.card)}`).join(', ')}.`);
  }
  const a = actorOf(g);
  if (a !== null) parts.push(a === t.human ? turnText(t) ?? 'Du bist dran.' : `${name(a)} ist dran.`);
  const mine = g.tricks.filter((x) => x.winner === t.human).length;
  if (isWatching(t)) parts.push(isSpectator(t) ? 'Du schaust zu.' : 'Du setzt diesmal aus.');
  else if (g.phase === 'playing') parts.push(`Du hast ${mine} ${mine === 1 ? 'Stich' : 'Stiche'} und ${g.hands[t.human]!.length} Karten auf der Hand.`);
  return parts.join(' ');
}
