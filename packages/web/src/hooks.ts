import { useEffect, useRef, useState } from 'react';
import { type Party } from '@doppelkopf/engine';
import { type Table, actorOf, announcementTracker, gameKeyOf } from './useTable';
import { type Prefs } from './prefs';
import { intensityOf, playAnnounceSound, playReminderSound } from './notify';
import { announcementLabel } from './labels';
import { nameOf } from './table-info';

/** Erinnert per Ton (und Hervorhebung), wenn der Mensch lange nicht reagiert. */
export function useReminder(table: Table, prefs: Prefs, paused = false): boolean {
  const g = table.game;
  const actor = actorOf(g);
  const mine = !paused && actor === table.human && g.phase !== 'finished';
  const seconds = !mine ? 0 : g.phase === 'playing' ? prefs.remindPlaySec : prefs.remindDeclareSec;
  const sound = prefs.reminderSound;
  const [nudge, setNudge] = useState(false);
  useEffect(() => {
    setNudge(false);
    if (seconds <= 0) return;
    const id = window.setInterval(() => {
      setNudge(true);
      playReminderSound(sound);
      if (prefs.vibrate) buzz(200);
    }, seconds * 1000);
    return () => window.clearInterval(id);
  }, [g, seconds, sound, prefs.vibrate]);
  return nudge;
}

/** Kurz vibrieren, wo das Gerät es kann (Android; iPhones haben keine Vibration für Webseiten). */
export function buzz(pattern: number | number[]): void {
  try {
    // Erst nach einer Berührung erlaubt; vorher würde der Browser nur warnen.
    const active = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive ?? true;
    if (active) navigator.vibrate?.(pattern);
  } catch {
    // ohne Vibration weiter
  }
}

/** Vibration, wenn du an den Zug kommst und wenn du einen Stich bekommst. */
export function useVibration(table: Table, prefs: Prefs, paused = false): void {
  const g = table.game;
  const mine = !paused && actorOf(g) === table.human && g.phase !== 'finished';
  const wasMine = useRef(mine);
  const tricks = useRef(g.tricks.length);
  useEffect(() => {
    if (prefs.vibrate && mine && !wasMine.current) buzz(35);
    wasMine.current = mine;
  }, [mine, prefs.vibrate]);
  useEffect(() => {
    const n = g.tricks.length;
    if (prefs.vibrate && n > tricks.current && g.tricks[n - 1]!.winner === table.human) buzz([25, 70, 25]);
    tricks.current = n;
  }, [g.tricks, table.human, prefs.vibrate]);
}

export interface Banner {
  key: number;
  text: string;
  party: Party;
  intensity: number;
}

/** Meldet neue An- und Absagen: Einblendung (zurückgegeben) und Ton, je nach Einstellung. */
export function useAnnounceBanner(table: Table, prefs: Prefs): Banner | null {
  const anns = table.game.announcements;
  const tracker = useRef(announcementTracker());
  const [banner, setBanner] = useState<Banner | null>(null);
  useEffect(() => {
    if (!tracker.current(gameKeyOf(table), anns.length)) return;
    const a = anns[anns.length - 1]!;
    const intensity = intensityOf(a.level, anns.length);
    const who = nameOf(table, a.seat);
    const label = announcementLabel(a.level, a.party);
    setBanner({ key: Date.now(), text: who === 'Du' ? `Du sagst ${label}!` : `${who}: ${label}!`, party: a.party, intensity });
    if (prefs.notifySound) playAnnounceSound(intensity);
  }, [anns, table, prefs.notifySound]);
  const hideAfter = Math.max(1600, prefs.blockSeconds * 1000);
  useEffect(() => {
    if (!banner) return;
    const id = window.setTimeout(() => setBanner(null), hideAfter);
    return () => window.clearTimeout(id);
  }, [banner, hideAfter]);
  return banner;
}

/** Takt für die Vorschauen in den Einstellungen. */
export function useTick(ms: number): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setN((x) => x + 1), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return n;
}
