// @vitest-environment jsdom
/** Die Stärke der Computer bleibt für das nächste neue Spiel, auch wenn sie erst am Tisch geändert wurde. */
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LobbyModeCtx, StartButton } from '../src/components/LobbyMode';
import { Setup } from '../src/components/NewGame';
import { rememberLevel } from '../src/components/Setup';
import { loadMauSetup, rememberMauLevel } from '../src/games/maumau/MauSetup';
import { newMauTable, queueMauLevel } from '../src/games/maumau/mau-table';
import { loadRommeSetup, rememberRommeLevel } from '../src/games/romme/RommeSetup';
import { newRommeTable, queueRommeLevel } from '../src/games/romme/romme-table';
import * as schafkopf from '../src/games/schafkopf/table';
import { loadBauernSetup, loadSetup, rememberBauernLevel, rememberSkatLevel } from '../src/games/skat/SkatSetup';
import * as stiche from '../src/games/stiche/st-table';
import { onlineLevel, rememberOnlineLevel } from '../src/online-level';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
function mount(el: React.ReactElement) {
  const box = document.body.appendChild(document.createElement('div'));
  root = createRoot(box);
  act(() => root!.render(el));
}
const unmount = () => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
};
afterEach(() => {
  unmount();
  localStorage.clear();
});

describe('Stärke der Computer bleibt beim nächsten neuen Spiel', () => {
  it('Doppelkopf: für alle oder einzeln am Tisch geändert, steht so in „Neue Runde“', () => {
    const start = () => {
      const onStart = vi.fn();
      mount(<Setup onStart={onStart} onCancel={() => {}} />);
      act(() => document.querySelector<HTMLButtonElement>('button[type=submit]')!.click());
      unmount();
      return onStart.mock.calls[0]![2].levels.slice(0, 3);
    };
    expect(start()).toEqual(['mittel', 'mittel', 'mittel']);
    rememberLevel(-1, 'profi');
    expect(start()).toEqual(['profi', 'profi', 'profi']);
    rememberLevel(2, 'leicht');
    expect(start()).toEqual(['profi', 'leicht', 'profi']);
  });

  it('Skat, Bauernskat und Schafkopf', () => {
    rememberSkatLevel(2, 'schwer');
    expect(loadSetup().levels).toEqual(['mittel', 'schwer', 'mittel', 'mittel']);
    rememberBauernLevel('schwer');
    expect(loadBauernSetup().level).toBe('schwer');
    schafkopf.rememberLevel(3, 'profi');
    expect(schafkopf.loadSetup().levels).toEqual(['mittel', 'mittel', 'profi']);
  });

  it('Mau-Mau, Rommé und Stiche ansagen: sobald alle Computer gleich stark sind', () => {
    const three = { seats: 3, level: 'mittel' as const };
    let mau = queueMauLevel(newMauTable(['Du'], { ...loadMauSetup(), ...three }), 1, 'schwer');
    rememberMauLevel(mau);
    expect(loadMauSetup().level).toBe('mittel');
    rememberMauLevel((mau = queueMauLevel(mau, 2, 'schwer')));
    expect(loadMauSetup().level).toBe('schwer');

    let romme = newRommeTable(['Du'], { ...loadRommeSetup(), ...three });
    for (const p of [1, 2]) romme = queueRommeLevel(romme, p, 'schwer');
    rememberRommeLevel(romme);
    expect(loadRommeSetup().level).toBe('schwer');

    let st = stiche.newStTable(['Du'], { ...stiche.loadOptions(), ...three });
    for (const p of [1, 2]) st = stiche.queueLevel(st, p, 'schwer');
    stiche.rememberLevel(st);
    expect(stiche.loadOptions().level).toBe('schwer');
  });

  it('Online-Warteraum: je Spiel gemerkt, Unbekanntes wird „mittel“', () => {
    expect(onlineLevel('skat', ['mittel', 'profi'])).toBe('mittel');
    rememberOnlineLevel('skat', 'profi');
    rememberOnlineLevel('doppelkopf', 'schwer');
    expect(onlineLevel('skat', ['mittel', 'profi'])).toBe('profi');
    expect(onlineLevel('skat', ['mittel'])).toBe('mittel');
    expect(onlineLevel('schafkopf', ['mittel', 'profi'])).toBe('mittel');
  });

  it('Gemerkt wird nur beim echten Start, nicht im Editor des Stammtischs', () => {
    const onStart = vi.fn();
    const onClick = vi.fn();
    const button = <StartButton onStart={onStart} onClick={onClick} />;
    mount(<LobbyModeCtx.Provider value={{ me: 0, title: 'Regeln', readOnly: false }}>{button}</LobbyModeCtx.Provider>);
    act(() => document.querySelector('button')!.click());
    unmount();
    expect([onStart.mock.calls.length, onClick.mock.calls.length]).toEqual([0, 1]);
    mount(button);
    act(() => document.querySelector('button')!.click());
    expect([onStart.mock.calls.length, onClick.mock.calls.length]).toEqual([1, 2]);
  });
});
