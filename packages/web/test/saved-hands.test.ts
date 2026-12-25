import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type GameAction, type GameState, type Seat, applyAction, cardId, legalPlays, simpleBotAction } from '@doppelkopf/engine';
import { League } from '../../../server/league';
import { openSqlite } from '../../../server/sqlite-node';
import { HANDS_MAX, compareGames, handId, playedGame, scriptedMove, summarize } from '../src/saved-hands';
import { type SharedGame, sharedFromTable, tableFromShared } from '../src/share';
import { type Table, actorOf, newOnlineTable, newTable } from '../src/table-logic';

const finish = (g0: GameState): GameState => {
  let g = g0;
  while (g.phase !== 'finished') g = applyAction(g, simpleBotAction(g, actorOf(g) as Seat)!);
  return g;
};
const played = (seed: number, t: Table = newTable('Du', 4, seed)): SharedGame => sharedFromTable({ ...t, game: finish(t.game) });
/** Erstes Blatt mit richtigem Spiel. */
const sample = (from = 1): SharedGame => {
  for (let seed = from; ; seed++) {
    const g = played(seed);
    if (playedGame(g).result!.scoring !== 'kein-spiel') return g;
  }
};

/** Spielt das Blatt nach: die anderen nach Drehbuch, sonst die Faustregel; der Mensch weicht ab Stich `from` ab. */
function replay(g: SharedGame, from: number): { actions: GameAction[]; free: number } {
  const t = tableFromShared(g, 'start');
  let s = t.game;
  let free = 0;
  while (s.phase !== 'finished') {
    const auto = scriptedMove(s, g.actions, t.human);
    if (auto) {
      s = applyAction(s, auto);
      continue;
    }
    const seat = actorOf(s)!;
    if (seat !== t.human) {
      free++;
      s = applyAction(s, simpleBotAction(s, seat)!);
      continue;
    }
    const done = s.actions.filter((a) => a.seat === seat && a.type !== 'announce').length;
    const was = g.actions.filter((a) => a.seat === seat && a.type !== 'announce')[done];
    const other = s.phase === 'playing' && s.tricks.length + 1 >= from ? legalPlays(s).find((c) => was?.type !== 'play' || cardId(c).slice(0, -2) !== was.card.slice(0, -2)) : undefined;
    s = applyAction(s, other ? { type: 'play', seat, card: cardId(other) } : free ? simpleBotAction(s, seat)! : was!);
  }
  return { actions: s.actions, free };
}

describe('Gespeicherte Blätter', () => {
  it('wer dieselben Karten legt, erlebt genau dasselbe Spiel, auch ohne die eigenen Ansagen', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const g = played(seed);
      const again = replay(g, 99);
      expect(again.free).toBe(0);
      const x = compareGames(g, again.actions);
      expect(x.turn).toBeNull();
      expect(x.tricks.every((t) => t.same)).toBe(true);
    }
  });

  it('nennt die Stelle, ab der es anders lief, und die Unterschiede', () => {
    const g = sample();
    const { actions, free } = replay(g, 3);
    expect(free).toBeGreaterThan(0);
    const x = compareGames(g, actions);
    expect(x.turn).toMatch(/^Im \d+\. Stich hast du .+ gelegt, damals .+\.$/);
    const n = Number(/\d+/.exec(x.turn!)![0]);
    expect(n).toBeGreaterThanOrEqual(3);
    expect(x.tricks.slice(0, n - 1).every((t) => t.same)).toBe(true);
    expect(x.tricks[n - 1]!.same).toBe(false);
    expect(x.points.before).toBe(playedGame(g).result!.scores[g.human]);
    expect(x.points.after).toBe(playedGame(g, actions).result!.scores[g.human]);
  });

  it('online gespeichert sitzt man wieder auf dem eigenen Platz, nicht auf dem des Gastgebers', () => {
    const t = newOnlineTable(['Till', 'Anna'], 4, 5);
    const seat = t.next.seatPlayers.indexOf(1) as Seat;
    const g = played(0, { ...t, me: 1, human: seat });
    expect(g.human).toBe(seat);
    expect(g.names[seat]).toBe('Anna');
    expect(tableFromShared(g, 'start').human).toBe(seat);
  });
});

describe('Gespeicherte Blätter auf dem Server', () => {
  const setup = async () => {
    const l = new League(openSqlite());
    return { l, till: (await l.createAccount('Till')).secret, anna: (await l.createAccount('Anna')).secret };
  };

  it('speichert, listet, lädt und löscht; jedes Konto sieht nur seine eigenen', async () => {
    const { l, till, anna } = await setup();
    const game = sample();
    const id = await handId(game);
    await l.handle('blatt-speichern', { secret: till, game });
    const actions = replay(game, 2).actions;
    // Dasselbe Blatt noch einmal: kein zweiter Eintrag, aber der Versuch kommt dazu.
    await l.handle('blatt-speichern', { secret: till, game, tries: [{ t: 5, actions }] });
    await l.handle('blatt-speichern', { secret: till, game, tries: [{ t: 5, actions }] });
    const { hands } = (await l.handle('blatt-liste', { secret: till })) as { hands: { id: string; points: number; tries: number[] }[] };
    expect(hands).toHaveLength(1);
    expect(hands[0]).toMatchObject({ id, points: playedGame(game).result!.scores[game.human], tries: [playedGame(game, actions).result!.scores[game.human]] });
    expect(await l.handle('blatt-laden', { secret: till, id })).toMatchObject({ id, game, tries: [{ t: 5, actions }] });
    expect(await l.handle('blatt-liste', { secret: anna })).toEqual({ hands: [] });
    await expect(l.handle('blatt-laden', { secret: anna, id })).rejects.toMatchObject({ status: 404 });
    await l.handle('blatt-loeschen', { secret: anna, id });
    expect(((await l.handle('blatt-liste', { secret: till })) as { hands: unknown[] }).hands).toHaveLength(1);
    await l.handle('blatt-loeschen', { secret: till, id });
    expect(await l.handle('blatt-liste', { secret: till })).toEqual({ hands: [] });
  });

  it('lehnt Unsinn, unfertige Spiele, Fremde und zu viele Blätter ab', async () => {
    const { l, till } = await setup();
    const game = sample();
    for (const bad of [undefined, {}, { ...game, actions: game.actions.slice(0, 20) }, { ...game, hands: [[], [], [], []] }, { ...game, names: ['x'.repeat(30_000)] }])
      await expect(l.handle('blatt-speichern', { secret: till, game: bad })).rejects.toMatchObject({ status: 400 });
    await expect(l.handle('blatt-speichern', { secret: till, game, tries: [{ t: 1, actions: game.actions.slice(0, 9) }] })).rejects.toMatchObject({ status: 400 });
    await expect(l.handle('blatt-liste', { secret: 'FALSCHFALSCH' })).rejects.toMatchObject({ status: 401 });
    for (let i = 0; i < HANDS_MAX; i++) await l.handle('blatt-speichern', { secret: till, game: played(1000 + i) });
    await expect(l.handle('blatt-speichern', { secret: till, game })).rejects.toMatchObject({ status: 409 });
  });
});

describe('Gespeicherte Blätter: Gerät und Server', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  });

  it('ohne Konto auf dem Gerät; mit Konto wandert alles zum Server, nach einem Ausfall später', async () => {
    const { addTry, deleteHand, listHands, loadHand, saveHand } = await import('../src/saved-hands-store');
    const game = sample();
    const id = await handId(game);
    expect(await saveHand(game)).toEqual({ id, where: 'gerät', error: null });
    await addTry(await loadHand(id), replay(game, 2).actions, 7);
    expect((await listHands('doppelkopf', summarize)).hands[0]!.tries).toHaveLength(1);

    const l = new League(openSqlite());
    const acc = await l.createAccount('Till');
    let up = true;
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      if (!up) throw new TypeError('offline');
      return l.respond(new Request('http://x', { method: 'POST', body: init.body as string }), /liga\/([a-z-]+)/.exec(url)![1]!);
    });
    store.set('doppelkopf.beta.v1', JSON.stringify({ server: 'https://dk.example', key: 'x', hashed: true }));
    store.set('doppelkopf.account.v1', JSON.stringify({ ...acc, server: 'https://dk.example' }));
    const first = await listHands('doppelkopf', summarize);
    expect(first).toMatchObject({ error: null, hands: [{ id, tries: [expect.any(Number)] }] });
    expect(store.has('doppelkopf.blaetter.v1')).toBe(false);

    up = false;
    const second = sample(300);
    expect(await saveHand(second)).toMatchObject({ where: 'gerät', error: 'Keine Verbindung zum Server.' });
    expect((await listHands('doppelkopf', summarize)).hands).toHaveLength(1);
    up = true;
    expect((await listHands('doppelkopf', summarize)).hands).toHaveLength(2);
    expect(store.has('doppelkopf.blaetter.v1')).toBe(false);
    await deleteHand(id);
    expect((await listHands('doppelkopf', summarize)).hands.map((h) => h.id)).toEqual([await handId(second)]);
    expect(summarize(await loadHand(await handId(second))).others).toHaveLength(3);
  });

  it('der Knopf nimmt ein Blatt wieder heraus; noch einmal speichern bringt es samt Versuchen zurück', async () => {
    const { addTry, anySaved, deleteHand, listHands, loadHand, removeHand, saveHand, savedId } = await import('../src/saved-hands-store');
    const game = sample();
    const id = await handId(game);
    const list = async () => (await listHands('doppelkopf', summarize)).hands;
    expect(anySaved()).toBe(false);
    await saveHand(game, 1000);
    await addTry(await loadHand(id), replay(game, 2).actions, 7);
    const before = await loadHand(id);
    expect(await savedId(game)).toBe(id);
    // Ohne Konto
    expect(await removeHand(id)).toBe(1);
    expect([await list(), await savedId(game), anySaved()]).toEqual([[], null, false]);
    await saveHand(game, 2000);
    expect(await loadHand(id)).toEqual(before);

    // Mit Konto
    const l = new League(openSqlite());
    const acc = await l.createAccount('Till');
    let up = true;
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      if (!up) throw new TypeError('offline');
      return l.respond(new Request('http://x', { method: 'POST', body: init.body as string }), /liga\/([a-z-]+)/.exec(url)![1]!);
    });
    store.set('doppelkopf.beta.v1', JSON.stringify({ server: 'https://dk.example', key: 'x', hashed: true }));
    store.set('doppelkopf.account.v1', JSON.stringify({ ...acc, server: 'https://dk.example' }));
    expect(await list()).toHaveLength(1);
    expect(store.has('doppelkopf.blaetter.v1')).toBe(false);
    expect(await savedId(game)).toBe(id);
    // Liegt es auf dem Server, geht es ohne Verbindung nicht, und nichts ändert sich.
    up = false;
    await expect(removeHand(id)).rejects.toThrow('Keine Verbindung zum Server.');
    expect(await savedId(game)).toBe(id);
    up = true;
    expect(await removeHand(id)).toBe(1);
    expect([await list(), await savedId(game)]).toEqual([[], null]);
    expect(await saveHand(game, 3000)).toMatchObject({ where: 'server' });
    expect(await loadHand(id)).toEqual(before);
    // Ohne Verbindung gespeichert: Es liegt nur auf dem Gerät und lässt sich dort auch gleich wieder entfernen.
    up = false;
    const other = sample(300);
    const { id: otherId } = await saveHand(other);
    expect(await removeHand(otherId)).toBe(0);
    expect(await savedId(other)).toBeNull();
    up = true;
    // Auf einem anderen Gerät schon gelöscht: Der Knopf stellt sich zurück.
    await l.handle('blatt-loeschen', { secret: acc.secret, id });
    expect(await removeHand(id)).toBe(0);
    expect(await savedId(game)).toBeNull();
    // In der Liste gelöscht ist wirklich gelöscht.
    await saveHand(game);
    await deleteHand(id);
    await saveHand(game);
    expect((await loadHand(id)).tries).toEqual([]);
  });
});
