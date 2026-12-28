import { describe, expect, it } from 'vitest';
import {
  type BotLevel,
  type GameState,
  type PartialTableSettings,
  type SessionState,
  addPlayer,
  applyAction,
  createGame,
  createRng,
  createSession,
  extendSession,
  dealHands,
  dealerOf,
  dealsToFullRound,
  ownShares,
  setStandIn,
  simpleBotAction,
  sittingOut,
  tableSize,
  nextGame,
  randomBotAction,
  recordGame,
  resolveTableSettings,
  totalDeals,
  endEarly,
  unbookedPart,
} from '../src/index.js';

/** Spielt eine ganze Runde mit Zufallsspielern. `soloRate` steuert, wie oft freiwillig Solo gemeldet wird. */
function playSession(names: string[], settings: PartialTableSettings, reservationRate = 0) {
  return playRest(createSession(names, resolveTableSettings({ ...settings, playerCount: names.length })), reservationRate);
}

function playRest(session: SessionState, reservationRate = 0) {
  const games: { forced: number | null; dealer: number; contract: string; seatPlayers: number[] }[] = [];
  let seed = 1;
  for (let next = nextGame(session); next; next = nextGame(session)) {
    const rng = createRng(seed);
    let g: GameState = createGame(next.config, dealHands(seed++, next.config.rules));
    while (g.phase !== 'finished') g = applyAction(g, randomBotAction(g, rng, { reservationRate })!);
    games.push({
      forced: next.config.forcedSoloist === null ? null : next.seatPlayers[next.config.forcedSoloist]!,
      dealer: session.dealer,
      contract: g.contract!.type,
      seatPlayers: next.seatPlayers,
    });
    session = recordGame(session, g, next);
    if (games.length > 500) throw new Error('Endlosschleife');
  }
  return { session, games };
}

describe('Spielrunde', () => {
  it('4 Spieler, 4 Runden: 16 Gaben, Geber wechselt reihum', () => {
    const { session, games } = playSession(['A', 'B', 'C', 'D'], { rounds: 4, rules: { pflichtsolo: false } });
    expect(totalDeals(session)).toBe(16);
    expect(session.finished).toBe(true);
    expect(session.dealsDone).toBe(16);
    const regular = games.filter((g) => g.contract !== 'geschmissen');
    expect(regular).toHaveLength(16);
    expect(regular.map((g) => g.dealer)).toEqual([0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3]);
    expect(session.totals.reduce((a, b) => a + b, 0)).toBe(0);
    expect(session.games.every((g) => g.report.meta.gameNumber !== undefined)).toBe(true);
  });

  it('5–7 Spieler: der Geber und ggf. seine rechten Nachbarn setzen aus', () => {
    const { session, games } = playSession(['A', 'B', 'C', 'D', 'E', 'F'], { rounds: 4, rules: { pflichtsolo: false } });
    expect(totalDeals(session)).toBe(24);
    const first = games[0]!;
    expect(first.dealer).toBe(0);
    expect(first.seatPlayers).toEqual([1, 2, 3, 4]); // 0 (Geber) und 5 setzen aus
    // Jeder spielt gleich oft
    const regular = games.filter((g) => g.contract !== 'geschmissen');
    const played = [0, 1, 2, 3, 4, 5].map((p) => regular.filter((g) => g.seatPlayers.includes(p)).length);
    expect(new Set(played).size).toBe(1);
    expect(session.totals.reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('1–3 Spieler werden mit Computergegnern aufgefüllt', () => {
    const session = createSession(['Till', 'Anna'], resolveTableSettings({ playerCount: 2 }));
    expect(session.players).toEqual([
      { name: 'Till', computer: false },
      { name: 'Anna', computer: false },
      { name: 'Computer 1', computer: true, level: 'mittel' },
      { name: 'Computer 2', computer: true, level: 'mittel' },
    ]);
    expect(totalDeals(session)).toBe(64);
  });

  it('Pflichtsolo mit Strafpunkten: wer keins gespielt hat, verliert Punkte', () => {
    const { session } = playSession(['A', 'B', 'C', 'D'], { rounds: 6 });
    const owing = session.owesPflichtsolo.flatMap((o, p) => (o ? [p] : []));
    expect(owing.length).toBeGreaterThan(0); // Zufallsspieler melden kein Solo
    // −1 je mitgespielter Runde, die drei anderen bekommen je ein Drittel
    for (const offender of owing) {
      expect(session.penalties).toContainEqual({ player: offender, points: -6, reason: 'pflichtsolo-fehlt' });
      for (const p of [0, 1, 2, 3].filter((x) => x !== offender)) {
        expect(session.penalties).toContainEqual({ player: p, points: 2, reason: 'anteil' });
      }
    }
    expect(session.totals.reduce((a, b) => a + b, 0)).toBeCloseTo(0);
  });

  it('Pflichtsoli angehängt: nach der letzten Runde reihum', () => {
    const { session, games } = playSession(['A', 'B', 'C', 'D', 'E'], { rounds: 4, rules: { pflichtsoloMode: 'angehaengt' } });
    expect(session.owesPflichtsolo.every((o) => !o)).toBe(true);
    const appended = games.slice(-5);
    expect(appended.map((g) => g.forced)).toEqual([1, 2, 3, 4, 0]); // reihum ab links vom Geber
    expect(appended.every((g) => g.contract === 'solo')).toBe(true);
    // Der Vorgeführte sitzt auf Vorhand
    expect(appended.every((g) => g.seatPlayers[0] === g.forced)).toBe(true);
    expect(games.slice(0, -5).every((g) => g.forced === null)).toBe(true);
    expect(session.penalties).toEqual([]);
  });

  it('Vorführung: in den letzten Runden reihum verpflichtet', () => {
    const { session, games } = playSession(['A', 'B', 'C', 'D'], { rounds: 4, rules: { pflichtsoloMode: 'vorfuehrung' } });
    expect(session.owesPflichtsolo.every((o) => !o)).toBe(true);
    const forced = games.filter((g) => g.forced !== null);
    expect(forced).toHaveLength(4);
    // Vorführungen beginnen erst, wenn offene Pflichtsoli = verbleibende Gaben
    const firstForced = games.findIndex((g) => g.forced !== null);
    expect(games.slice(0, firstForced).filter((g) => g.contract !== 'geschmissen').length).toBe(12);
  });

  it('Nach Schmeißen gibt derselbe Spieler neu', () => {
    const { games } = playSession(['A', 'B', 'C', 'D'], { rounds: 8, rules: { pflichtsolo: false } }, 0.6);
    const i = games.findIndex((g) => g.contract === 'geschmissen');
    expect(i).toBeGreaterThanOrEqual(0);
    expect(games[i + 1]!.dealer).toBe(games[i]!.dealer);
  });
});

describe('Mehr als vier am Tisch', () => {
  it('Computer füllen bis zur gewünschten Größe auf, Menschen zählen mindestens', () => {
    const one = createSession(['Till'], resolveTableSettings({ playerCount: 1, rounds: 4 }), { seats: 7 });
    expect(one.players.filter((p) => p.computer)).toHaveLength(6);
    expect([tableSize(1), tableSize(5), tableSize(5, 4), tableSize(2, 99), tableSize(1, NaN)]).toEqual([4, 5, 5, 7, 4]);
  });

  it('zu sechst setzen der Geber und sein rechter Nachbar aus; die Computer zählen nur ihre eigenen Spiele', () => {
    const s = createSession(['Till'], resolveTableSettings({ playerCount: 1, rounds: 4 }), { seats: 6, firstDealer: 0 });
    const next = nextGame(s)!;
    expect(next.seatPlayers).toEqual([1, 2, 3, 4]);
    expect(dealerOf(6, next.seatPlayers)).toBe(0);
    expect(sittingOut(6, next.seatPlayers)).toEqual([0, 5]);
    // 24 Gaben, jeder spielt 16 davon mit.
    expect(next.config.totalDeals).toBe(16);
    expect(next.config.dealsLeft).toBe(15);
  });

  it('wer aussetzt, wird nicht als vertreten gezählt', () => {
    let s = setStandIn(createSession(['A', 'B', 'C', 'D', 'E'], resolveTableSettings({ playerCount: 5, rounds: 4 }), { firstDealer: 0 }), 0, true);
    const next = nextGame(s)!;
    let g = createGame(next.config, dealHands(5, next.config.rules));
    while (g.phase !== 'finished') g = applyAction(g, simpleBotAction(g, (g.phase === 'armut-geben' && g.contract?.type === 'armut' ? g.contract.poor : g.phase === 'armut-rueckgabe' && g.contract?.type === 'armut' ? g.contract.partner! : g.turn!))!);
    s = recordGame(s, g, next);
    expect(g.result!.scoring).not.toBe('kein-spiel');
    expect(s.standInGames).toEqual([0, 0, 0, 0, 0]);
    expect(ownShares(s)).toEqual([1, 1, 1, 1, 1]);
  });
});

describe('Doch weiterspielen', () => {
  const names = ['A', 'B', 'C', 'D'];
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

  it('hängt Runden an: Geber und Punktestand laufen weiter, gewertet werden nur die neuen Spiele', () => {
    const first = playSession(names, { rounds: 4, rules: { pflichtsolo: false } }).session;
    const more = extendSession(first, 2);
    expect(more.finished).toBe(false);
    expect(totalDeals(more)).toBe(24);
    expect(more.totals).toEqual(first.totals);
    const { session, games } = playRest(more);
    expect(session.finished).toBe(true);
    expect(session.dealsDone).toBe(24);
    expect(games[0]!.dealer).toBe(first.dealer);
    const part = unbookedPart(session);
    expect(part.games).toHaveLength(session.games.length - first.games.length);
    expect(part.totals.map((t, p) => t + first.totals[p]!)).toEqual(session.totals);
    // Ein zweites Mal verlängern zählt wieder nur den neuen Teil.
    const third = playRest(extendSession(session, 1)).session;
    expect(unbookedPart(third).games).toHaveLength(third.games.length - session.games.length);
  });

  it('Pflichtsolo-Strafpunkte fallen beim Weiterspielen nicht ein zweites Mal an', () => {
    const rules = { pflichtsolo: true, pflichtsoloMode: 'strafpunkte' as const };
    const first = playSession(names, { rounds: 4, rules }).session;
    expect(first.penalties.length).toBeGreaterThan(0);
    const { session } = playRest(extendSession(first, 1));
    expect(session.penalties).toEqual(first.penalties);
    expect(unbookedPart(session).penalties).toEqual([]);
    expect(sum(session.totals)).toBeCloseTo(0, 1);
  });

  it('nach vorzeitigem Ende wird die angebrochene Runde zu Ende gespielt', () => {
    const start = createSession(names, resolveTableSettings({ playerCount: 4, rounds: 4, rules: { pflichtsolo: false } }));
    const stopped = endEarly({ ...start, dealsDone: 5, dealer: 1 }, 'sofort', false);
    expect(stopped.finished).toBe(true);
    const more = extendSession(stopped, 1);
    expect(more.endedEarly).toBe(false);
    expect(totalDeals(more) - more.dealsDone).toBe(7);
    expect(nextGame(more)).not.toBeNull();
  });

  it('geht nur nach dem Rundenende', () => {
    expect(() => extendSession(createSession(names, resolveTableSettings({ playerCount: 4 })), 4)).toThrow();
  });
});

describe('Am laufenden Tisch kommt jemand dazu', () => {
  const NAMES = ['A', 'B', 'C', 'D'];
  const ohneSolo = (rounds: number) => ({ ...resolveTableSettings({ playerCount: 4, rounds }), rules: { ...resolveTableSettings({ playerCount: 4, rounds }).rules, pflichtsolo: false } });
  /** Nur die Reihenfolge der Geber, ohne Karten. */
  const deal = (s: SessionState): SessionState => ({ ...s, dealsDone: s.dealsDone + 1, dealer: (s.dealer + 1) % s.players.length });

  it('jede Runde bleibt vollständig: Wer noch dran war, gibt in ihr, sonst erst in der nächsten', () => {
    for (const firstDealer of [0, 1, 2, 3])
      for (let at = 0; at < 12; at++) {
        let s = createSession(NAMES, ohneSolo(3), { firstDealer });
        const dealers: number[] = [];
        while (s.dealsDone < totalDeals(s)) {
          if (s.dealsDone === at && s.players.length === 4) s = addPlayer(s, 'E');
          dealers.push(s.dealer);
          s = deal(s);
        }
        // Die anderen geben genau dreimal, danach ist wieder der erste Geber dran (außer, der Neue käme dazwischen).
        for (const p of [0, 1, 2, 3]) expect(dealers.filter((d) => d === p)).toHaveLength(3);
        expect(dealers.filter((d) => d === 4)).toHaveLength(3 - s.joined![4]!.missed!);
        expect(dealsToFullRound(s)).toBe(0);
      }
  });

  it('beginnt bei 0 ohne Pflichtsolo; vorzeitiges Ende und Weiterspielen rechnen in vollen Runden', () => {
    let s = deal(createSession(NAMES, resolveTableSettings({ playerCount: 4, rounds: 2 }), { firstDealer: 0 }));
    s = addPlayer(s, 'E');
    expect(s.totals).toEqual([0, 0, 0, 0, 0]);
    expect(s.owesPflichtsolo).toEqual([true, true, true, true, false]);
    expect(totalDeals(s)).toBe(10);
    expect(endEarly(s, 'volle-runden', true).endAfterDeals).toBe(5);
    expect(() => addPlayer(addPlayer(addPlayer(s, 'F'), 'G'), 'H')).toThrow();
  });
});

describe('Wer kennt alle Karten?', () => {
  const seesCards = (levels: BotLevel[]) => {
    const next = nextGame(createSession(['Till'], resolveTableSettings({ playerCount: 1, rounds: 4 }), { levels }))!;
    return next.config.seesCards && next.seatPlayers.map((p, seat) => [p, next.config.seesCards![seat]]).sort().map(([, sees]) => sees);
  };

  it('steht nur in der Spielkonfiguration, wenn ein Halbgott mitspielt', () => {
    expect(seesCards(['gott', 'schwer', 'gott'])).toEqual([false, true, false, true]);
    expect(seesCards(['schwer', 'profi', 'mittel'])).toBeUndefined();
  });
});
