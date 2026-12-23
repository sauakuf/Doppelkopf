/** Was alle Tische neben Doppelkopf teilen: Erinnerung, Vibrieren, Meldung und Kartensperre bei Kontra und Re, Vorlesen. */
import { useContext, useEffect, useRef, useState } from 'react';
import { type TableEvents, useNudge, useTableSounds, useTurnBuzz } from '../hooks';
import { playAnnounceSound } from '../notify';
import type { Prefs } from '../prefs';
import { PrefsCtx } from '../prefs-context';
import { speak, stopSpeaking } from '../speech';

/**
 * Erinnert und vibriert nach den Einstellungen; liefert, ob gerade erinnert wird.
 * `step` ändert sich mit jedem Zug, `won` zählt die eigenen Stiche.
 */
export function useTableFeel({ mine, declaring = false, step, won = 0, paused = false, events }: { mine: boolean; /** Reizen oder Ansagen statt Karte legen. */ declaring?: boolean; step: string; won?: number; /** Ein Dialog ist offen. */ paused?: boolean; /** Für die Töne am Tisch. */ events: Omit<TableEvents, 'mine' | 'won'> }): boolean {
  const prefs = useContext(PrefsCtx);
  useTurnBuzz(mine, won, prefs.vibrate);
  useTableSounds({ ...events, mine, won }, prefs.sounds);
  return useNudge(step, !mine || paused ? 0 : declaring ? prefs.remindDeclareSec : prefs.remindPlaySec, prefs);
}

export interface KontraCall {
  /** Fertiger Satz, z. B. „Anna: Kontra!“. */
  text: string;
  party: 're' | 'kontra';
}

/** Neue Ansage (Kontra, Re, Bock, Hirsch): Einblendung, Ton und kurze Sperre der eigenen Karten. `key` ist die Nummer des Spiels. */
export function useKontra(key: number, count: number, latest: KontraCall | null): { banner: (KontraCall & { id: string; intensity: number }) | null; locked: boolean } {
  const { notifySound, announceSound, notifyVisual, blockSeconds } = useContext(PrefsCtx);
  const seen = useRef({ key, count });
  const [shown, setShown] = useState<(KontraCall & { id: string; intensity: number }) | null>(null);
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    const before = seen.current.key === key ? seen.current.count : 0;
    seen.current = { key, count };
    if (count <= before || !latest) {
      if (count === 0) setLocked(false);
      return;
    }
    setShown({ ...latest, id: `${key}:${count}`, intensity: Math.min(5, count) });
    if (notifySound) playAnnounceSound(Math.min(5, count), announceSound);
    setLocked(blockSeconds > 0);
  }, [key, count]);
  useEffect(() => {
    if (!shown) return;
    const unlock = window.setTimeout(() => setLocked(false), blockSeconds * 1000);
    const hide = window.setTimeout(() => {
      // Das Ausblenden räumt den anderen Zeitgeber ab: Hier sicher mit entsperren.
      setLocked(false);
      setShown(null);
    }, Math.max(1600, blockSeconds * 1000));
    return () => {
      window.clearTimeout(unlock);
      window.clearTimeout(hide);
    };
  }, [shown, blockSeconds]);
  return { banner: notifyVisual ? shown : null, locked };
}

/** Pause der Computer: Nach Kontra oder Re warten auch sie, solange die Karten gesperrt sind. */
export const kontraPause = (actions: readonly { type: string }[], blockSeconds: number, ms: number): number => (ms >= 0 && actions[actions.length - 1]?.type === 'kontra' ? Math.max(ms, blockSeconds * 1000) : ms);

export interface NewsLine {
  /** Karten der anderen werden nur vorgelesen, wenn das eingestellt ist, die eigenen nie. */
  kind: 'card' | 'own-card' | 'info';
  text: string;
}

let seq = 0;

/**
 * Meldungen vom Tisch: für die unsichtbare Live-Region und, wenn „Vorlesen“ an ist, für die Sprachausgabe.
 * `since` liefert die Sätze seit dem vorigen Stand (null: ein neues Spiel hat begonnen); `key` ist die Nummer des Spiels.
 */
export function useTableNews<S>(state: S, key: number, step: number, since: (before: S | null) => NewsLine[], prefs: Prefs): { id: number; text: string }[] {
  const seen = useRef<{ key: number; step: number; state: S } | null>(null);
  const [lines, setLines] = useState<{ id: number; text: string }[]>([]);
  useEffect(() => {
    const prev = seen.current;
    seen.current = { key, step, state };
    // Beim Öffnen nichts nachmelden.
    if (!prev || (prev.key === key && prev.step === step)) return;
    const fresh = prev.key !== key;
    const news = [...(fresh ? [{ kind: 'info', text: 'Neues Spiel.' } as const] : []), ...since(fresh ? null : prev.state)];
    if (!news.length) return;
    setLines((old) => [...old, ...news.map((n) => ({ id: ++seq, text: n.text }))].slice(-6));
    const say = news.filter((n) => n.kind === 'info' || (n.kind === 'card' && prefs.speechCards)).map((n) => n.text);
    if (prefs.speech && say.length) speak(say.join(' '), prefs.speechRate, false, prefs.speechVoice);
  }, [state, key, step, prefs]);
  useEffect(() => () => stopSpeaking(), []);
  return lines;
}
