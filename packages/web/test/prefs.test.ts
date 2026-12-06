import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFS, THEMES, sanitizePrefs } from '../src/prefs';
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
