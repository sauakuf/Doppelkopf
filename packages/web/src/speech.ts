import { useSyncExternalStore } from 'react';

/**
 * Eingebaute Sprachausgabe (Web Speech API). Liest kurze Spielmeldungen vor, z. B. „Wildes Wiesel legt Kreuz Dame“.
 * Unabhängig davon gehen dieselben Meldungen in eine unsichtbare Live-Region für Bildschirmleser (siehe a11y.ts).
 */

export const speechSupported = (): boolean => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';

/** Sätze, die gerade gesprochen werden oder noch warten. Abgebrochene fallen sofort heraus, auch wenn ihr Ende erst später gemeldet wird. */
const speaking = new Set<SpeechSynthesisUtterance>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
/** Alles Laufende und Wartende verwerfen. */
function cancelAll() {
  window.speechSynthesis.cancel();
  speaking.clear();
  emit();
}

export type Gender = 'w' | 'm';
/** Welche Stimme gewünscht ist; alles ist ein Wunsch, kein Muss. */
export interface VoiceWish {
  /** In den Einstellungen fest gewählte Stimme (voiceURI); '' = automatisch. */
  uri?: string;
  gender?: Gender;
  /** Bevorzugtes Land, z. B. 'AT' für Bairisch. */
  region?: string;
  /** Nur Stimmen auf dem Gerät bevorzugen: schneller, und Namen vom Tisch gehen an keinen Dienst. */
  local?: boolean;
}

type VoiceInfo = Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'localService' | 'voiceURI'>;

const FEMALE = /\b(anna|petra|helena|katja|hedda|amala|seraphina|elke|gisela|klarissa|louisa|maja|tanja|ingrid|leni|vicki|marlene|google deutsch|female|weiblich)\b/i;
const MALE = /\b(markus|viktor|yannick|martin|stefan|conrad|killian|florian|bernd|christoph|kasper|klaus|ralf|jonas|jan|michael|hans|male|männlich)\b/i;
/** Alte Roboterstimmen: Apples Eloquence-Reihe und eSpeak. */
const ROBOTIC = /^(eddy|flo|grandma|grandpa|großmutter|großvater|oma|opa|reed|rocko|sandy|shelley)\b|espeak|eloquence/i;
const NATURAL = /natural|neural|premium|siri/i;
const ENHANCED = /enhanced|erweitert|verbessert/i;

export const voiceGender = (v: Pick<VoiceInfo, 'name'>): Gender | null => (FEMALE.test(v.name) ? 'w' : MALE.test(v.name) ? 'm' : null);

/** Deutsche Stimmen, die beste zuerst. Manche Geräte melden dieselbe Stimme doppelt. */
export function rankVoices<V extends VoiceInfo>(voices: readonly V[], wish: VoiceWish = {}): V[] {
  const lang = (v: V) => (v.lang ?? '').replace('_', '-').toLowerCase();
  const score = (v: V) => {
    const id = `${v.name} ${v.voiceURI}`;
    let n = NATURAL.test(id) ? 40 : ENHANCED.test(id) ? 30 : /^google /i.test(v.name) ? 20 : 10;
    if (ROBOTIC.test(v.name) || /espeak|eloquence/i.test(id)) n -= 60;
    if (wish.local && !v.localService) n -= 100;
    // Lieber eine passende gewöhnliche Stimme als eine sehr gute, die gar nicht zur Figur passt.
    const g = voiceGender(v);
    if (wish.gender && g) n += g === wish.gender ? 35 : -10;
    const region = lang(v).split('-')[1]?.toUpperCase();
    if (region === (wish.region ?? 'DE')) n += 8;
    else if (region === 'DE') n += 4;
    return n;
  };
  const seen = new Set<string>();
  return voices
    .filter((v) => /^de(-|$)/.test(lang(v)) && !seen.has(v.voiceURI) && !!seen.add(v.voiceURI))
    .map((v) => ({ v, n: score(v) }))
    .sort((a, b) => b.n - a.n)
    .map((x) => x.v);
}

/** Die gewählte Stimme, sonst die beste passende; null, wenn das Gerät keine deutsche hat. */
export function pickVoice<V extends VoiceInfo>(voices: readonly V[], wish: VoiceWish = {}): V | null {
  return (wish.uri && voices.find((v) => v.voiceURI === wish.uri)) || rankVoices(voices, wish)[0] || null;
}

// Chrome lädt die Stimmenliste erst beim ersten Zugriff: früh anstoßen, damit schon der erste Satz passt.
let voiceList: SpeechSynthesisVoice[] = [];
const loadVoices = () => {
  const next = window.speechSynthesis.getVoices();
  // Gleiche Liste behalten, sonst rendert useVoices endlos.
  if (next.length !== voiceList.length || next.some((v, i) => v.voiceURI !== voiceList[i]!.voiceURI)) voiceList = next;
  return voiceList;
};
if (speechSupported()) loadVoices();

/** Alle Stimmen des Geräts; aktualisiert sich, wenn die Liste nachgeladen wird. */
export function useVoices(): SpeechSynthesisVoice[] {
  return useSyncExternalStore(
    (l) => {
      if (!speechSupported()) return () => {};
      window.speechSynthesis.addEventListener?.('voiceschanged', l);
      return () => window.speechSynthesis.removeEventListener?.('voiceschanged', l);
    },
    () => (speechSupported() ? loadVoices() : voiceList),
    () => voiceList,
  );
}

/**
 * Teilt langen Text in Sätze. Chromes Online-Stimmen brechen nach rund 14 Sekunden ab, und die Pausen
 * zwischen den Sätzen klingen natürlicher. „13.“ und Abkürzungen mit Punkt trennen nicht vor Kleinbuchstaben.
 */
export function sentences(text: string): string[] {
  return text
    .split(/\n+|(?<=[.!?]["”“)]?)\s+(?=["„(]?[\p{Lu}\d])/u)
    .map((s) => s.replace(/[„“”"]/g, '').trim())
    .filter((s) => /[\p{L}\d]/u.test(s));
}

/** Spricht den Text. Mit `interrupt` wird alles noch Wartende verworfen (z. B. beim Verlassen des Tisches). */
export function speak(text: string, rate = 1, interrupt = false, uri = ''): void {
  if (!speechSupported() || !text) return;
  if (interrupt) cancelAll();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'de-DE';
  const v = pickVoice(loadVoices(), { uri, local: true });
  if (v) u.voice = v;
  u.rate = rate;
  speaking.add(u);
  emit();
  const finish = () => {
    if (speaking.delete(u)) emit();
  };
  u.onend = finish;
  u.onerror = finish;
  // Manche Browser melden das Ende nie (z. B. wenn der Tab im Hintergrund war): spätestens nach einer Schätzung freigeben.
  window.setTimeout(finish, 1500 + (text.length * 110) / rate);
  window.speechSynthesis.speak(u);
}

/** Liest einen längeren Text Satz für Satz mit einer Wunschstimme vor (Tutorial). Ersetzt, was gerade läuft. */
export function speakLong(text: string, { pitch = 1, rate = 1, ...wish }: VoiceWish & { pitch?: number; rate?: number } = {}): void {
  if (!speechSupported()) return;
  cancelAll();
  const v = pickVoice(loadVoices(), { ...wish, local: wish.local || !navigator.onLine });
  // Verstellte Tonhöhe klingt schnell blechern. Passt die Stimme schon zur Figur, reicht ein Hauch davon.
  const fits = !!v && !!wish.gender && voiceGender(v) === wish.gender;
  for (const s of sentences(text)) {
    const u = new SpeechSynthesisUtterance(s);
    u.lang = v?.lang ?? 'de-DE';
    if (v) u.voice = v;
    u.pitch = 1 + (pitch - 1) * (fits || wish.uri ? 0.3 : 0.7);
    u.rate = rate;
    window.speechSynthesis.speak(u);
  }
}

export function stopSpeaking(): void {
  if (speechSupported()) cancelAll();
}

/** Wird noch etwas vorgelesen oder steht in der Warteschlange? */
export const isSpeaking = (): boolean => speaking.size > 0;

export function useSpeaking(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    isSpeaking,
    () => false,
  );
}
