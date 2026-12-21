import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { type GameState, type Seat, applyAction, dealerOf, nextGame, recordGame, sessionStats, simpleBotAction, sittingOut } from '@doppelkopf/engine';
import { actorOf, advance, attentionOf, isWatching, newOnlineTable, newTable, readyNeeded, type Table } from '../src/table-logic';
import { dealInfo, myPlayer, sittersOf } from '../src/table-info';
import { trickSummary } from '../src/a11y';
import { archiveEntry, restoreTable, serializeTable } from '../src/persist';
import { roundReportCsv, roundReportText } from '../src/round-report';
import { formatLegacy, parseLegacy, sessionToLegacy } from '../src/legacy-report';
import { SecretTable, type SocketLike } from '../src/net/secret-table';
import type { ToClient } from '../src/net/protocol';
import { Final, LastReport, Result } from '../src/components/Results';
import { Scores } from '../src/components/Scores';
import { SitOutInfo, Watching } from '../src/components/Seats';
import { DEFAULT_PREFS } from '../src/prefs';
import { PrefsCtx } from '../src/prefs-context';

const html = (el: React.ReactElement) => renderToStaticMarkup(<PrefsCtx.Provider value={DEFAULT_PREFS}>{el}</PrefsCtx.Provider>);

function playOut(t: Table): Table {
  let g: GameState = t.game;
  while (g.phase !== 'finished') g = applyAction(g, simpleBotAction(g, actorOf(g) as Seat)!);
  return { ...t, game: g };
}

describe('Mehr als vier am Tisch', () => {
  it.each([5, 6, 7])('zu %i: reihum wird ausgesetzt, jeder gleich oft', (seats) => {
    let t = newTable('Du', 4, 3, { seats });
    expect(t.session.players).toHaveLength(seats);
    expect(new Set(t.session.players.map((p) => p.name)).size).toBe(seats);
    const out = t.session.players.map(() => 0);
    let seed = 1;
    while (!t.session.finished) {
      const sitters = sittersOf(t);
      expect(sitters).toHaveLength(seats - 4);
      // Der Geber setzt immer aus, und wer aussetzt, sieht nur zu.
      expect(sitters[0]).toBe(t.session.dealer);
      expect(dealerOf(seats, t.next.seatPlayers)).toBe(t.session.dealer);
      expect(isWatching(t)).toBe(sitters.includes(0));
      expect(myPlayer(t)).toBe(0);
      const done = playOut(t);
      // Nur gewertete Gaben schieben den Geber weiter.
      const after = recordGame(t.session, done.game, t.next);
      if (after.dealsDone > t.session.dealsDone) sitters.forEach((p) => out[p]!++);
      sitters.forEach((p) => expect(after.finished ? 0 : after.totals[p]! - t.session.totals[p]!).toBe(0));
      t = advance(done, seed++);
    }
    expect(new Set(out).size).toBe(1);
    expect(out[0]).toBe(4 * (seats - 4));
    // Berichte und Archiv kommen mit allen Teilnehmern zurecht.
    expect(archiveEntry(t.session).players).toHaveLength(seats);
    expect(roundReportText(t.session)).toContain(t.session.players[seats - 1]!.name);
    expect(roundReportCsv(t.session).split('\n')[0]!.split(';')).toHaveLength(5 + seats);
    expect(parseLegacy(formatLegacy(sessionToLegacy(t.session))).players).toHaveLength(seats);
    expect(html(<Final table={t} onRestart={() => {}} />)).toContain(t.session.players[seats - 1]!.name);
    sessionStats(t.session);
  });

  it('wer aussetzt, sieht Tisch, Abrechnung und Bericht ohne eigene Hand', () => {
    let seed = 1;
    let t = newTable('Du', 4, seed, { seats: 5 });
    while (!isWatching(t)) t = newTable('Du', 4, ++seed, { seats: 5 });
    expect(dealInfo(t).now).toMatch(/^Du gibst, .* kommt raus\. Setzt aus: Du\.$/);
    expect(html(<SitOutInfo table={t} />)).toContain('Du (gibst)');
    const view = html(<Watching table={t} active={false} onSkip={() => {}} />);
    expect(view).toContain('Du gibst und setzt dieses Spiel aus.');
    expect(view).toContain('vorspulen');
    expect(trickSummary(t)).not.toContain('Du bist dran');
    expect(html(<Scores table={t} myParty={null} />)).toContain('setzt aus');
    // Spielstand mitten im Zuschauen übersteht das Speichern.
    expect(isWatching(restoreTable(JSON.parse(JSON.stringify(serializeTable(t)))))).toBe(true);
    let done = playOut(t);
    while (done.game.tricks.length === 0) done = playOut(advance(done, ++seed));
    const watched = isWatching(done);
    const res = html(<Result table={done} onNext={() => {}} />);
    if (watched) {
      expect(res).toContain('Du hast ausgesetzt');
      expect(res).not.toContain('Was hätte ich besser spielen können?');
    }
    const next = advance(done, 5);
    expect(html(<LastReport table={next} onClose={() => {}} />)).toContain('Alle Stiche ansehen');
    expect(html(<Scores table={next} myParty={null} />)).toContain('ausgesetzt');
  });

  it('vier am Tisch: niemand setzt aus', () => {
    const t = newTable('Du', 4, 3);
    expect(sittersOf(t)).toEqual([]);
    expect(dealInfo(t).now).not.toContain('aus:');
    expect(html(<SitOutInfo table={t} />)).toBe('');
    expect(sittingOut(4, nextGame(t.session)!.seatPlayers)).toEqual([]);
  });

  it('auf „Weiter“ wartet der Tisch nur bei denen, die mitgespielt haben', () => {
    const t = playOut(newOnlineTable(['A', 'B', 'C', 'D', 'E'], 1, 3));
    const [sitter] = sittersOf(t);
    const all = [0, 1, 2, 3, 4];
    expect(readyNeeded(t, all)).toEqual(all.filter((p) => p !== sitter));
    expect(attentionOf(t, [], []).has(sitter!)).toBe(false);
    // Haben nur Computer gespielt, entscheiden die Zuschauer.
    expect(readyNeeded(t, [sitter!])).toEqual([sitter]);
  });
});

/** Uhr, deren Wecker der Test selbst auslöst. */
function fakeClock() {
  let now = 0;
  const timers: { fn: () => void; at: number }[] = [];
  return {
    clock: { set: (fn: () => void, ms: number) => timers.push({ fn, at: now + ms }), clear: () => {}, now: () => now },
    flush() {
      while (timers.length) {
        timers.sort((a, b) => a.at - b.at);
        const t = timers.shift()!;
        now = Math.max(now, t.at);
        t.fn();
      }
    },
  };
}

function socket() {
  const toServer: ((t: string) => void)[] = [];
  const got: ToClient[] = [];
  const ws: SocketLike = {
    send: (t) => {
      const m = JSON.parse(t) as { data?: ToClient };
      if (m.data) got.push(m.data);
    },
    close: () => {},
    onMessage: (cb) => toServer.push(cb),
    onClose: () => {},
  };
  return { ws, send: (data: unknown) => toServer.forEach((f) => f(JSON.stringify({ data }))), last: () => got.filter((m) => m.t === 'state').at(-1) as Extract<ToClient, { t: 'state' }> };
}

describe('Server-Tisch mit fünf Menschen und einem Computer', () => {
  it('spielt eine Runde; wer aussetzt, sieht keine fremde Karte und kann nicht ziehen', () => {
    const { clock, flush } = fakeClock();
    const table = new SecretTable(clock);
    const people = ['Till', 'Anna', 'Ben', 'Cleo', 'Dirk'].map((name) => {
      const s = socket();
      table.connect(s.ws);
      s.send({ t: 'hello', name, token: name });
      return s;
    });
    people[0]!.send({ t: 'start', seats: 6, rounds: 1, level: 'leicht', tips: [4], winChance: [4] });
    const core = table.core!;
    expect(core.table.session.players.map((p) => p.computer)).toEqual([false, false, false, false, false, true]);
    expect(core.table.session.settings.rules.tipsPlayers).toEqual([4]);
    for (let i = 0; i < 2000 && !core.table.session.finished; i++) {
      const t = core.table;
      const sitters = sittersOf(t).filter((p) => p < 5);
      if (t.game.phase !== 'finished') {
        for (const p of sitters) {
          const v = people[p]!.last().table;
          const shown = new Set(v.game.hands.flat().map((c) => `${c.suit}${c.rank}${c.copy}`));
          expect(shown.size).toBeLessThanOrEqual(1);
          expect(v.game.schweine.length).toBeLessThanOrEqual(t.game.schweine.length);
        }
      } else {
        // Nur wer mitgespielt hat, muss „Weiter“ drücken.
        const n = t.session.games.length;
        t.next.seatPlayers.filter((p) => p < 5).forEach((p) => people[p]!.send({ t: 'ready', game: n }));
        expect(core.table.session.games.length).toBe(n + 1);
        continue;
      }
      const seat = actorOf(t.game)!;
      const p = t.next.seatPlayers[seat]!;
      if (p >= 5) {
        flush();
        continue;
      }
      const action = simpleBotAction(t.game, seat)!;
      const before = core.table.game;
      people[sitters[0] ?? p]!.send({ t: 'act', action });
      if (sitters.length) {
        expect(core.table.game).toBe(before);
        people[p]!.send({ t: 'act', action });
      }
      expect(core.table.game).not.toBe(before);
    }
    expect(core.table.session.finished).toBe(true);
    expect(core.table.session.dealsDone).toBe(6);
    expect(core.table.session.totals).toHaveLength(6);
  }, 30_000);
});
