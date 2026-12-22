// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { playAnnounceSound, playReminderSound, setMuted } from '../src/notify';

/** Tonausgabe, die nur mitschreibt, welche Töne gestartet werden. */
const freqs: number[] = [];
const node = () => ({ connect: (x: unknown) => x, gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} } });
vi.stubGlobal(
  'AudioContext',
  class {
    state = 'running';
    currentTime = 0;
    createGain = node;
    createOscillator() {
      const osc = { ...node(), type: '', frequency: { value: 0 }, start: () => void freqs.push(Math.round(osc.frequency.value)), stop() {} };
      return osc;
    }
  },
);

afterEach(() => {
  setMuted(false);
  freqs.length = 0;
});

describe('Signale am Tisch', () => {
  it('Ansagen: je stärker, desto mehr und höhere Töne', () => {
    playAnnounceSound(0);
    expect(freqs).toEqual([440, 554]);
    freqs.length = 0;
    playAnnounceSound(5);
    expect(freqs).toHaveLength(7);
    expect(freqs[0]).toBeGreaterThan(440);
  });
  it('der Ton-Knopf schaltet Erinnerungen und Ansagen stumm', () => {
    setMuted(true);
    playReminderSound('gong');
    playAnnounceSound(3);
    expect(freqs).toEqual([]);
    setMuted(false);
    playReminderSound('gong');
    expect(freqs).toEqual([659, 523]);
  });
});
