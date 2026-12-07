import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { type Seat, applyAction, simpleBotAction } from '@doppelkopf/engine';
import App from '../src/App';
import { actorOf, newTable, type Table } from '../src/useTable';
import { saveTable } from '../src/persist';
import { DEFAULT_PREFS } from '../src/prefs';
import { PrefsCtx } from '../src/prefs-context';
import { Setup } from '../src/components/Setup';
import { Settings } from '../src/components/Settings';
import { RulesEditor } from '../src/components/RulesEditor';
import { Final, Result } from '../src/components/Results';
import { Scores } from '../src/components/Scores';
import { PRESETS } from '../src/rules';
import { Tutorial } from '../src/components/Tutorial';
import { COMPANIONS, loadCompanion, saveCompanion } from '../src/companions';

/** Rauchtests: jede Ansicht lässt sich in typischen Zuständen ohne Fehler aufbauen. */
class MemoryStorage {
  data = new Map<string, string>();
  getItem = (k: string) => this.data.get(k) ?? null;
  setItem = (k: string, v: string) => void this.data.set(k, v);
  removeItem = (k: string) => void this.data.delete(k);
  clear = () => this.data.clear();
}
beforeEach(() => {
  (globalThis as { localStorage?: unknown }).localStorage = new MemoryStorage();
});
afterEach(() => {
  delete (globalThis as { localStorage?: unknown }).localStorage;
});

const html = (el: React.ReactElement) => renderToStaticMarkup(<PrefsCtx.Provider value={DEFAULT_PREFS}>{el}</PrefsCtx.Provider>);

function finished(t: Table): Table {
  let g = t.game;
  while (g.phase !== 'finished') g = applyAction(g, simpleBotAction(g, actorOf(g) as Seat)!);
  return { ...t, game: g };
}

describe('Oberfläche baut sich auf', () => {
  it('erster Besuch: Tutorial-Angebot', () => {
    expect(renderToStaticMarkup(<App />)).toContain('Tutorial');
  });

  it('gespeichertes Spiel mitten im Stichspiel wird fortgesetzt', () => {
    let t = newTable('Du', 4, 12, { levels: ['schwer', 'mittel', 'random+'] });
    let g = t.game;
    for (let i = 0; i < 14; i++) g = applyAction(g, simpleBotAction(g, actorOf(g) as Seat)!);
    t = { ...t, game: g };
    saveTable(t);
    const out = renderToStaticMarkup(<App />);
    expect(out).toContain('Schwer');
    expect(out).toContain('Random+');
    expect(out).not.toContain('Tutorial starten');
  });

  it('Abrechnung, Rundenende und Seitenleiste', () => {
    const t = finished(newTable('Du', 4, 13));
    expect(html(<Result table={t} onNext={() => {}} />)).toMatch(/Re|Kontra/);
    expect(html(<Final table={{ ...t, session: { ...t.session, finished: true } }} onRestart={() => {}} />)).toContain('Du');
    expect(html(<Scores table={t} myParty="re" />)).toContain('Regeln dieser Runde (Hausregeln)');
  });

  it('Neue Runde mit Regelwahl, auch mit eigenen Regeln und Fehlern', () => {
    expect(html(<Setup onStart={() => {}} onCancel={() => {}} />)).toContain('Hausregeln');
    const own = { ...PRESETS[0]!.rules, withNines: false };
    const out = html(<RulesEditor rules={own} onChange={() => {}} />);
    expect(out).toContain('Eigene Regeln');
    expect(out).toContain('Ohne Neunen gibt es kein Schwein aus Karo 9');
  });

  it('Einstellungen', () => {
    expect(html(<Settings prefs={DEFAULT_PREFS} update={() => {}} onClose={() => {}} />)).toContain('Fertig');
  });

  it('Tutorial: erst alle Figuren zur Auswahl, danach begleitet die gewählte Figur', () => {
    const tut = () => html(<Tutorial prefs={DEFAULT_PREFS} paused={false} tools={null} onExit={() => {}} />);
    const pick = tut();
    expect(pick).toContain('Wer soll dich begleiten?');
    for (const c of COMPANIONS) expect(pick).toContain(c.name);
    expect(pick).toContain('Ohne Begleiter');
    saveCompanion({ id: 'rosi', autoRead: false });
    expect(loadCompanion()).toEqual({ id: 'rosi', autoRead: false });
    const lesson = tut();
    expect(lesson).not.toContain('Wer soll dich begleiten?');
    expect(lesson).toContain('Wirtin Rosi');
    expect(lesson).toContain('Schätzchen');
    saveCompanion({ id: 'gibtsnicht', autoRead: true });
    expect(loadCompanion()).toEqual({ id: null, autoRead: true });
  });
});
