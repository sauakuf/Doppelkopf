import { describe, expect, it } from 'vitest';
import { type GameState, type Seat, SEATS, applyAction, botAction, cardId } from '@doppelkopf/engine';
import { newOnlineTable } from '../src/useTable';
import { redactGame, viewFor } from '../src/net/redact';
import { HostRoom } from '../src/net/room';
import { buffered } from '../src/net/transport';
import type { ToClient } from '../src/net/protocol';

/** Spielt mit einfachen Computern weiter, bis `stop` zutrifft. */
function playUntil(g: GameState, stop: (g: GameState) => boolean): GameState {
  let s = g;
  for (let i = 0; i < 200 && !stop(s); i++) {
    const a = SEATS.map((x) => botAction(s, x, 'leicht', () => 0.5)).find(Boolean);
    if (!a) break;
    s = applyAction(s, a);
  }
  return s;
}

const ids = (g: GameState, s: number) => g.hands[s]!.map(cardId).join(',');

describe('Online: jeder sieht nur seine Karten', () => {
  it('fremde Hände, Anfangsblätter und Parteien sind verdeckt, die eigenen nicht', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const t = newOnlineTable(['Till', 'Anna'], 1, seed);
      const g = playUntil(t.game, (x) => x.phase === 'playing' && x.tricks.length >= 3);
      if (g.phase === 'finished') continue;
      const annaSeat = t.next.seatPlayers.indexOf(1) as Seat;
      const v = viewFor({ ...t, game: g }, 1).game;
      const json = JSON.stringify(v);
      for (const s of SEATS) {
        expect(v.hands[s]!.length).toBe(g.hands[s]!.length);
        if (s === annaSeat) {
          expect(ids(v, s)).toBe(ids(g, s));
          continue;
        }
        // Keine fremde Handkarte taucht als echte Karte auf (Platzhalter sind alle gleich).
        expect(new Set(v.hands[s]!.map(cardId)).size).toBeLessThanOrEqual(1);
        expect(new Set(v.initialHands[s]!.map(cardId)).size).toBeLessThanOrEqual(1);
      }
      expect(json.includes('"holder"')).toBe(v.schweine.length > 0);
      // Parteien nur, soweit am Tisch erkennbar (bei stiller Hochzeit kann der Schluss danebenliegen, wie am echten Tisch).
      if (g.contract?.type !== 'stille-hochzeit') for (const s of SEATS) if (v.parties[s] !== null) expect(v.parties[s]).toBe(g.parties[s]);
      if (g.contract?.type === 'stille-hochzeit' && g.contract.soloist !== annaSeat) expect(v.contract?.type).toBe('normal');
    }
  });

  it('nach Spielende ist alles offen', () => {
    const t = newOnlineTable(['Till', 'Anna'], 1, 3);
    const g = playUntil(t.game, (x) => x.phase === 'finished');
    expect(redactGame(g, 0)).toBe(g);
  });

  it('der Raum schickt jedem Gast seine eigene Sicht, auch nach dem Wiederkommen', () => {
    const t = newOnlineTable(['Till', 'Anna', 'Bert'], 1, 7);
    const room = new HostRoom('Till', { lobby() {}, act() {}, ready() {}, quit() {}, vote() {}, withdraw() {}, presence() {} });
    const got: Record<string, ToClient[]> = {};
    const join = (name: string) => {
      const subsA: ((m: unknown) => void)[] = [];
      const subsB: ((m: unknown) => void)[] = [];
      const host = buffered({ send: (m) => subsB.forEach((f) => f(m)), listen: (cb) => subsA.push(cb), onClose: () => {}, close: () => {} });
      const guest = buffered({ send: (m) => subsA.forEach((f) => f(m)), listen: (cb) => subsB.push(cb), onClose: () => {}, close: () => {} });
      got[name] = [];
      guest.onMessage((m) => got[name]!.push(m as ToClient));
      room.attach(host);
      guest.send({ t: 'hello', name, token: name });
    };
    join('Anna');
    join('Bert');
    room.started = true;
    room.sendState((p) => viewFor(t, p), [], []);
    const stateOf = (name: string) => got[name]!.filter((m) => m.t === 'state').at(-1) as Extract<ToClient, { t: 'state' }>;
    for (const [name, player] of [['Anna', 1], ['Bert', 2]] as const) {
      const seat = t.next.seatPlayers.indexOf(player);
      const view = stateOf(name).table.game;
      expect(ids(view, seat)).toBe(ids(t.game, seat));
      for (const s of SEATS) if (s !== seat) expect(ids(view, s)).not.toBe(ids(t.game, s));
    }
    join('Anna');
    const again = stateOf('Anna').table.game;
    const seat = t.next.seatPlayers.indexOf(1);
    expect(ids(again, seat)).toBe(ids(t.game, seat));
  });
});

describe('Tipp online: Rechnen auf dem verdeckten Spielstand', () => {
  it('„Schwer“ schlägt auf der verdeckten Sicht immer eine erlaubte Karte vor', () => {
    let checked = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const t = newOnlineTable(['Till', 'Anna'], 1, seed);
      let g = playUntil(t.game, (x) => x.phase === 'playing');
      for (let step = 0; step < 40 && g.phase === 'playing'; step++) {
        const seat = g.turn!;
        const view = redactGame(g, seat);
        const tip = botAction(view, seat, 'schwer', () => 0.3);
        if (tip?.type === 'play') {
          expect(() => applyAction(g, tip)).not.toThrow();
          checked++;
        }
        g = applyAction(g, botAction(g, seat, 'leicht', () => 0.5)!);
      }
    }
    expect(checked).toBeGreaterThan(100);
  }, 60000);
});
