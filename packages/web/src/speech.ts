import { useSyncExternalStore } from 'react';

/**
 * Eingebaute Sprachausgabe (Web Speech API). Liest kurze Spielmeldungen vor, z. B. „Wildes Wiesel legt Kreuz Dame“.
 * Unabhängig davon gehen dieselben Meldungen in eine unsichtbare Live-Region für Bildschirmleser (siehe a11y.ts).
 */

export const speechSupported = (): boolean => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';

let speaking = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Wählt eine deutsche Stimme, wenn das Gerät eine hat; sonst die Standardstimme mit lang=de-DE. */
function germanVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  return voices.find((v) => v.lang === 'de-DE' && v.localService) ?? voices.find((v) => v.lang?.toLowerCase().startsWith('de')) ?? null;
}

/** Spricht den Text. Mit `interrupt` wird alles noch Wartende verworfen (z. B. beim Verlassen des Tisches). */
export function speak(text: string, rate = 1, interrupt = false): void {
  if (!speechSupported() || !text) return;
  const synth = window.speechSynthesis;
  if (interrupt) {
    synth.cancel();
    speaking = 0;
  }
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'de-DE';
  const v = germanVoice();
  if (v) u.voice = v;
  u.rate = rate;
  speaking++;
  emit();
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    speaking = Math.max(0, speaking - 1);
    emit();
  };
  u.onend = finish;
  u.onerror = finish;
  // Manche Browser melden das Ende nie (z. B. wenn der Tab im Hintergrund war): spätestens nach einer Schätzung freigeben.
  window.setTimeout(finish, 1500 + (text.length * 110) / rate);
  synth.speak(u);
}

export function stopSpeaking(): void {
  if (!speechSupported()) return;
  window.speechSynthesis.cancel();
  speaking = 0;
  emit();
}

/** true, solange noch etwas vorgelesen wird oder in der Warteschlange steht. */
export function useSpeaking(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => speaking > 0,
    () => false,
  );
}
