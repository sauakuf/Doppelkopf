import type { Rarity } from './erfolge';
import { audio, isMuted } from './notify';

/**
 * Klänge für neue Erfolge, im Gerät erzeugt: je seltener die Karte, desto größer. Alle in C-Dur; bei „selten“ folgt
 * auf die Glöckchen ein Glitzern, ab „episch“ kommen Bläser, ein Anlauf und ein Schlag dazu, bei „legendär“ die Folge As–B–C.
 */
type Ctx = BaseAudioContext;

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** Lautstärke: in `attack` hoch, dann bis `dur` ausklingen. */
function envelope(ctx: Ctx, out: AudioNode, t: number, dur: number, vol: number, attack = 0.008): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(out);
  return g;
}

function osc(ctx: Ctx, out: AudioNode, type: OscillatorType, freq: number, t: number, dur: number, detune = 0): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.detune.value = detune;
  o.connect(out);
  o.start(t);
  o.stop(t + dur + 0.05);
  return o;
}

/** Glöckchen mit zwei Obertönen. */
function bell(ctx: Ctx, out: AudioNode, note: number, t: number, dur: number, vol: number): void {
  for (const [ratio, v, d] of [[1, 1, 1], [2.76, 0.35, 0.5], [5.4, 0.15, 0.25]] as const) osc(ctx, envelope(ctx, out, t, dur * d, vol * v), 'sine', hz(note) * ratio, t, dur * d);
}

/** Bläserakkord: verstimmte Sägezähne, deren Filter sich beim Anblasen öffnet. */
function brass(ctx: Ctx, out: AudioNode, notes: readonly number[], t: number, dur: number, vol: number, bright: number): void {
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(300, t);
  f.frequency.exponentialRampToValueAtTime(bright, t + 0.09);
  f.frequency.exponentialRampToValueAtTime(500, t + dur);
  f.connect(envelope(ctx, out, t, dur, vol / Math.sqrt(notes.length), 0.035));
  for (const n of notes) for (const d of [-7, 6]) osc(ctx, f, 'sawtooth', hz(n), t, dur, d);
}

/** Feines Glitzern: hohe, reine Töne, die nach oben laufen und dabei leiser werden. */
function shimmer(ctx: Ctx, out: AudioNode, notes: readonly number[], t: number): void {
  notes.forEach((n, i) => osc(ctx, envelope(ctx, out, t + i * 0.06, 0.55, 0.15 - i * 0.011), 'sine', hz(n), t + i * 0.06, 0.55));
}

/** Weicher Akkord wie von leisen Streichern, der langsam an- und ausklingt. */
function strings(ctx: Ctx, out: AudioNode, notes: readonly number[], t: number, dur: number, vol: number, attack: number): void {
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 1500;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol / Math.sqrt(notes.length), t + attack);
  g.gain.setTargetAtTime(0, t + attack + dur * 0.25, dur * 0.22);
  f.connect(g).connect(out);
  for (const n of notes) for (const d of [-9, 0, 8]) osc(ctx, f, d ? 'triangle' : 'sine', hz(n), t, dur * 1.6, d);
}

const noises = new WeakMap<Ctx, AudioBuffer>();
/** Eine Sekunde Rauschen. */
function noise(ctx: Ctx): AudioBuffer {
  let b = noises.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const x = b.getChannelData(0);
    for (let i = 0; i < x.length; i++) x[i] = Math.random() * 2 - 1;
    noises.set(ctx, b);
  }
  return b;
}

function hiss(ctx: Ctx, out: AudioNode, type: BiquadFilterType, from: number, to: number, t: number, dur: number): void {
  const s = ctx.createBufferSource();
  s.buffer = noise(ctx);
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + dur);
  s.connect(f).connect(out);
  s.start(t);
  s.stop(t + dur);
}

/** Paukenschlag: fallender Ton und kurzes Rauschen, das auch kleine Lautsprecher wiedergeben. */
function boom(ctx: Ctx, out: AudioNode, t: number, vol: number): void {
  osc(ctx, envelope(ctx, out, t, 1.1, vol), 'sine', 130, t, 1.1).frequency.exponentialRampToValueAtTime(42, t + 0.35);
  hiss(ctx, envelope(ctx, out, t, 0.35, vol * 0.45), 'lowpass', 2400, 200, t, 0.35);
}

/** Anlauf: Rauschen, das bis zum Schlag heller und lauter wird. */
function riser(ctx: Ctx, out: AudioNode, t: number, dur: number, vol: number): void {
  hiss(ctx, envelope(ctx, out, t, dur + 0.06, vol, dur), 'bandpass', 400, 5000, t, dur + 0.06);
}

/** Hall aus ausklingendem Rauschen. */
function hall(ctx: Ctx, out: AudioNode, seconds: number, amount: number): GainNode {
  const input = ctx.createGain();
  input.connect(out);
  const b = ctx.createBuffer(2, Math.ceil(seconds * ctx.sampleRate), ctx.sampleRate);
  for (const c of [0, 1]) {
    const x = b.getChannelData(c);
    for (let i = 0; i < x.length; i++) x[i] = (Math.random() * 2 - 1) * (1 - i / x.length) ** 3;
  }
  const conv = ctx.createConvolver();
  conv.buffer = b;
  const wet = ctx.createGain();
  wet.gain.value = amount;
  input.connect(conv).connect(wet).connect(out);
  return input;
}

/** Klang ab Zeitpunkt `t` auf `dest` legen (auch für einen `OfflineAudioContext`). */
export function scheduleErfolg(ctx: Ctx, dest: AudioNode, rarity: Rarity, t: number): void {
  const limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -14;
  limit.ratio.value = 8;
  // Der Kompressor hebt leise Stellen an; damit nichts übersteuert, danach etwas leiser.
  const master = ctx.createGain();
  master.gain.value = 0.8;
  limit.connect(master).connect(dest);
  const run = (out: AudioNode, notes: readonly number[], at: number, step: number, dur: number, vol: number) => notes.forEach((n, i) => bell(ctx, out, n, at + i * step, dur, vol));
  if (rarity === 'common') return run(hall(ctx, limit, 0.8, 0.25), [79, 84], t, 0.1, 0.7, 0.2);
  if (rarity === 'uncommon') return run(hall(ctx, limit, 1, 0.3), [76, 79, 84], t, 0.09, 0.9, 0.2);
  if (rarity === 'rare') {
    const out = hall(ctx, limit, 1.4, 0.35);
    run(out, [72, 76, 79, 84, 88], t, 0.07, 1, 0.16);
    shimmer(ctx, out, [91, 96, 93, 100, 96, 103, 100, 108], t + 0.36);
    return strings(ctx, out, [60, 67, 72], t + 0.3, 1, 0.07, 0.15);
  }
  if (rarity === 'epic') {
    const out = hall(ctx, limit, 1.9, 0.4);
    riser(ctx, out, t, 0.3, 0.12);
    boom(ctx, out, t + 0.3, 0.6);
    brass(ctx, out, [41, 53, 60, 65, 69], t + 0.3, 0.6, 0.24, 2600);
    boom(ctx, out, t + 0.72, 0.45);
    brass(ctx, out, [36, 48, 60, 64, 67, 72], t + 0.72, 1.6, 0.28, 3400);
    return run(out, [84, 88, 91, 96], t + 0.8, 0.08, 1.1, 0.1);
  }
  const out = hall(ctx, limit, 2.6, 0.5);
  riser(ctx, out, t, 0.45, 0.16);
  boom(ctx, out, t + 0.45, 0.7);
  brass(ctx, out, [44, 56, 60, 63, 68], t + 0.45, 0.55, 0.26, 2600);
  brass(ctx, out, [46, 58, 62, 65, 70], t + 0.85, 0.55, 0.28, 3000);
  boom(ctx, out, t + 1.25, 0.85);
  brass(ctx, out, [36, 48, 55, 60, 64, 67, 72, 76], t + 1.25, 2.4, 0.36, 4600);
  run(out, [84, 88, 91, 96, 100, 103], t + 1.35, 0.09, 1.5, 0.1);
}

export function playErfolgSound(rarity: Rarity): void {
  if (isMuted()) return;
  try {
    const ctx = audio();
    scheduleErfolg(ctx, ctx.destination, rarity, ctx.currentTime + 0.03);
  } catch {
    // Kein Ton verfügbar.
  }
}
