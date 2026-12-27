// @vitest-environment jsdom
/** Aufhören, ohne ein neues Spiel zu starten: „Fertig“ und die Startansicht in jedem Spiel neben Doppelkopf (Doppelkopf und online: e2e/start-page.spec.ts). */
import { type ComponentType, act, useState } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BAUERN_RULES, KNEIPE_RULES, bauernBotAction, createRng } from '@doppelkopf/skat-engine';
import { matchFinished } from '@doppelkopf/stiche-engine';
import { DEFAULT_RULES as SCHAFKOPF_RULES } from '@doppelkopf/schafkopf-engine';
import { StartCtx } from '../src/components/StartPage';
import { DogApp } from '../src/games/dog/DogApp';
import { newGame as newDog, saveGame as saveDog } from '../src/games/dog/table';
import { MauApp } from '../src/games/maumau/MauApp';
import { MAU_RULES } from '../src/games/maumau/engine';
import { mauAct, mauComputerMove, mauFinished, mauNextGame, newMauTable, saveMauTable } from '../src/games/maumau/mau-table';
import { RommeApp } from '../src/games/romme/RommeApp';
import { newRommeTable, rommeAct, rommeComputerMove, rommeFinished, rommeNextGame, sanitizeRommeOptions, saveRommeTable } from '../src/games/romme/romme-table';
import { SchafkopfApp } from '../src/games/schafkopf/SchafkopfApp';
import { act as schafkopfAct, botJob, newTable as newSchafkopf, nextGame, runBotJob, saveTable as saveSchafkopf } from '../src/games/schafkopf/table';
import { SchwimmenApp } from '../src/games/schwimmen/SchwimmenApp';
import { DEFAULT_RULES as SCHWIMMEN_RULES, applyAction, nextRound } from '../src/games/schwimmen/engine';
import { botMove, newMatch, saveMatch } from '../src/games/schwimmen/table';
import { SkatApp } from '../src/games/skat/SkatApp';
import { bauernAct, bauernFinished, bauernNextGame, newBauernTable, newSkatTable, saveBauernTable, saveSkatTable, skatAct, skatBotMove, skatNextGame } from '../src/games/skat/skat-table';
import { StApp } from '../src/games/stiche/StApp';
import { newStTable, sanitizeOptions, saveStTable, stAct, stBotMove, stNextGame } from '../src/games/stiche/st-table';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type App = ComponentType<{ paused: boolean; onSwitch: () => void; onOnline: () => void }>;
const bots = <P extends { computer: boolean }>(players: P[]): P[] => players.map((p) => ({ ...p, computer: true }));
/** Der Mensch sitzt wieder auf Platz 0. */
const back = <P extends { computer: boolean }>(players: P[]): P[] => players.map((p, i) => ({ ...p, computer: i > 0 }));

/** Je Spiel: ein gespeicherter Stand nach dem ersten Spiel (`one`) oder am Ende der Partie. */
const GAMES: Record<string, { App: App; save: (one: boolean) => void }> = {
  Skat: {
    App: (p) => <SkatApp game="skat" {...p} />,
    save(one) {
      const t0 = newSkatTable({ rules: { ...KNEIPE_RULES, ramsch: true }, rounds: 1, levels: ['leicht', 'leicht'] }, 1);
      let t = { ...t0, session: { ...t0.session, players: bots(t0.session.players) } };
      for (;;) {
        while (t.game.phase !== 'finished') t = skatAct(t, skatBotMove(t)!);
        if (one || t.session.finished) break;
        t = skatNextGame(t);
      }
      saveSkatTable({ ...t, session: { ...t.session, players: back(t.session.players) } });
    },
  },
  Bauernskat: {
    App: (p) => <SkatApp game="bauernskat" {...p} />,
    save(one) {
      let t = newBauernTable(BAUERN_RULES, 'leicht', 6, 1);
      const rng = createRng(1);
      for (;;) {
        while (t.game.phase !== 'finished') t = bauernAct(t, (bauernBotAction(t.game, 0, 'leicht', rng) ?? bauernBotAction(t.game, 1, 'leicht', rng))!);
        if (one || bauernFinished(t)) break;
        t = bauernNextGame(t);
      }
      saveBauernTable(t);
    },
  },
  Schafkopf: {
    App: SchafkopfApp,
    save(one) {
      const t0 = newSchafkopf(['Du'], { rules: { ...SCHAFKOPF_RULES, allPass: 'ramsch' }, rounds: 1, levels: ['leicht', 'leicht', 'leicht'] }, 0);
      let t = { ...t0, session: { ...t0.session, players: bots(t0.session.players) } };
      for (;;) {
        while (t.game.phase !== 'finished') t = schafkopfAct(t, runBotJob(botJob(t)!)!);
        if (one || t.session.finished) break;
        t = nextGame(t);
      }
      saveSchafkopf({ ...t, session: { ...t.session, players: back(t.session.players) } });
    },
  },
  'Mau-Mau': {
    App: MauApp,
    save(one) {
      const t0 = newMauTable(['Du'], { rules: MAU_RULES, games: 5, level: 'mittel', seats: 3 }, 1);
      let t = { ...t0, players: bots(t0.players) };
      for (;;) {
        while (t.game.winner === null) t = mauAct(t, mauComputerMove(t)!);
        if (one || mauFinished(t)) break;
        t = mauNextGame(t);
      }
      saveMauTable({ ...t, players: back(t.players) });
    },
  },
  'Stiche ansagen': {
    App: StApp,
    save(one) {
      const t0 = newStTable(['Du'], sanitizeOptions({ seats: 3, course: 'runter', top: 3 }), 1);
      let t = { ...t0, players: bots(t0.players) };
      for (;;) {
        while (!t.game.scores) t = stAct(t, stBotMove(t)!);
        if (one || matchFinished(t)) break;
        t = stNextGame(t);
      }
      saveStTable({ ...t, players: back(t.players) });
    },
  },
  Schwimmen: {
    App: SchwimmenApp,
    save(one) {
      const m0 = newMatch(['Du'], { seats: 3, level: 'mittel', rules: SCHWIMMEN_RULES }, 1);
      let m = { ...m0, players: bots(m0.players) };
      for (;;) {
        while (m.round.phase !== 'finished') m = applyAction(m, botMove(m)!);
        if (one || m.winner !== null) break;
        m = nextRound(m, m.no);
      }
      saveMatch({ ...m, players: back(m.players) });
    },
  },
  Rommé: {
    App: RommeApp,
    save(one) {
      const t0 = newRommeTable(['Du'], sanitizeRommeOptions({ seats: 2, games: 3 }), 1);
      let t = { ...t0, players: bots(t0.players) };
      for (;;) {
        while (t.game.winner === null) t = rommeAct(t, rommeComputerMove(t)!);
        if (one || rommeFinished(t)) break;
        t = rommeNextGame(t);
      }
      saveRommeTable({ ...t, players: back(t.players) });
    },
  },
  Dog: {
    App: DogApp,
    // Eine Partie Dog ist ein einziges Spiel, dazwischen gibt es keine Abrechnung.
    save() {
      const s = newDog('Du', { seats: 2, level: 'mittel', teams: false } as Parameters<typeof newDog>[1]);
      saveDog({ ...s, phase: 'finished', winners: [0], turn: null } as unknown as typeof s);
    },
  },
};

const roots: Root[] = [];
beforeEach(() => {
  for (const k of ['skat.tutorial.v1', 'schafkopf.rules.v1', 'maumau.rules.v1', 'stiche.rules.v1', 'schwimmen.rules.v1', 'romme.rules.v1', 'dog.rules.v1']) localStorage.setItem(k, '1');
});
afterEach(() => {
  act(() => roots.splice(0).forEach((r) => r.unmount()));
  document.body.innerHTML = '';
  localStorage.clear();
});

const onSwitch = vi.fn();
function Harness({ App }: { App: App }) {
  const [open, setOpen] = useState(false);
  return (
    <StartCtx.Provider value={{ open, online: false, show: () => setOpen(true), hide: () => setOpen(false) }}>
      <App paused={false} onSwitch={onSwitch} onOnline={() => {}} />
    </StartCtx.Provider>
  );
}
function mount(App: App) {
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  roots.push(root);
  act(() => root.render(<Harness App={App} />));
}
const button = (name: string | RegExp) => [...document.querySelectorAll('button')].filter((b) => !b.closest('.gear') && (typeof name === 'string' ? b.textContent!.trim() === name : name.test(b.textContent!)));
const press = (name: string | RegExp) => {
  expect(button(name), String(name)).toHaveLength(1);
  act(() => button(name)[0]!.click());
};
const heading = () => document.querySelector('.start-page h2')?.textContent;
const dialog = () => document.querySelector('[role=dialog]');

describe.each(Object.keys(GAMES))('%s', (name) => {
  const { App, save } = GAMES[name]!;

  it('am Ende der Partie: „Fertig“ führt zur Startansicht, kein neues Spiel drängt sich auf', () => {
    save(false);
    mount(App);
    expect(button('Später weiterspielen')).toHaveLength(0);
    press('Fertig');
    expect(heading()).toBe('Gerade läuft kein Spiel');
    expect(dialog()).toBeNull();
    // Einrichten und doch abbrechen: wieder die Startansicht.
    press(/^Neue (Partie|Runde|Liste)$/);
    expect(dialog()).not.toBeNull();
    press('Abbrechen');
    expect(heading()).toBe('Gerade läuft kein Spiel');
    press('Letzten Endstand ansehen');
    expect(button('Fertig')).toHaveLength(1);
    press(/^Neue (Partie|Runde|Liste)$/);
    press(/^(Austeilen|Mischen und geben)$/);
    expect(heading()).toBeUndefined();
    expect(button('Fertig')).toHaveLength(0);
  });

  it.skipIf(name === 'Dog')('nach einem Spiel mitten in der Partie: später weiterspielen', () => {
    save(true);
    mount(App);
    expect(button('Fertig')).toHaveLength(0);
    press('Später weiterspielen');
    expect(heading()).toBe('Dein Spiel ist gespeichert');
    press('Weiterspielen');
    expect(button('Später weiterspielen')).toHaveLength(1);
  });

  it('ohne Spielstand: Abbrechen führt zur Startansicht, nicht wieder in dieselbe Frage', () => {
    mount(App);
    press('Abbrechen');
    expect(heading()).toBe('Gerade läuft kein Spiel');
    expect(dialog()).toBeNull();
    expect(onSwitch).not.toHaveBeenCalled();
  });
});
