// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { League } from '../../../server/league';
import { openSqlite } from '../../../server/sqlite-node';
import { BOT_NAMES } from '../src/bot-names';
import { FigurePick } from '../src/components/FigurePick';
import { type Figure, botFigure, cleanFigure, moodOf } from '../src/figure';
import type { ToClient } from '../src/net/protocol';
import { SecretTable, type SocketLike } from '../src/net/secret-table';
import { DEFAULT_LOOK } from '../src/profile';
import { onFigureChange, ownFigure, setLook } from '../src/profile-store';
import { startOnlineTable } from '../src/table-logic';
import { otherAccounts, ownAccountTag } from '../src/table-accounts';
import { textId } from '../src/year';
import { saveAccount } from '../src/account';
import { figureOf } from '../src/table-figures';
import type { Table } from '../src/useTable';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const FOX: Figure = { kind: 'tier', animal: 'fuchs' };
const TEN: Figure = { kind: 'karte', suit: 'herz', rank: '10' };
beforeEach(() => localStorage.clear());

describe('Figur', () => {
  it('jeder Computername hat ein Tier, andere Namen keines', () => {
    expect(BOT_NAMES.filter((n) => !botFigure(n))).toEqual([]);
    expect(botFigure('Flauschiger Fuchs')).toEqual(FOX);
    expect(botFigure('Till')).toBeNull();
  });

  it('fremde Angaben werden geprüft', () => {
    for (const f of [FOX, TEN, { kind: 'standard', color: '#a1b2c3' }, { ...FOX, pose: 'jubel' as const }, { kind: 'standard', color: null, face: 'comic' }]) expect(cleanFigure({ ...f, mehr: 1 })).toEqual(f);
    for (const x of [null, 'fuchs', { kind: 'tier', animal: 'toString' }, { kind: 'standard', color: 'url(x)', face: 'x' }, { kind: 'karte', suit: 'herz', rank: '7' }]) expect(cleanFigure(x)).toBeNull();
  });

  it('Gesicht je nach Platz: der Letzte trauert, auch zu dritt; bei Gleichstand aller niemand', () => {
    expect([1, 2, 3, 4].map((p) => moodOf(p, 4))).toEqual(['jubel', 'froh', 'naja', 'traurig']);
    expect([1, 2, 3].map((p) => moodOf(p, 3))).toEqual(['jubel', 'froh', 'traurig']);
    expect(moodOf(1, 1)).toBe('jubel');
  });

  it('am Tisch: ich selbst, Mitspieler, vertretene Mitspieler und Computer', () => {
    setLook({ figure: TEN });
    const start = startOnlineTable(['Till', 'Anna'], { rounds: 1, level: 'leicht' } as never, 1);
    const players = start.session.players.map((p, i) => (i === 1 ? { ...p, computer: 'mittel' } : i === 2 ? { ...p, name: 'Beherzter Biber' } : p));
    const t = { ...start, session: { ...start.session, players }, human: start.next.seatPlayers.indexOf(0), me: 0 } as Table;
    expect([0, 1, 2].map((p) => figureOf(t, p, [null, FOX]))).toEqual([TEN, FOX, { kind: 'tier', animal: 'biber' }]);
    expect(figureOf(t, 1)).toBeNull();
  });
});

describe('Online', () => {
  function socket() {
    const toServer: ((t: string) => void)[] = [];
    const states: Extract<ToClient, { t: 'state' }>[] = [];
    const ws: SocketLike = { send: (x) => { const m = JSON.parse(x).data; if (m?.t === 'state') states.push(m); }, close: () => {}, onMessage: (cb) => toServer.push(cb), onClose: () => {} };
    return { ws, figures: () => states.at(-1)?.figures, tags: () => states.at(-1)?.tags, send: (data: unknown) => toServer.forEach((f) => f(JSON.stringify({ data }))) };
  }

  it('alle am Tisch erfahren die Figuren, auch eine neue mitten im Spiel und nach einem Neustart des Servers', () => {
    const clock = { set: () => 0, clear: () => {}, now: () => 0 };
    const table = new SecretTable(clock);
    const [till, anna] = [socket(), socket()];
    table.connect(till.ws);
    till.send({ t: 'hello', name: 'Till', token: 't', figure: FOX });
    table.connect(anna.ws);
    anna.send({ t: 'hello', name: 'Anna', token: 'a', figure: { kind: 'tier', animal: '<b>' } });
    till.send({ t: 'start', rounds: 1, level: 'leicht' });
    expect(anna.figures()).toEqual([FOX, null]);
    anna.send({ t: 'figure', figure: TEN });
    expect(till.figures()).toEqual([FOX, TEN]);
    const again = SecretTable.restore(JSON.parse(JSON.stringify(table.snapshot())), clock);
    expect(again.room.figures()).toEqual([FOX, TEN]);
    till.send({ t: 'figure', figure: null });
    anna.send({ t: 'figure', figure: null });
    expect(till.figures()).toBeUndefined();
  });

  it('alle am Tisch erfahren die Kürzel der Spielerkonten, nie den Anmeldecode', () => {
    const table = new SecretTable({ set: () => 0, clear: () => {}, now: () => 0 });
    const [till, anna] = [socket(), socket()];
    table.connect(till.ws, 'GEHEIM');
    till.send({ t: 'hello', name: 'Till', token: 't', tag: 'abc123' });
    table.connect(anna.ws);
    anna.send({ t: 'hello', name: 'Anna', token: 'a', tag: '<b>' });
    till.send({ t: 'start', rounds: 1, level: 'leicht' });
    expect(anna.tags()).toEqual(['abc123', null]);
    expect(SecretTable.restore(JSON.parse(JSON.stringify(table.snapshot())), { set: () => 0, clear: () => {}, now: () => 0 }).room.tags()).toEqual(['abc123', null]);
    saveAccount({ server: 'https://x.example', id: 'K1', name: 'Till', secret: 'GEHEIM' });
    const own = ownAccountTag()!;
    expect(otherAccounts([own, 'abc', null, own, 'xyz'], 0)).toEqual(['abc', 'xyz']);
    expect(own).not.toBe(textId('GEHEIM'));
  });

  it('gehört zum Profil auf dem Server; ältere Apps ohne Figur löschen sie nicht', async () => {
    const l = new League(openSqlite());
    const a = await l.createAccount('Till');
    const sync = (look: object) => l.handle('profil', { secret: a.secret, dev: 'geraet', stats: {}, look }) as Promise<{ look: { figure: unknown } }>;
    await sync({ ...DEFAULT_LOOK, figure: FOX });
    const { figure: _, ...old } = DEFAULT_LOOK;
    expect((await sync({ ...old, view: 'zettel' })).look).toMatchObject({ view: 'zettel', figure: FOX });
    expect(await l.handle('profil-von', { secret: a.secret, id: a.id })).toMatchObject({ look: { figure: FOX } });
    expect((await sync({ ...DEFAULT_LOOK, figure: null })).look.figure).toBeNull();
  });

  it('meldet nur eine neue Figur, keine anderen Änderungen am Profil', () => {
    const cb = vi.fn();
    const off = onFigureChange(cb);
    setLook({ view: 'zettel' });
    expect(cb).not.toHaveBeenCalled();
    setLook({ figure: FOX });
    expect(cb).toHaveBeenCalledTimes(1);
    expect(ownFigure()).toEqual(FOX);
    off();
  });
});

describe('Auswahl', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('eigene Farbe gilt erst, wenn man dabei bleibt, auch wenn man gleich schließt; Art wechseln merkt sich die Wahl', () => {
    vi.useFakeTimers();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const box = document.body.appendChild(document.createElement('div'));
    const root = createRoot(box);
    let value: Figure | null = null;
    const picks: (Figure | null)[] = [];
    const show = () => act(() => root.render(<FigurePick value={value} onPick={(f) => { value = f; picks.push(f); }} />));
    const click = (name: string) => { act(() => [...box.querySelectorAll('button')].find((b) => b.textContent === name || b.title === name)!.click()); show(); };
    const drag = (color: string) => act(() => {
      const input = box.querySelector<HTMLInputElement>('input[type=color]')!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, color);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    show();
    drag('#111111');
    drag('#222222');
    expect(picks).toEqual([]);
    act(() => void vi.advanceTimersByTime(300));
    expect(picks).toEqual([{ kind: 'standard', color: '#222222' }]);
    show();
    click('Karte');
    expect(value).toEqual(TEN);
    click('Pik');
    click('Tier');
    click('Gecko');
    click('Karte');
    expect(value).toEqual({ ...TEN, suit: 'pik' });
    // Die feste Pose bleibt beim Wechseln und gilt auch ohne eigene Farbe.
    click('Letzter');
    click('Tier');
    expect(value).toEqual({ kind: 'tier', animal: 'gecko', pose: 'traurig' });
    click('Sieger');
    click('Standard');
    click('Automatisch');
    expect(value).toEqual({ kind: 'standard', color: null, pose: 'jubel' });
    click('Je nach Platz');
    expect(value).toBeNull();
    // Mit Gesicht gibt es alle vier Posen, ohne nur zwei; die Farbe zu wechseln ändert das Gesicht nicht.
    const poses = () => box.querySelectorAll('.fig-pose').length;
    expect(poses()).toBe(2);
    click('Comic');
    click('Lila');
    expect(value).toEqual({ kind: 'standard', color: '#7a3cff', face: 'comic' });
    expect(poses()).toBe(4);
    click('Ohne Gesicht');
    expect(value).toEqual({ kind: 'standard', color: '#7a3cff' });
    show();
    drag('#222222');
    act(() => void vi.advanceTimersByTime(300));
    show();
    click('Karte');
    click('Standard');
    expect(value).toEqual({ kind: 'standard', color: '#222222' });
    drag('#333333');
    act(() => root.unmount());
    expect(value).toEqual({ kind: 'standard', color: '#333333' });
    box.remove();
  });
});
