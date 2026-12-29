import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { DEFAULT_PREFS } from '../src/prefs';
import { SETTING_GROUPS, Settings, groupSummary, searchText, settingItems } from '../src/components/Settings';
import { search, typos } from '../src/setting-search';

const items = settingItems(DEFAULT_PREFS, () => {});
const result = (q: string) => search(items.map(searchText), q);
const find = (q: string) => items.filter((_, i) => result(q).hits[i]).map((it) => it.id);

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
    expect(find('emotes')).toEqual(['emojis']);
  });
  it('leere Suche findet nichts, Unsinn auch nicht', () => {
    expect(find('')).toEqual([]);
    expect(find('xyzzy')).toEqual([]);
  });
  it('zeigt bei Tippfehlern das Ähnlichste', () => {
    expect(find('Schrfitgröße')).toEqual(['textScale']);
    expect(find('Schriftgröse')).toEqual(['textScale']);
    expect(find('hintergurnd')).toEqual(['theme', 'push']);
    expect(find('Vibriren')).toEqual(['vibrate']);
    expect(find('Vorlessen')).toEqual(['speech']);
    expect(find('tno')).toEqual(find('ton'));
    expect(find('farbprofiel')).toEqual(['colorProfile']);
    expect(find('vier frben')).toEqual(find('vier farben'));
  });
  it('meldet nur bei Tippfehlern „ähnlich“', () => {
    expect(result('Schrfitgröße').similar).toBe(true);
    expect(result('Schriftgröße').similar).toBe(false);
    expect(result('xyzzy').similar).toBe(false);
    expect(find('fahrrad')).toEqual([]);
    expect(find('zq')).toEqual([]);
  });
  it('zählt Tippfehler: vertauscht, fehlend, falsch, Wortanfang', () => {
    expect(typos('tno', 'ton')).toBe(1);
    expect(typos('tsch', 'tisch')).toBe(1);
    expect(typos('tasch', 'tisch')).toBe(1);
    expect(typos('schrfit', 'schriftgroesse')).toBe(1);
    expect(typos('to', 'ton')).toBe(1);
  });
  it('Seite zeigt Suche, „Häufig“ und alle Themen zugeklappt mit Zusammenfassung', () => {
    const html = renderToStaticMarkup(<Settings prefs={DEFAULT_PREFS} update={() => {}} onClose={() => {}} game={<span>TEMPO-BLOCK</span>} />);
    expect(html).toContain('Einstellung suchen');
    expect(html).toContain('Häufig');
    expect(html).toContain('TEMPO-BLOCK');
    expect(html).toContain('Schriftgröße');
    for (const g of SETTING_GROUPS) {
      expect(html).toContain(g.name);
      expect(html).toContain(groupSummary(g.id, DEFAULT_PREFS).replace(/&/g, '&amp;'));
    }
    expect(html).not.toContain('aria-expanded="true"');
  });
  it('Tipp-Einstellungen sind ausgegraut, wenn der Tisch keine Tipps gibt', () => {
    const tips = (blocked: boolean) => renderToStaticMarkup(<>{settingItems(DEFAULT_PREFS, () => {}, blocked).find((it) => it.id === 'tips')!.body}</>);
    expect(tips(false)).not.toContain('disabled');
    expect(tips(false)).not.toContain('An diesem Tisch');
    expect(tips(true).match(/disabled=""/g)).toHaveLength(2);
    expect(tips(true)).toContain('An diesem Tisch sind Tipps für dich ausgeschaltet');
    expect(groupSummary('bedienung', DEFAULT_PREFS, true)).toContain('Tipps am Tisch aus');
  });
  it('Zusammenfassung folgt den Einstellungen', () => {
    expect(groupSummary('barrierefreiheit', { ...DEFAULT_PREFS, textScale: 150, speech: true })).toContain('Schrift 150 %');
    expect(groupSummary('barrierefreiheit', { ...DEFAULT_PREFS, speech: true })).toContain('Vorlesen an');
    expect(groupSummary('bedienung', { ...DEFAULT_PREFS, confirmPlay: true })).toContain('Mit Bestätigung');
  });
});
