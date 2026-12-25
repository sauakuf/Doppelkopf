// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, type GameState, SEATS, applyAction, createGame, createRng, dealHands, applyActions, defaultConfig, randomBotAction } from '@doppelkopf/engine';
import { Badges } from '../src/components/Seats';
import { type Banner, gameNews, useAnnounceBanner } from '../src/hooks';
import { bonnLabel, contractLabel } from '../src/labels';
import { redactGame } from '../src/net/redact';
import { DEFAULT_PREFS } from '../src/prefs';
import { type Table, newTable } from '../src/table-logic';
import { PRESETS, presetOf, rulesSummary, sanitizeRules, withBonnSpezial } from '../src/rules';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const RULES = withBonnSpezial(DEFAULT_RULES, true);

/** Zufallsspiel, angehalten direkt nach dem Stich der zweiten Pik Dame. */
function afterQueen(): GameState {
  for (let seed = 1; seed < 2000; seed++) {
    const rng = createRng(seed);
    let s = createGame(defaultConfig(0, RULES), dealHands(seed, RULES));
    while (s.phase !== 'finished' && !s.bonn) s = applyAction(s, randomBotAction(s, rng, { reservationRate: 0.2 })!);
    if (s.phase === 'playing') return s;
  }
  throw new Error('Kein passendes Spiel gefunden');
}

describe('Hausregel Bonn spezial', () => {
  it('ist in den Vorlagen aus, wird gespeichert und steht in der Kurzfassung', () => {
    for (const p of PRESETS) expect(p.rules.bonnSpezial).toBeUndefined();
    expect(presetOf(RULES)).toBeNull();
    expect(presetOf(withBonnSpezial(RULES, false))).toBe('haus');
    expect(sanitizeRules(JSON.parse(JSON.stringify(RULES))).bonnSpezial).toBe(true);
    expect('bonnSpezial' in sanitizeRules({ ...RULES, bonnSpezial: 'ja' })).toBe(false);
    expect(rulesSummary(RULES).some((l) => l.startsWith('Bonn spezial'))).toBe(true);
    expect(rulesSummary(DEFAULT_RULES).some((l) => l.startsWith('Bonn spezial'))).toBe(false);
  });

  it('online sehen alle, auch wer aussetzt, die neuen Parteien', () => {
    const g = afterQueen();
    for (const viewer of [...SEATS, null]) {
      const v = redactGame(g, viewer);
      expect(v.parties).toEqual(g.parties);
      expect(v.bonn).toEqual(g.bonn);
    }
  });

  it('meldet am Tisch, wer jetzt allein spielt', () => {
    const g = afterQueen();
    const name = (s: number) => (s === g.bonn!.seat ? 'Anna' : `Platz ${s}`);
    expect(gameNews(g, name)).toBe('Zweite Pik Dame: Anna spielt jetzt allein!');
    expect(bonnLabel(g.bonn!, () => 'Du')).toContain('Du spielst');
  });

  it('blendet den Wechsel mitten im Spiel ein, auch wenn die Übersicht der Vorbehalte an ist', () => {
    const g = afterQueen();
    const before = applyActions(createGame(g.config, g.initialHands), g.actions.slice(0, -1));
    const t: Table = newTable('Du', 1, 5);
    let banner: Banner | null = null;
    function View({ table }: { table: Table }) {
      banner = useAnnounceBanner(table, { ...DEFAULT_PREFS, notifySound: false }, true);
      return null;
    }
    const root = createRoot(document.createElement('div'));
    act(() => root.render(<View table={{ ...t, game: before }} />));
    expect(banner).toBeNull();
    act(() => root.render(<View table={{ ...t, game: g }} />));
    expect(banner!.text).toContain('Zweite Pik Dame');
    act(() => root.unmount());
  });

  it('am Platz steht „Pik Dame · allein“ statt der alten Meldung', () => {
    const g = afterQueen();
    const html = renderToStaticMarkup(<Badges g={g} seat={g.bonn!.seat} viewer={g.bonn!.seat} />);
    expect(html).toContain('Pik Dame · allein');
    expect(html).not.toMatch(/gesund|Vorbehalt/);
  });

  it('nennt eine Hochzeit, die dadurch keinen Partner mehr findet, aufgelöst', () => {
    const c = { type: 'hochzeit', hochzeiter: 0, clarifiedAtTrick: 2, partner: null, dissolved: true } as const;
    expect(contractLabel(c, (s) => `Platz ${s}`)).toBe('Hochzeit von Platz 0 (aufgelöst)');
  });
});
