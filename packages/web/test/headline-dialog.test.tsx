// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import type { SessionState } from '@doppelkopf/engine';
import { saveAccount } from '../src/account';
import { setAtTable } from '../src/at-table';
import { HeadlineDialog } from '../src/components/HeadlineView';

const drawn = vi.hoisted(() => vi.fn(async (..._: unknown[]) => new File(['x'], 'x.png', { type: 'image/png' })));
vi.mock('../src/headline-image', () => ({ headlineImage: drawn, headlineText: () => '' }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const scores = [[2, 9, -5, -6], [1, 6, -3, -4]];
const session = {
  players: ['Till', 'Anna', 'Ben', 'Cleo'].map((name) => ({ name, computer: false })),
  games: scores.map((x) => ({ seatPlayers: [0, 1, 2, 3], report: { actions: [], contract: { type: 'normal' }, result: { scoring: 'normal', scores: x, parties: ['re', 're', 'kontra', 'kontra'], winner: 're', items: [] } } })),
  totals: [3, 15, -8, -10],
} as unknown as SessionState;
const round = (points: number[]) => ({ t: '2026-12-01T20:00:00Z', game: 'doppelkopf', deals: 4, players: points.map((n, i) => ({ id: `k${i}`, name: 'x', guest: false, computer: false, points: n, won: false })) });

afterEach(() => {
  setAtTable(null);
  saveAccount(null);
  vi.unstubAllGlobals();
  drawn.mockClear();
});

const open = async () => {
  URL.createObjectURL = () => 'blob:x';
  URL.revokeObjectURL = () => undefined;
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => root.render(<HeadlineDialog session={session} onClose={() => undefined} />));
  await vi.waitFor(() => expect(drawn).toHaveBeenCalled());
  await act(async () => root.unmount());
};

it('zeichnet am Stammtisch einmal, mit den früheren Partien vom Server', async () => {
  saveAccount({ server: 'https://x.test', id: 'k0', name: 'Till', secret: 'S' });
  setAtTable({ id: 'g1', name: 'Donnerstag' });
  const ask = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify({ rounds: [...Array.from({ length: 10 }, () => round([1, 0, 0, -1])), round([3, 15, -8, -10])], more: false })));
  vi.stubGlobal('fetch', ask);
  await open();
  expect(ask.mock.calls[0]![0]).toContain('/liga/stammtisch-runden');
  expect(JSON.parse(String(ask.mock.calls[0]![1].body))).toEqual({ secret: 'S', group: 'g1' });
  expect(drawn).toHaveBeenCalledTimes(1);
  expect((drawn.mock.calls[0]![2] as unknown[][]).map((x) => x.length)).toEqual([10, 10, 10, 10]);
});

it('kommt ohne Verbindung ohne den Vergleich aus', async () => {
  saveAccount({ server: 'https://x.test', id: 'k0', name: 'Till', secret: 'S' });
  setAtTable({ id: 'g1', name: 'Donnerstag' });
  vi.stubGlobal('fetch', async () => Promise.reject(new Error('offline')));
  await open();
  expect(drawn.mock.calls[0]![2]).toBeNull();
});
