import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BOT_NAMES } from '../src/bot-names';
import { type Seat, applyAction, simpleBotAction } from '@doppelkopf/engine';
import { actorOf, advance, newTable, playOn, quitAlone } from '../src/useTable';
import { archiveRound, loadArchive, loadStats, loadTable, saveTable } from '../src/persist';
import { dealInfo, leadSeatOf, nameOf, posOf } from '../src/table-info';
import { PRESETS } from '../src/rules';

/** Einfacher Ersatz für localStorage im Testlauf (Node). */
class MemoryStorage {
  data = new Map<string, string>();
  full = false;
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (this.full) throw new Error('QuotaExceededError');
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
  clear() {
    this.data.clear();
  }
}

let store: MemoryStorage;
beforeEach(() => {
  store = new MemoryStorage();
  (globalThis as { localStorage?: unknown }).localStorage = store;
});
afterEach(() => {
  delete (globalThis as { localStorage?: unknown }).localStorage;
});

function finishGame(t: ReturnType<typeof newTable>) {
  let g = t.game;
  while (g.phase !== 'finished') g = applyAction(g, simpleBotAction(g, actorOf(g) as Seat)!);
  return { ...t, game: g };
}

describe('Speichern im Browser', () => {
  it('speichert und lädt den Tisch samt gewählter Regeln', () => {
    const rules = { ...PRESETS[2]!.rules };
    let t = newTable('Du', 4, 8, { rules, levels: ['schwer', 'leicht', 'random'] });
    t = advance(finishGame(t), 9);
    saveTable(t);
    const back = loadTable()!;
    expect(back.session.settings.rules).toEqual(rules);
    expect(back.session.players.map((p) => p.level)).toEqual([undefined, 'schwer', 'leicht', 'random']);
    expect(back.game.initialHands).toEqual(t.game.initialHands);
    expect(back.session.games).toHaveLength(1);
  });

  it('kaputter oder fremder Spielstand: neu anfangen statt abstürzen', () => {
    expect(loadTable()).toBeNull();
    store.setItem('doppelkopf.table.v1', '{kein json');
    expect(loadTable()).toBeNull();
    store.setItem('doppelkopf.table.v1', JSON.stringify({ version: 2 }));
    expect(loadTable()).toBeNull();
    // Aktionsliste passt nicht zum Blatt
    const t = newTable('Du', 4, 1);
    saveTable(t);
    const saved = JSON.parse(store.getItem('doppelkopf.table.v1')!);
    saved.actions = [{ type: 'play', seat: 0, card: 'kreuz-A-1' }];
    store.setItem('doppelkopf.table.v1', JSON.stringify(saved));
    expect(loadTable()).toBeNull();
  });

  it('voller Speicher: Spiel läuft ohne Speichern weiter', () => {
    store.full = true;
    expect(() => saveTable(newTable('Du', 4, 2))).not.toThrow();
    expect(loadTable()).toBeNull();
  });

  it('Archiv: neueste Runde zuerst, höchstens 100 Einträge, mit deinen Spielen', () => {
    const t = advance(finishGame(newTable('Du', 4, 3)), 4);
    for (let i = 0; i < 102; i++) archiveRound({ ...t.session, endedEarly: i === 101 });
    const a = loadArchive();
    expect(a).toHaveLength(100);
    expect(a[0]!.me).toHaveLength(1);
    expect(a[0]!.me![0]!.points).toBe(t.session.totals[0]);
    expect(a[0]!.endedEarly).toBe(true);
    expect(a[0]!.games).toBe(1);
    expect(a[0]!.players[0]!.name).toBe('Du');
  });

  it('Statistik aller Runden: wird beim Archivieren aufsummiert, kaputte Daten werden ignoriert', () => {
    const t = advance(finishGame(newTable('Du', 4, 3)), 4);
    archiveRound(t.session);
    archiveRound(t.session);
    const du = loadStats().find((p) => p.name === 'Du')!;
    const games = Object.values(du.modes).reduce((a, m) => a + m.games, 0);
    expect(games).toBe(2 * t.session.games.filter((g) => g.report.result.scoring !== 'kein-spiel').length);
    localStorage.setItem('doppelkopf.stats.v1', '{"kaputt":1}');
    expect(loadStats()).toEqual([]);
  });
});

describe('Tischanzeige', () => {
  it('Geber und Aufspieler, auch für das nächste Spiel', () => {
    const t = newTable('Du', 4, 0);
    const info = dealInfo(t);
    expect(info.now).toMatch(/gibs?t, .* raus\.$/);
    expect(info.next).toMatch(/raus\.$/);
    expect(leadSeatOf(t.game)).toBe(0);
    const done = finishGame(t);
    expect(dealInfo(done).next).toMatch(/raus\.$/);
  });

  it('Positionen und Namen aus Sicht des Menschen', () => {
    const t = newTable('Du', 4, 5);
    expect(posOf(t.human, t.human)).toBe(0);
    expect(nameOf(t, t.human)).toBe('Du');
    const left = ((t.human + 1) % 4) as Seat;
    expect(posOf(left, t.human)).toBe(1);
    expect(BOT_NAMES).toContain(nameOf(t, left));
  });
});

describe('Doch weiterspielen', () => {
  it('archiviert nach der Verlängerung nur die neuen Spiele, der Punktestand läuft durch', () => {
    const first = quitAlone(finishGame(newTable('Du', 4, 23)), 'sofort');
    archiveRound(first.session);
    let t = playOn(first, 1, 5);
    expect(t.session.finished).toBe(false);
    expect(t.game.phase).not.toBe('finished');
    expect(t.session.totals).toEqual(first.session.totals);
    // Auch nach dem Neuladen bekannt.
    saveTable(t);
    expect(loadTable()!.session).toEqual(t.session);
    for (let i = 0; i < 40 && !t.session.finished; i++) t = advance(finishGame(t), 30 + i);
    archiveRound(t.session);
    const [second, one] = loadArchive();
    expect(one!.games + second!.games).toBe(t.session.games.length);
    expect(second!.players.map((p, i) => p.total + one!.players[i]!.total)).toEqual(t.session.totals);
  });

  it('gilt nur am Rundenende, mit erlaubter Anzahl und nicht für nachgespielte Spiele', () => {
    const open = newTable('Du', 4, 23);
    expect(playOn(open, 4)).toBe(open);
    const done = quitAlone(finishGame(open), 'sofort');
    for (const n of [0, 1.5, 17]) expect(playOn(done, n)).toBe(done);
    const replay = { ...done, session: { ...done.session, replay: true } };
    expect(playOn(replay, 4)).toBe(replay);
  });
});
