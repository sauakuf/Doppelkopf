// @vitest-environment jsdom
/** Erklärung zu einer Stärke: mit der Maus darüber, beim Antippen nicht. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { BOT_LEVELS } from '@doppelkopf/engine';
import { LevelMenu } from '../src/components/LevelMenu';
import { LEVEL_HINT, LEVEL_LABEL, LevelSelect } from '../src/components/Setup';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let done = () => {};
function mount(el: React.ReactElement) {
  const box = document.body.appendChild(document.createElement('div'));
  const root = createRoot(box);
  act(() => root.render(el));
  done = () => {
    act(() => root.unmount());
    box.remove();
  };
}
afterEach(() => done());

const row = (text: string) => [...document.querySelectorAll<HTMLElement>('.lvl-menu button')].find((b) => b.textContent === text)!;
// React leitet onPointerEnter/Leave aus pointerover/out ab.
const point = (el: HTMLElement, type: string, pointerType: string) => {
  const e = new MouseEvent(type, { bubbles: true });
  Object.defineProperty(e, 'pointerType', { value: pointerType });
  act(() => void el.dispatchEvent(e));
};
const hint = () => document.querySelector('[role=tooltip]')?.textContent;

it('Menü am Tisch: Maus auf einer Stärke erklärt sie, Finger nicht', () => {
  mount(<LevelMenu name="Maulwurf" level="profi" levels={BOT_LEVELS} labels={LEVEL_LABEL} hints={LEVEL_HINT} onPick={() => {}} />);
  act(() => document.querySelector<HTMLElement>('.lvl-btn')!.click());
  expect(hint()).toBeUndefined();
  point(row('Random+'), 'pointerover', 'mouse');
  expect(hint()).toContain('bedient auch falsch');
  point(row('Random+'), 'pointerout', 'mouse');
  expect(hint()).toBeUndefined();
  point(row('Meister'), 'pointerover', 'touch');
  expect(hint()).toBeUndefined();
  point(row('Meister'), 'pointerover', 'mouse');
  expect(hint()).toContain('Gewinnt gegen Könner im Schnitt rund 0,3 Punkte je Spiel.');
});

it('Auswahlliste: jede Stärke trägt ihre Erklärung, die Liste die der gewählten', () => {
  mount(<LevelSelect level="mittel" onChange={() => {}} />);
  expect(document.querySelector('select')!.title).toBe(LEVEL_HINT.mittel);
  expect([...document.querySelectorAll('option')].map((o) => o.title)).toEqual(BOT_LEVELS.map((l) => LEVEL_HINT[l]));
});
