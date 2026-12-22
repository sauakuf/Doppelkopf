import { type AnnouncementLevel, levelIndex } from '@doppelkopf/engine';

/**
 * Stärke einer Ansage-Meldung, 0–5: steigt mit der Stufe (Re/Kontra bis schwarz)
 * und mit der Zahl der Ansagen, die in diesem Spiel schon gefallen sind.
 */
export const intensityOf = (level: AnnouncementLevel, countInGame: number): number =>
  Math.min(5, levelIndex(level) + Math.max(0, countInGame - 1));

let ctx: AudioContext | null = null;

/** Ein Ton: Frequenz (Hz), Beginn und Dauer (s), Klangform, Lautstärke 0–1. */
type Note = [freq: number, start: number, dur: number, wave: OscillatorType, vol: number];

export interface ReminderSound {
  id: string;
  name: string;
  notes: Note[];
}

const seq = (freqs: number[], step: number, dur: number, wave: OscillatorType, vol: number): Note[] =>
  freqs.map((f, i) => [f, i * step, dur, wave, vol]);

/** Zehn Erinnerungssignale zur Auswahl. */
/** Glockenschlag: Grundton plus kurzer, leiser Oberton (ratio), zu jedem Zeitpunkt in `at`. */
function bell(freq: number, at: number[], dur: number, vol: number, ratio = 2): Note[] {
  return at.flatMap((t, i): Note[] => [
    [freq, t, dur, 'sine', vol * (i ? 0.8 : 1)],
    [freq * ratio, t, dur * 0.4, 'sine', vol * 0.3],
  ]);
}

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
let muted = (() => {
  try {
    return sessionStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
})();
export const isMuted = () => muted;
export function setMuted(on: boolean): void {
  muted = on;
  try {
    sessionStorage.setItem(MUTE_KEY, on ? '1' : '0');
  } catch {
    // egal
  }
}

/**
 * Ton freischalten: Vor allem iPhones erlauben Töne nur, wenn die Tonausgabe beim Antippen gestartet wurde.
 * Beim Eröffnen oder Beitreten aufrufen, damit der Warteraum später von selbst klingeln darf.
 */
export function unlockSound(): void {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    // Kein Ton verfügbar.
  }
}

function playNotes(notes: readonly Note[]): void {
  if (muted) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    const now = ctx.currentTime;
    for (const [freq, start, dur, wave, vol] of notes) {
      const t0 = now + start;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(vol, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.05);
    }
  } catch {
    // Kein Ton verfügbar.
  }
}

/** Spielt das gewählte Erinnerungssignal (unbekannte Namen: das erste). */
export function playReminderSound(id = 'gong'): void {
  playNotes((REMINDER_SOUNDS.find((s) => s.id === id) ?? REMINDER_SOUNDS[0]!).notes);
}

/** Kurze Tonfolge: je stärker die Ansage, desto mehr, höhere und lautere Töne. */
export function playAnnounceSound(intensity: number): void {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    const now = ctx.currentTime;
    const notes = 2 + intensity;
    const base = 440 * Math.pow(2, intensity / 12);
    const volume = 0.08 + intensity * 0.035;
    for (let i = 0; i < notes; i++) {
      const t0 = now + i * 0.11;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle'; // für alle Stufen: warm statt elektrisch
      osc.frequency.value = base * Math.pow(2, (i * 4) / 12);
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(volume, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.2);
    }
  } catch {
    // Kein Ton verfügbar.
  }
}
