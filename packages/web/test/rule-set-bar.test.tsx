// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BauernSetup, SkatSetup } from '../src/games/skat/SkatSetup';
import { MauSetup } from '../src/games/maumau/MauSetup';
import { RommeSetup } from '../src/games/romme/RommeSetup';
import { SchafkopfSetup } from '../src/games/schafkopf/SchafkopfDialogs';
import { SchwimmenSetup } from '../src/games/schwimmen/SchwimmenSetup';
import { StSetup } from '../src/games/stiche/StDialogs';
import { Setup } from '../src/components/NewGame';
import { LobbyModeCtx } from '../src/components/LobbyMode';
import { RulesEditor } from '../src/components/RulesEditor';
import { PRESETS } from '../src/rules';
import { ruleSetStore } from '../src/rule-sets';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot>;
let box: HTMLElement;
beforeEach(() => {
  localStorage.clear();
  box = document.body.appendChild(document.createElement('div'));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
});
const button = (name: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === name);
const click = (name: string) => act(() => button(name)!.click());
const check = (text: string) => [...document.querySelectorAll('label')].find((l) => l.textContent!.startsWith(text))!.querySelector('input')!;
const toggle = (text: string) => act(() => check(text).click());
function saveAs(name: string) {
  click('Als eigene Regeln speichern');
  const input = document.querySelector<HTMLInputElement>('input[aria-label="Name des Regelsets"]')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, name);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  act(() => void input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })));
}

const none = () => undefined;
const GAMES = [
  ['doppelkopf', () => <Setup onStart={none} onCancel={none} />, 'Bockrunden'],
  ['skat', () => <SkatSetup onStart={none} onCancel={none} />, 'Ramsch, wenn alle passen'],
  ['bauernskat', () => <BauernSetup onStart={none} onCancel={none} />, 'Null als Ansage'],
  ['maumau', () => <MauSetup onStart={none} onCancel={none} />, '9 wechselt die Richtung'],
  ['romme', () => <RommeSetup onStart={none} onCancel={none} />, 'Alles in einem Zug auslegen'],
  ['schafkopf', () => <SchafkopfSetup onStart={none} onCancel={none} />, 'Geier erlaubt'],
  ['schwimmen', () => <SchwimmenSetup onStart={none} onCancel={none} />, 'Feuer'],
  ['stiche', () => <StSetup onStart={none} onCancel={none} />, 'Trumpf wird aufgedeckt'],
] as const;

describe('Meine Regeln', () => {
  it.each(GAMES)('%s: speichern, wegschalten, mit einem Tipp zurückholen', (game, ui, rule) => {
    act(() => root.render(ui()));
    const before = check(rule).checked;
    toggle(rule);
    saveAs('Freitagsrunde');
    expect(ruleSetStore(game).get().map((x) => x.name)).toEqual(['Freitagsrunde']);
    expect(button('Freitagsrunde')!.getAttribute('aria-pressed')).toBe('true');
    toggle(rule);
    expect(check(rule).checked).toBe(before);
    expect(button('Freitagsrunde')!.getAttribute('aria-pressed')).toBe('false');
    click('Freitagsrunde');
    expect(check(rule).checked).toBe(!before);
    expect(button('Freitagsrunde')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('nach einer Änderung lässt sich das Set überschreiben, umbenennen und löschen', () => {
    act(() => root.render(<SchafkopfSetup onStart={none} onCancel={none} />));
    toggle('Geier erlaubt');
    saveAs('Verein');
    toggle('Kontra und Re');
    click('Änderung in „Verein“ speichern');
    expect(ruleSetStore('schafkopf').get()).toMatchObject([{ name: 'Verein', rules: { geier: true, kontra: false } }]);
    expect(button('Verein')!.getAttribute('aria-pressed')).toBe('true');
    click('Löschen');
    expect(ruleSetStore('schafkopf').get()).toEqual([]);
    // Die Regeln bleiben eingestellt, ein Versehen lässt sich wieder speichern.
    expect(check('Geier erlaubt').checked).toBe(true);
    expect(button('Als eigene Regeln speichern')).toBeTruthy();
  });

  it('nur zum Ansehen: speichern ja, umstellen nein', () => {
    ruleSetStore('doppelkopf').set([{ id: 'a', n: 1, name: 'Alt', rules: { ...PRESETS[0]!.rules, hochzeit: false } }]);
    function View() {
      const [rules, setRules] = useState({ ...PRESETS[0]!.rules, bock: true });
      return (
        <LobbyModeCtx.Provider value={{ me: 1, title: 'Ansehen', readOnly: true }}>
          <RulesEditor rules={rules} onChange={setRules} />
        </LobbyModeCtx.Provider>
      );
    }
    act(() => root.render(<View />));
    expect(button('Alt')).toBeUndefined();
    saveAs('Vom Stammtisch');
    expect(document.body.textContent).toContain('Bei dir gespeichert als „Vom Stammtisch“.');
    expect(button('Löschen')).toBeUndefined();
  });
});
