import { type AnnouncementLevel, levelIndex } from '@doppelkopf/engine';

/**
 * Stärke einer Ansage-Meldung, 0–5: steigt mit der Stufe (Re/Kontra bis schwarz)
 * und mit der Zahl der Ansagen, die in diesem Spiel schon gefallen sind.
 */
export const intensityOf = (level: AnnouncementLevel, countInGame: number): number =>
  Math.min(5, levelIndex(level) + Math.max(0, countInGame - 1));

let ctx: AudioContext | null = null;

/** Sanfter Doppelgong als Erinnerung. */
export function playReminderSound(): void {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    const now = ctx.currentTime;
    [659, 523].forEach((f, i) => {
      const t0 = now + i * 0.35;
      const osc = ctx!.createOscillator();
      const gain = ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(0.18, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.9);
      osc.connect(gain).connect(ctx!.destination);
      osc.start(t0);
      osc.stop(t0 + 1);
    });
  } catch {
    // Kein Ton verfügbar.
  }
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
      osc.type = intensity >= 3 ? 'square' : 'triangle';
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
