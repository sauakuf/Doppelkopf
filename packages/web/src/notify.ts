import { type AnnouncementLevel, levelIndex } from '@doppelkopf/engine';
import { readText, writeText } from './storage';

/**
 * Stärke einer Ansage-Meldung, 0–5: steigt mit der Stufe (Re/Kontra bis schwarz)
 * und mit der Zahl der Ansagen, die in diesem Spiel schon gefallen sind.
 */
export const intensityOf = (level: AnnouncementLevel, countInGame: number): number =>
  Math.min(5, levelIndex(level) + Math.max(0, countInGame - 1));

let ctx: AudioContext | null = null;

/** Ein Ton: Frequenz (Hz), Beginn und Dauer (s), Klangform, Lautstärke 0–1. „rauschen“: Rauschen um diese Frequenz. */
type Note = [freq: number, start: number, dur: number, wave: OscillatorType | 'rauschen', vol: number];

export interface ReminderSound {
  id: string;
  name: string;
  notes: Note[];
}

const seq = (freqs: number[], step: number, dur: number, wave: OscillatorType, vol: number): Note[] =>
  freqs.map((f, i) => [f, i * step, dur, wave, vol]);

/** Glockenschlag: Grundton plus kurzer, leiser Oberton (ratio), zu jedem Zeitpunkt in `at`. */
function bell(freq: number, at: number[], dur: number, vol: number, ratio = 2): Note[] {
  return at.flatMap((t, i): Note[] => [
    [freq, t, dur, 'sine', vol * (i ? 0.8 : 1)],
    [freq * ratio, t, dur * 0.4, 'sine', vol * 0.3],
  ]);
}

/** Erinnerungssignale zur Auswahl. */
export const REMINDER_SOUNDS: readonly ReminderSound[] = [
  { id: 'gong', name: 'Doppelgong', notes: seq([659, 523], 0.35, 0.9, 'sine', 0.18) },
  { id: 'glocke', name: 'Glocke', notes: [[880, 0, 1.4, 'sine', 0.16], [1760, 0, 0.6, 'sine', 0.05], [880, 0.6, 1.2, 'sine', 0.12]] },
  { id: 'klopfen', name: 'Klopfen', notes: seq([180, 180, 180], 0.16, 0.07, 'square', 0.12) },
  { id: 'pfiff', name: 'Pfiff', notes: [[1400, 0, 0.18, 'sine', 0.14], [1900, 0.22, 0.3, 'sine', 0.14]] },
  { id: 'fanfare', name: 'Fanfare', notes: seq([523, 659, 784, 1047], 0.13, 0.25, 'sawtooth', 0.07) },
  { id: 'kuckuck', name: 'Kuckuck', notes: seq([784, 622, 784, 622], 0.35, 0.28, 'triangle', 0.18) },
  { id: 'tropfen', name: 'Tropfen', notes: seq([1568, 1175, 1319], 0.18, 0.12, 'sine', 0.16) },
  { id: 'xylophon', name: 'Xylophon', notes: seq([1047, 880, 784, 659, 523], 0.09, 0.2, 'triangle', 0.16) },
  { id: 'hupe', name: 'Hupe', notes: [[311, 0, 0.25, 'square', 0.09], [311, 0.35, 0.4, 'square', 0.09]] },
  { id: 'spieluhr', name: 'Spieluhr', notes: seq([1319, 1568, 1760, 1568, 1319, 1175], 0.16, 0.35, 'sine', 0.1) },
  // Vier weitere Glockenklänge mit einem einzigen Schlag: Grundton mit leisem Oberton, sanft ausklingend.
  { id: 'gloeckchen', name: 'Glöckchen', notes: bell(1319, [0], 1, 0.12) },
  { id: 'klangschale', name: 'Klangschale', notes: bell(523, [0], 2.4, 0.15, 2.76) },
  { id: 'ding', name: 'Ding', notes: bell(1047, [0], 1.3, 0.14) },
  { id: 'turmglocke', name: 'Turmglocke', notes: bell(392, [0], 2.2, 0.18, 2.4) },
];

/** Stummschalter am Tisch: gilt für diesen Tab, bis er wieder ausgeschaltet wird (auch nach Neuladen). */
const MUTE_KEY = 'doppelkopf.muted';
let muted = readText(MUTE_KEY, 'sessionStorage') === '1';
export const isMuted = () => muted;
export function setMuted(on: boolean): void {
  muted = on;
  writeText(MUTE_KEY, on ? '1' : null, 'sessionStorage');
}

/** Tonausgabe, beim ersten Gebrauch gestartet. Wirft, wenn es keine gibt. */
export function audio(): AudioContext {
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/**
 * Ton freischalten: Vor allem iPhones erlauben Töne nur, wenn die Tonausgabe beim Antippen gestartet wurde.
 * Beim Eröffnen oder Beitreten aufrufen, damit der Warteraum später von selbst klingeln darf.
 */
export function unlockSound(): void {
  try {
    audio();
  } catch {
    // Kein Ton verfügbar.
  }
}

let noise: AudioBuffer | null = null;
/** Eine Sekunde Rauschen, durch einen Bandpass um `freq` gefiltert. */
function noiseSource(ctx: AudioContext, freq: number): { source: AudioBufferSourceNode; out: AudioNode } {
  if (!noise) {
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const x = noise.getChannelData(0);
    for (let i = 0; i < x.length; i++) x[i] = Math.random() * 2 - 1;
  }
  const source = ctx.createBufferSource();
  source.buffer = noise;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  filter.Q.value = 0.8;
  return { source, out: source.connect(filter) };
}

function toneSource(ctx: AudioContext, freq: number, wave: OscillatorType): { source: OscillatorNode; out: AudioNode } {
  const source = ctx.createOscillator();
  source.type = wave;
  source.frequency.value = freq;
  return { source, out: source };
}

/** `delay`: Sekunden bis zum Beginn. */
function playNotes(notes: readonly Note[], delay = 0): void {
  if (muted) return;
  try {
    const ctx = audio();
    const now = ctx.currentTime + delay;
    for (const [freq, start, dur, wave, vol] of notes) {
      const t0 = now + start;
      const { source, out } = wave === 'rauschen' ? noiseSource(ctx, freq) : toneSource(ctx, freq, wave);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(vol, t0 + Math.min(0.015, dur / 4));
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      out.connect(gain).connect(ctx.destination);
      source.start(t0);
      source.stop(t0 + dur + 0.05);
    }
  } catch {
    // Kein Ton verfügbar.
  }
}

/** Spielt das gewählte Erinnerungssignal (unbekannte Namen: das erste). */
export function playReminderSound(id = 'gong'): void {
  playNotes((REMINDER_SOUNDS.find((s) => s.id === id) ?? REMINDER_SOUNDS[0]!).notes);
}

/** Kurze Geräusche für das, was oft vorkommt. */
export const SHORT_SOUNDS: readonly ReminderSound[] = [
  { id: 'karte', name: 'Karte auf Filz', notes: [[1500, 0, 0.05, 'rauschen', 0.5], [160, 0.01, 0.07, 'sine', 0.22]] },
  { id: 'holz', name: 'Karte auf Holz', notes: [[2600, 0, 0.03, 'rauschen', 0.5], [310, 0.005, 0.08, 'triangle', 0.26]] },
  { id: 'knallen', name: 'Auf den Tisch geknallt', notes: [[1100, 0, 0.14, 'rauschen', 0.9], [95, 0, 0.2, 'sine', 0.5]] },
  { id: 'wischen', name: 'Karten einsammeln', notes: [[1800, 0, 0.12, 'rauschen', 0.3], [2600, 0.09, 0.14, 'rauschen', 0.35], [1500, 0.2, 0.09, 'rauschen', 0.45]] },
  { id: 'mischen', name: 'Mischen', notes: Array.from({ length: 9 }, (_, i): Note => [2200 + (i % 3) * 300, i * 0.035, 0.03, 'rauschen', 0.25 + i * 0.02]) },
  { id: 'klick', name: 'Klick', notes: [[1900, 0, 0.025, 'square', 0.06]] },
  { id: 'plopp', name: 'Plopp', notes: [[420, 0, 0.05, 'sine', 0.2], [640, 0.035, 0.07, 'sine', 0.18]] },
  { id: 'zweiklang', name: 'Zweiklang', notes: seq([784, 1047], 0.09, 0.22, 'triangle', 0.14) },
  { id: 'muenzen', name: 'Münzen', notes: seq([2637, 3136, 2794, 3520], 0.06, 0.16, 'sine', 0.07) },
  { id: 'abwaerts', name: 'Abwärts', notes: seq([523, 392], 0.11, 0.22, 'triangle', 0.13) },
];

export type SoundEvent = 'dran' | 'karte' | 'stich' | 'stichAndere' | 'ende' | 'warteraum';
/** Ton je Ereignis: ein Signal, `aus` oder (nur im Warteraum) `erinnerung` für das Erinnerungssignal. */
export type EventSounds = Record<SoundEvent, string>;

const EVERY = [...SHORT_SOUNDS, ...REMINDER_SOUNDS];
export const SOUND_EVENTS: readonly { id: SoundEvent; name: string; /** Nur in Spielen mit Stichen. */ trick?: boolean; sounds: readonly ReminderSound[] }[] = [
  { id: 'dran', name: 'Du bist dran', sounds: EVERY },
  { id: 'karte', name: 'Karte gelegt', sounds: SHORT_SOUNDS },
  { id: 'stich', name: 'Stich für dich', trick: true, sounds: EVERY },
  { id: 'stichAndere', name: 'Stich für andere', trick: true, sounds: EVERY },
  { id: 'ende', name: 'Spiel zu Ende', sounds: EVERY },
  { id: 'warteraum', name: 'Jemand kommt in den Warteraum', sounds: EVERY },
];
export const DEFAULT_SOUNDS: EventSounds = { dran: 'aus', karte: 'aus', stich: 'aus', stichAndere: 'aus', ende: 'aus', warteraum: 'erinnerung' };

export function cleanSounds(raw: unknown): EventSounds {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const ok = (e: (typeof SOUND_EVENTS)[number]) => r[e.id] === 'aus' || (e.id === 'warteraum' && r[e.id] === 'erinnerung') || e.sounds.some((s) => s.id === r[e.id]);
  return Object.fromEntries(SOUND_EVENTS.map((e) => [e.id, ok(e) ? r[e.id] : DEFAULT_SOUNDS[e.id]])) as EventSounds;
}

/** Ton eines Ereignisses; `delay` in Sekunden, damit sich Karte, Stich und „Du bist dran“ nicht überdecken. */
export function playSound(id: string, delay = 0): void {
  const s = EVERY.find((x) => x.id === id);
  if (!s) return;
  // Vor der ersten Berührung lässt der Browser keinen Ton zu; er würde alle auf einmal nachholen.
  if ((navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive === false) return;
  playNotes(s.notes, delay);
}

/** Harfe: gezupfte Saiten nacheinander, je höher der Oberton, desto schneller verklingt er. */
const HARP: Note[] = [262, 392, 523, 659, 784].flatMap((f, i): Note[] => [1, 2, 3, 4].map((n): Note => [f * n, i * 0.075, 1.8 / n, 'sine', 0.11 / n ** 1.4]));

/** Signal, wenn der Letzte gesund oder Vorbehalt gemeldet hat: ein Harfenakkord, anders als jede Ansage. */
export const playDeclaredSound = (): void => playNotes(HARP);

export type AnnounceStyle = 'tonfolge' | 'fanfare' | 'glocken' | 'trommel';
export const ANNOUNCE_STYLES: readonly { id: AnnounceStyle; name: string }[] = [
  { id: 'tonfolge', name: 'Tonfolge' },
  { id: 'fanfare', name: 'Fanfare' },
  { id: 'glocken', name: 'Glocken' },
  { id: 'trommel', name: 'Trommel' },
];

/** Je stärker die Ansage, desto mehr und lautere Töne, außer bei der Trommel auch höhere. */
export function playAnnounceSound(intensity: number, style: AnnounceStyle = 'tonfolge'): void {
  const n = 2 + intensity;
  if (style === 'trommel') return playNotes(Array.from({ length: n }, (_, i): Note[] => [[90, i * 0.13, 0.22, 'sine', 0.3 + intensity * 0.05], [900, i * 0.13, 0.07, 'rauschen', 0.25 + intensity * 0.05]]).flat());
  if (style === 'glocken') return playNotes(bell(660 * 2 ** (intensity / 12), Array.from({ length: n }, (_, i) => i * 0.2), 0.9, 0.09 + intensity * 0.02, 2.76));
  if (style === 'fanfare') {
    const root = 392 * 2 ** (intensity / 12);
    return playNotes(Array.from({ length: n }, (_, i): Note => [root * [1, 1.26, 1.5, 2][i % 4]! * (i > 3 ? 2 : 1), i * 0.12, i === n - 1 ? 0.45 : 0.16, 'sawtooth', 0.05 + intensity * 0.012]));
  }
  const base = 440 * 2 ** (intensity / 12);
  const freqs = Array.from({ length: 2 + intensity }, (_, i) => base * 2 ** ((i * 4) / 12));
  playNotes(seq(freqs, 0.11, 0.18, 'triangle', 0.08 + intensity * 0.035)); // für alle Stufen: warm statt elektrisch
}
