import { describe, expect, it } from 'vitest';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRng } from '@doppelkopf/skat-engine';
import { schafkopfBotAction } from '@doppelkopf/schafkopf-engine';
import { botAction as stBot } from '@doppelkopf/stiche-engine';
import { CARD_GAMES, type Look, type ToClient, type ToHost } from '../src/net/protocol';
import { SecretTable, type SocketLike } from '../src/net/secret-table';
import { DEFAULT_PREFS } from '../src/prefs';
import { PrefsCtx } from '../src/prefs-context';
import { mauBotAction } from '../src/games/maumau/bot';
import { MauBoard } from '../src/games/maumau/MauBoard';
import { mauView } from '../src/games/maumau/mau-online';
import { SchafkopfBoard } from '../src/games/schafkopf/SchafkopfScreen';
import { schafkopfView } from '../src/games/schafkopf/online';
import { rommeBotAction } from '../src/games/romme/bot';
import { RommeBoard } from '../src/games/romme/RommeBoard';
import { rommeView } from '../src/games/romme/romme-online';
import { botAction as swBot } from '../src/games/schwimmen/bot';
import { SchwimmenBoard } from '../src/games/schwimmen/SchwimmenBoard';
import { viewFor } from '../src/games/schwimmen/online';
import { StBoard } from '../src/games/stiche/StBoard';
import { stViewFor } from '../src/games/stiche/st-online';

const html = (el: ReactElement) => renderToStaticMarkup(<PrefsCtx.Provider value={DEFAULT_PREFS}>{el}</PrefsCtx.Provider>);
const plain = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
type State = Extract<ToClient, { t: 'state' }>;

function fakeClock() {
  let n = 0;
  const due = new Map<number, () => void>();
  return {
    set: (f: () => void) => (due.set(++n, f), n),
    clear: (id: unknown) => void due.delete(id as number),
    now: () => 0,
    tick: () => [...due].forEach(([id, f]) => due.delete(id) && f()),
  };
}

function connect(table: SecretTable, hello: Partial<Extract<ToHost, { t: 'hello' }>> & { name: string }) {
  const say: ((t: string) => void)[] = [];
  const closers: (() => void)[] = [];
  const got: ToClient[] = [];
  const ws: SocketLike = {
    send: (t) => {
      const m = JSON.parse(t) as { data?: ToClient };
      if (m.data) got.push(m.data);
    },
    close: () => closers.splice(0).forEach((f) => f()),
    onMessage: (cb) => say.push(cb),
    onClose: (cb) => closers.push(cb),
  };
  table.connect(ws);
  const send = (data: unknown) => say.forEach((f) => f(JSON.stringify({ data })));
  send({ t: 'hello', token: hello.name, ...hello });
  return { got, send, state: () => got.filter((m) => m.t === 'state').at(-1) as State, bye: () => (got.find((m) => m.t === 'bye') as { text: string } | undefined)?.text };
}

const noop = () => {};
const rng = createRng(3);
const rest = { me: -1, lookPicker: 'Wahl', act: noop, onNext: noop, deck: 'franzoesisch' as const };
interface Hands {
  hands: unknown[][];
}

/** Was je Spiel anders ist: Tisch am Server, Sicht eines Spielers, Ende, Zug eines Menschen, Anzeige. */
const GAMES = {
  schafkopf: {
    start: { rounds: 1 },
    core: (t: SecretTable) => t.schafkopf!,
    game: (x: any): Hands & { turn: number | null } => x.game,
    view: schafkopfView,
    over: (x: any) => x.game.phase === 'finished',
    move: (x: any, s: number) => schafkopfBotAction(x.game, s, 'leicht', rng),
    board: (x: any, look: Look) => <SchafkopfBoard {...rest} table={x} look={look} onMore={noop} onSheet={noop} tips={false} />,
  },
  maumau: {
    start: { rounds: 5, seats: 4 },
    core: (t: SecretTable) => t.mau!,
    game: (x: any): Hands & { turn: number | null } => x.game,
    view: mauView,
    over: (x: any) => x.game.winner !== null,
    move: (x: any, s: number) => mauBotAction(x.game, s, 'leicht', rng),
    board: (x: any, look: Look) => <MauBoard {...rest} table={x} look={look} end={null} />,
  },
  stiche: {
    start: { rounds: 0, rules: { seats: 4, course: 'runter', top: 5 } },
    core: (t: SecretTable) => t.stiche!,
    game: (x: any): Hands & { turn: number | null } => x.game,
    view: stViewFor,
    over: (x: any) => x.game.phase === 'finished',
    move: (x: any, s: number) => stBot(x.game, s, 'leicht', rng),
    board: (x: any, look: Look) => <StBoard {...rest} table={x} look={look} onSheet={noop} end={null} />,
  },
  romme: {
    start: { rounds: 5, seats: 4 },
    core: (t: SecretTable) => t.romme!,
    game: (x: any): Hands & { turn: number | null } => x.game,
    view: rommeView,
    over: (x: any) => x.game.winner !== null,
    move: (x: any, s: number) => rommeBotAction(x.game, s, 'mittel', rng),
    board: (x: any, look: Look) => <RommeBoard {...rest} table={x} look={look} end={null} />,
  },
  schwimmen: {
    start: { rounds: 1, seats: 9 },
    core: (t: SecretTable) => t.schwimmen!,
    game: (x: any): Hands & { turn: number | null } => x.round,
    view: viewFor,
    over: (x: any) => x.round.phase === 'finished',
    move: (x: any, s: number) => swBot(x, s, 'leicht', rng),
    board: (x: any, look: Look) => <SchwimmenBoard {...rest} m={x} look={look} canNext={false} />,
  },
};

describe.each(Object.keys(GAMES) as (keyof typeof GAMES)[])('Zuschauen bei %s', (id) => {
  const G = GAMES[id];

  function setup() {
    const clock = fakeClock();
    const table = new SecretTable(clock, undefined, undefined, undefined, id);
    const people = ['Till', 'Anna'].map((name) => connect(table, { name }));
    people[0]!.send({ t: 'start', level: 'leicht', ...G.start });
    return { clock, table, people, core: G.core(table) };
  }

  it('sieht alle Hände oder genau die Sicht einer Person, auch in der Anzeige', () => {
    const t = setup();
    const ben = connect(t.table, { name: 'Ben', watch: true });
    expect(ben.got.find((m) => m.t === 'welcome')).toEqual({ t: 'welcome', player: -1, game: id });
    const real = () => t.core.table as any;
    for (let i = 0; !G.over(real()); i++) {
      if (i > 3000) throw new Error('hängt');
      ben.send({ t: 'look', look: 'all' });
      const all = ben.state().table as any;
      expect(G.game(all).hands).toEqual(plain(G.game(real()).hands));
      // Der Zufall und verdeckte Stapel bleiben am Server.
      expect(all.seed).toBe(0);
      const blind = plain(G.view(real(), -1)) as any;
      for (const k of ['stock', 'extra']) expect((G.game(all) as any)[k]).toEqual((G.game(blind) as any)[k]);
      const shown = html(G.board(all, 'all'));
      expect(shown).toContain('Wahl');
      expect(shown).not.toMatch(/\bDu\b|Deine Karten|undefined|NaN/);
      ben.send({ t: 'look', look: 1 });
      // Nicht mehr, als Anna selbst sieht.
      expect(ben.state().table).toEqual(plain(G.view(real(), 1)));
      expect(ben.state().table).toEqual(t.people[1]!.state().table);
      if (!G.over(real())) expect(html(G.board(ben.state().table, 1))).toContain('aria-label="Karten von Anna"');
      const turn = G.game(real()).turn!;
      if (turn > 1) t.clock.tick();
      else t.people[turn]!.send({ t: 'act', action: G.move(real(), turn) });
    }
    expect(t.people[0]!.state().watchers).toEqual([{ name: 'Ben', look: 1 }]);
    // Nach dem Spiel: Ergebnis ansehen, nichts entscheiden.
    const end = html(G.board(ben.state().table, 1));
    expect(end).not.toMatch(/\bDu\b|Nächstes Spiel|abschließen|weiterspielen|undefined|NaN/);
    ben.send({ t: 'ready', game: id === 'schwimmen' ? 1 : 0 });
    expect(t.core.ready).toEqual([]);
    t.table.stop();
  });

  it('löst nichts aus; wer den Tisch eröffnet hat, schaltet das Zuschauen aus', () => {
    const t = setup();
    // Bis zum letzten Platz wählbar (Schwimmen: neun).
    const last = Math.min(CARD_GAMES[id].maxPlayers, G.game(t.core.table).hands.length) - 1;
    const ben = connect(t.table, { name: 'Ben', watch: true, look: last });
    expect(ben.state().look).toBe(last);
    const before = t.core.table;
    const turn = G.game(before).turn!;
    ben.send({ t: 'act', action: G.move(before, turn) });
    ben.send({ t: 'more', rounds: 2 });
    ben.send({ t: 'watching', on: false });
    expect(t.core.table).toBe(before);
    t.people[0]!.send({ t: 'watching', on: false });
    expect(ben.bye()).toContain('keine Zuschauer');
    t.table.stop();
  });
});
