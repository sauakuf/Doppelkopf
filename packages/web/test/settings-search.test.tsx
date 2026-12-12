import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { DEFAULT_PREFS } from '../src/prefs';
import { SETTING_GROUPS, Settings, matches, settingItems } from '../src/components/Settings';

const items = settingItems(DEFAULT_PREFS, () => {});
const find = (q: string) => items.filter((it) => matches(it, q)).map((it) => it.id);

describe('Einstellungen durchsuchen', () => {
  it('jede Einstellung gehört zu einem Thema und hat eine eindeutige Kennung', () => {
    const groups = new Set(SETTING_GROUPS.map((g) => g.id));
    expect(items.every((it) => groups.has(it.group))).toBe(true);
    expect(new Set(items.map((it) => it.id)).size).toBe(items.length);
    for (const g of SETTING_GROUPS) expect(items.some((it) => it.group === g.id)).toBe(true);
  });
  it('findet über Titel, Synonyme und ohne Umlaute', () => {
    expect(find('ton')).toEqual(expect.arrayContaining(['notify', 'sound']));
    expect(find('Schriftgröße')).toEqual(['textScale']);
    expect(find('schriftgroesse')).toEqual(['textScale']);
    expect(find('sortier')).toEqual(['order']);
    expect(find('vier farben')).toContain('fourColor');
    expect(find('push')).toEqual(['push']);
  });
  it('leere Suche findet nichts, Unsinn auch nicht', () => {
    expect(find('')).toEqual([]);
    expect(find('xyzzy')).toEqual([]);
  });
  it('Startseite zeigt Suche, Dieses Spiel und alle Themen', () => {
    const html = renderToStaticMarkup(<Settings prefs={DEFAULT_PREFS} update={() => {}} onClose={() => {}} game={<span>TEMPO-BLOCK</span>} />);
    expect(html).toContain('Einstellung suchen');
    expect(html).toContain('TEMPO-BLOCK');
    for (const g of SETTING_GROUPS) expect(html).toContain(g.name);
  });
});
