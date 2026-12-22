import { describe, expect, it } from 'vitest';
import { type GameState, type Seat, applyAction, cardId, ratedSession, rematchHands, simpleBotAction } from '@doppelkopf/engine';
import { HostCore } from '../src/net/host-core';
import { HostRoom } from '../src/net/room';
import { buffered } from '../src/net/transport';
import { restoreTable, serializeTable } from '../src/persist';
import { PRESETS, presetOf, rulesSummary, sanitizeRules, withRematch } from '../src/rules';
import { type Table, actorOf, advance, newOnlineTable, newTable, rematchAgreed, rematchPossible, wishRematch } from '../src/table-logic';

const rules = withRematch(PRESETS[0]!.rules, true);
const finish = (t: Table): Table => {
  let g: GameState = t.game;
  while (g.phase !== 'finished') g = applyAction(g, simpleBotAction(g, actorOf(g) as Seat)!);
  return { ...t, game: g };
};
/** Beendetes erstes Spiel, das kein Schmeißen war. */
const first = (make: (seed: number) => Table): Table => {
  for (let seed = 1; ; seed++) {
    const t = finish(make(seed));
    if (t.game.result!.scoring !== 'kein-spiel') return t;
  }
};
const handOf = (t: Table, p: number) => t.game.initialHands[t.next.seatPlayers.indexOf(p)]!.map(cardId).join();

describe('Hausregel Revanche', () => {
  it('ist in allen Vorlagen aus und bleibt beim Prüfen der Regeln erhalten', () => {
    for (const p of PRESETS) expect(p.rules.rematch).toBeUndefined();
    expect(sanitizeRules(JSON.parse(JSON.stringify(rules))).rematch).toBe(true);
    expect(presetOf(rules)).toBeNull();
    expect(presetOf(withRematch(rules, false))).toBe('haus');
    expect(rulesSummary(rules).join()).toContain('Revanche');
    const t = first((s) => newTable('Du', 4, s));
    expect(rematchPossible(t)).toBe(false);
    expect(wishRematch(t, 0, true)).toBe(t);
  });

  it('gibt dieselben Karten, jeder bekommt das Blatt seines rechten Nachbarn, und zählt als nächstes Spiel', () => {
    for (const seats of [4, 5]) {
      const t = first((s) => newTable('Du', 4, s, { rules, seats }));
      if (!t.next.seatPlayers.includes(0)) continue;
      const wished = wishRematch(t, 0, true);
      expect(rematchAgreed(wished)).toBe(true);
      const u = advance(wished, 99);
      expect(u.next.rematch).toBe(true);
      expect(u.session.rematch).toBeUndefined();
      expect(u.game.initialHands.map((h) => h.map(cardId).join()).sort()).toEqual(t.game.initialHands.map((h) => h.map(cardId).join()).sort());
      const before = t.next.seatPlayers;
      for (const p of u.next.seatPlayers) {
        const seat = before.indexOf(p);
        if (seat > 0) expect(handOf(u, p)).toBe(t.game.initialHands[seat - 1]!.map(cardId).join());
        else expect(handOf(u, p)).not.toBe(seat === 0 ? handOf(t, p) : '');
      }
      expect(restoreTable(serializeTable(u)).next.rematch).toBe(true);
      const v = advance(finish(u), 100);
      expect(v.session.games.map((g) => !!g.rematch)).toEqual([false, true]);
      expect(v.next.rematch).toBeUndefined();
      // Gegen Computer zählt die Runde nicht mehr für die Rangliste, unter Menschen schon.
      expect(ratedSession(v.session)).toBe(false);
      expect(ratedSession({ ...v.session, players: v.session.players.map((p) => ({ ...p, computer: false })) })).toBe(true);
    }
  });

  it('gibt derselbe noch einmal (Pflichtsolo), wandern die Blätter trotzdem', () => {
    expect(rematchHands(['a', 'b', 'c', 'd'], [1, 2, 3, 0], [1, 2, 3, 0])).toEqual(['d', 'a', 'b', 'c']);
    expect(rematchHands(['a', 'b', 'c', 'd'], [1, 2, 3, 0], [2, 3, 0, 1])).toEqual(['a', 'b', 'c', 'd']);
  });

  it('nicht nach dem letzten Spiel und nicht, wenn jemand aufhören möchte', () => {
    const t = first((s) => newTable('Du', 4, s, { rules }));
    expect(rematchPossible(t)).toBe(true);
    expect(rematchPossible({ ...t, session: { ...t.session, quitRequested: [true, false, false, false] } })).toBe(false);
    expect(rematchPossible({ ...t, session: { ...t.session, endAfterDeals: 1 } })).toBe(false);
  });

  it('online nur, wenn alle Mitspieler sie wollen', () => {
    const play = (annaToo: boolean) => {
      const room = new HostRoom('', {}, { remoteHost: true });
      const people = ['Till', 'Anna'].map((name) => {
        const toHost: ((m: unknown) => void)[] = [];
        room.attach(buffered({ send: () => {}, listen: (cb) => toHost.push(cb), onClose: () => {}, close: () => {} }));
        const send = (m: unknown) => toHost.forEach((f) => f(m));
        send({ t: 'hello', name, token: name });
        return send;
      });
      room.started = true;
      const t = first((s) => newOnlineTable(['Till', 'Anna'], 4, s, { rules }));
      const core = new HostCore(room, t, { set: () => 0, clear: () => {}, now: () => 0 });
      people[0]!({ t: 'rematch', game: 0, on: true });
      expect(core.table.session.rematch).toEqual([0]);
      expect(core.table.session.games).toHaveLength(0);
      people[1]!(annaToo ? { t: 'rematch', game: 0, on: true } : { t: 'ready', game: 0 });
      expect(core.table.session.games).toHaveLength(1);
      return core.table;
    };
    expect(play(true).next.rematch).toBe(true);
    expect(play(false).next.rematch).toBeUndefined();
  });
});
