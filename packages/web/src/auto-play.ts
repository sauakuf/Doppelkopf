/** „Einzige spielbare Karte von selbst legen“: nach einer zufälligen Zeit, damit niemand an der Dauer merkt, dass es keine Auswahl gab. */
import { useEffect, useRef } from 'react';
import type { Prefs } from './prefs';
import { useSpeaking } from './speech';

/** Nach einer Unterbrechung (Dialog, Kartensperre, Vorlesen) bleibt mindestens so viel Zeit, bevor die Karte fällt (ms). */
const RESUME_MS = 1000;

/** Zufällige Wartezeit aus der Spanne (Sekunden), in Millisekunden und nicht auf ganze Sekunden gerundet. */
export const autoPlayDelay = ([from, to]: readonly [number, number], random: () => number = Math.random): number => Math.round((from + random() * (to - from)) * 1000);

/**
 * Legt die Karte, wenn man am Zug ist und nur eine passt. Die letzte Handkarte legt der Tisch selbst (`LAST_CARD_MS`).
 * Läuft nur auf dem Gerät des Spielers: Bei den anderen kommt ein ganz normaler Zug an.
 * `turn` benennt den Zug (Spiel und Zahl der gelegten Karten), `legal` die Karten, die man legen darf (leer, wenn man nicht dran ist).
 */
export function useAutoPlay({ prefs, turn, legal, handSize, paused, play }: { prefs: Prefs; turn: string; legal: readonly string[]; handSize: number; paused: boolean; play: (card: string) => void }): void {
  const reading = useSpeaking() && prefs.speech && prefs.speechWait;
  const card = prefs.autoPlay && legal.length === 1 && handSize > 1 ? legal[0]! : null;
  const [from, to] = prefs.autoPlaySec;
  const key = card && `${turn}|${card}|${from}-${to}`;
  const due = useRef<{ key: string; at: number } | null>(null);
  const latest = useRef(play);
  useEffect(() => {
    latest.current = play;
  });
  useEffect(() => {
    if (!key || !card) {
      due.current = null;
      return;
    }
    // Eine Unterbrechung würfelt nicht neu: Die Zeit läuft im Hintergrund weiter.
    const resumed = due.current?.key === key;
    if (!resumed) due.current = { key, at: Date.now() + autoPlayDelay([from, to]) };
    if (paused || reading) return;
    const id = window.setTimeout(() => latest.current(card), Math.max(resumed ? RESUME_MS : 0, due.current!.at - Date.now()));
    return () => window.clearTimeout(id);
  }, [key, card, from, to, paused, reading]);
}
