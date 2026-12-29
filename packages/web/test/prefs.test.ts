import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFS, THEMES, sanitizePrefs } from '../src/prefs';
import { EMOJIS, EMOJI_MAX, toggleEmoji } from '../src/emojis';
import { DEFAULT_NORMAL_ORDER } from '../src/sort';

describe('Einstellungen', () => {
  it('Standard: heller Hintergrund, Ansagen zum Aufklappen, 2 s Sperre, Erinnerung 1 min / 30 s', () => {
    expect(THEMES).toHaveLength(10);
    expect(THEMES.find((t) => t.id === DEFAULT_PREFS.theme)!.dark).toBe(false);
    expect(DEFAULT_PREFS).toMatchObject({ announceMode: 'klappe', blockSeconds: 2, remindDeclareSec: 60, remindPlaySec: 30, animate: true });
    expect(DEFAULT_PREFS.normalOrder).toEqual(DEFAULT_NORMAL_ORDER);
  });

  it('ersetzt kaputte oder veraltete Werte durch den Standard', () => {
    expect(sanitizePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(sanitizePrefs('Quatsch')).toEqual(DEFAULT_PREFS);
    const p = sanitizePrefs({ theme: 'gibtsnicht', blockSeconds: 9, showTricks: 'ja', announceMode: 'x', remindPlaySec: 7, normalOrder: ['pik-9'] });
    expect(p.theme).toBe(DEFAULT_PREFS.theme);
    expect(p.blockSeconds).toBe(2);
    expect(p.showTricks).toBe(true);
    expect(p.announceMode).toBe('klappe');
    expect(p.remindPlaySec).toBe(30);
    expect(p.normalOrder[0]).toBe('pik-9');
    expect(p.normalOrder).toHaveLength(24);
  });

  it('behält gültige Werte', () => {
    const p = sanitizePrefs({ theme: 'filz', blockSeconds: 0, showTricks: false, announceMode: 'zeile', remindDeclareSec: 0, notifySound: false });
    expect(p).toMatchObject({ theme: 'filz', blockSeconds: 0, showTricks: false, announceMode: 'zeile', remindDeclareSec: 0, notifySound: false });
  });
});

describe('Neue Einstellungen', () => {
  it('Bestätigung, Vibration und Vierfarbenblatt haben Standardwerte und werden geprüft', async () => {
    const { sanitizePrefs } = await import('../src/prefs');
    const d = sanitizePrefs({});
    expect([d.confirmPlay, d.vibrate, d.fourColor]).toEqual([false, true, false]);
    const p = sanitizePrefs({ confirmPlay: true, vibrate: false, fourColor: 'ja' });
    expect([p.confirmPlay, p.vibrate, p.fourColor]).toEqual([true, false, false]);
  });

  it('Vierfarbenblatt tauscht nur Karo und Kreuz', async () => {
    const { faceSrc, setFourColor } = await import('../src/table-info');
    setFourColor(true);
    expect(faceSrc('karo-A-1')).toContain('cards4/');
    expect(faceSrc('kreuz-9-2')).toContain('cards4/');
    expect(faceSrc('herz-10-1')).toContain('cards/');
    expect(faceSrc('herz-10-1')).not.toContain('cards4');
    setFourColor(false);
    expect(faceSrc('karo-A-1')).not.toContain('cards4');
  });
});

describe('Tastatur: Tab-Stopps der Hand', () => {
  it('Standard ist ein Tab-Stopp für die ganze Hand, die alte Art bleibt einstellbar', () => {
    expect(sanitizePrefs({}).tabEachCard).toBe(false);
    expect(sanitizePrefs({ tabEachCard: true }).tabEachCard).toBe(true);
  });
});

describe('Emojis am Online-Tisch', () => {
  it('Standard enthält auch das Gesicht auf dem Knopf, alle stehen in der erlaubten Liste', () => {
    expect(DEFAULT_PREFS.emojis).toContain('🙂');
    expect(DEFAULT_PREFS.emojis.every((e) => EMOJIS.includes(e))).toBe(true);
    expect(new Set(EMOJIS).size).toBe(EMOJIS.length);
  });

  it('gespeicherte Auswahl: nur erlaubte, jedes einmal, höchstens 16, nie leer', () => {
    expect(sanitizePrefs({ emojis: ['🍺', 'x', '🙂', '🍺', 3] }).emojis).toEqual(['🍺', '🙂']);
    expect(sanitizePrefs({ emojis: EMOJIS }).emojis).toHaveLength(EMOJI_MAX);
    for (const emojis of [[], ['x'], 'x', null]) expect(sanitizePrefs({ emojis }).emojis).toEqual(DEFAULT_PREFS.emojis);
  });

  it('An- und Abwählen: Neue ans Ende, das letzte bleibt, bei 16 ist Schluss', () => {
    expect(toggleEmoji(['🙂', '👍'], '🍺')).toEqual(['🙂', '👍', '🍺']);
    expect(toggleEmoji(['🙂', '👍'], '🙂')).toEqual(['👍']);
    expect(toggleEmoji(['👍'], '👍')).toEqual(['👍']);
    const full = EMOJIS.slice(0, EMOJI_MAX);
    expect(toggleEmoji(full, EMOJIS[EMOJI_MAX]!)).toEqual(full);
  });
});
