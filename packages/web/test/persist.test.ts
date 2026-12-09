import { describe, expect, it } from 'vitest';
import { type GameState, type Seat, applyAction, simpleBotAction } from '@doppelkopf/engine';
import { type Table, actorOf, advance, newTable, quitAlone, resolveVote, setBotLevel, toggleQuit, withdrawVote } from '../src/useTable';
import { addRoundToBook, archiveEntry, restoreTable, serializeTable } from '../src/persist';
import { REMINDER_SOUNDS } from '../src/notify';
import { sanitizePrefs } from '../src/prefs';

const step = (g: GameState) => applyAction(g, simpleBotAction(g, actorOf(g) as Seat)!);
function playOut(t: Table, maxSteps = 1000): Table {
  let g = t.game;
  for (let i = 0; i < maxSteps && g.phase !== 'finished'; i++) g = step(g);
  return { ...t, game: g };
}

describe('Spielstand speichern', () => {
  it('stellt ein laufendes Spiel aus Aktionsliste exakt wieder her', () => {
    let t = newTable('Du', 4, 5);
    let g = t.game;
    for (let i = 0; i < 20; i++) g = step(g);
    t = { ...t, game: g };
    const saved = JSON.parse(JSON.stringify(serializeTable(t)));
    expect(saved.actions).toHaveLength(20);
    const back = restoreTable(saved);
    expect(back.game).toEqual(t.game);
    expect(back.session).toEqual(t.session);
    expect(back.human).toBe(t.human);
  });

  it('funktioniert auch nach mehreren Spielen und mit offener Abstimmung', () => {
    let t = advance(playOut(newTable('Du', 4, 9)), 1);
    t = toggleQuit(playOut(t));
    t = advance(t, 2);
    expect(t.pendingVote).toBe(true);
    const back = restoreTable(JSON.parse(JSON.stringify(serializeTable(t))));
    expect(back.pendingVote).toBe(true);
    expect(back.session.games).toHaveLength(2);
  });

  it('lehnt fremde Versionen ab', () => {
    expect(() => restoreTable({ version: 2 } as never)).toThrow();
  });
});

describe('Rangliste auf dem Gerät', () => {
  it('führt dich als „Du“ und die Computer nach Stärke, mit einem Verlaufspunkt je Spiel', () => {
    let t = playOut(newTable('Du', 4, 9));
    for (let i = 0; i < 3; i++) t = playOut(advance(t, 10 + i));
    const s = advance(t, 20).session;
    const played = s.games.filter((g) => g.report.result.scoring !== 'kein-spiel').length;
    const book = addRoundToBook({ ratings: {}, history: {} }, s, new Date('2026-12-09T12:00:00Z'));
    expect(book.history['Du']).toHaveLength(played);
    expect(Object.keys(book.ratings)).toContain('Du');
    expect(Object.keys(book.ratings).some((k) => /^Computer 1 \(/.test(k))).toBe(true);
    // Zweite Runde baut auf der ersten auf.
    const again = addRoundToBook(book, s);
    expect(again.history['Du']).toHaveLength(2 * played);
    expect(again.history['Du']![played]!.r).not.toBe(120);
  });
});

describe('Spielstärke in der laufenden Runde', () => {
  it('ändert nur Computer', () => {
    const t = newTable('Du', 4, 26);
    expect(setBotLevel(t, 0, 'schwer')).toBe(t);
    const u = setBotLevel(t, 2, 'schwer');
    expect(u.session.players[2]!.level).toBe('schwer');
    expect(u.session.players[1]!.level).toBe(t.session.players[1]!.level);
  });
});

describe('Aufhören an der Oberfläche', () => {
  it('allein mit Computern: nach dem Spiel sofort Schluss, ohne Abstimmung', () => {
    const t = quitAlone(playOut(newTable('Du', 4, 23)), 'sofort');
    expect(t.pendingVote).toBeFalsy();
    expect(t.session.finished).toBe(true);
    expect(t.session.games).toHaveLength(1);
  });

  it('allein mit Computern: mitten im Spiel endet die Runde nach diesem Spiel', () => {
    let t = newTable('Du', 4, 24);
    t = quitAlone(t, 'sofort');
    expect(t.session.finished).toBe(false);
    t = advance(playOut(t), 1);
    expect(t.pendingVote).toBeFalsy();
    expect(t.session.finished).toBe(true);
    expect(t.session.games).toHaveLength(1);
  });

  it('allein mit Computern: volle Runden zählen das laufende Spiel mit', () => {
    let t = quitAlone(newTable('Du', 4, 25), 'volle-runden');
    expect(t.session.endAfterDeals).toBe(4);
    for (let i = 0; i < 20 && !t.session.finished; i++) t = advance(playOut(t), 30 + i);
    expect(t.session.finished).toBe(true);
    expect(t.session.dealsDone).toBe(4);
  });

  it('ohne Wunsch keine Abstimmung, mit Wunsch vor dem Geben', () => {
    let t = playOut(newTable('Du', 4, 21));
    expect(advance(t, 1).pendingVote).toBeFalsy();
    t = toggleQuit(t);
    const voting = advance(t, 1);
    expect(voting.pendingVote).toBe(true);
    expect(voting.game).toBe(t.game); // es wird noch nicht gegeben
    expect(advance(voting, 2)).toBe(voting); // Weiter geht erst nach der Abstimmung
  });

  it('sofort: Runde endet und wird archiviert', () => {
    const t = resolveVote(advance(toggleQuit(playOut(newTable('Du', 4, 22))), 1), ['sofort']);
    expect(t.session.finished).toBe(true);
    expect(t.pendingVote).toBe(false);
    const a = archiveEntry(t.session, new Date('2026-12-06T12:00:00Z'));
    expect(a).toMatchObject({ games: 1, endedEarly: true, endedAt: '2026-12-06T12:00:00.000Z' });
    expect(a.players[0]!.name).toBe('Du');
  });

  it('volle Runden: es geht weiter, bis jeder gleich oft gegeben hat', () => {
    let t = resolveVote(advance(toggleQuit(playOut(newTable('Du', 4, 23))), 1), ['volle-runden'], 2);
    expect(t.session.finished).toBe(false);
    expect(t.session.endAfterDeals).toBe(4);
    for (let i = 0; i < 10 && !t.session.finished; i++) t = advance(playOut(t), 100 + i);
    expect(t.session.finished).toBe(true);
    expect(t.session.dealsDone).toBe(4);
  });

  it('Wunsch zurücknehmen: weiter ohne Abstimmung', () => {
    const t = withdrawVote(advance(toggleQuit(playOut(newTable('Du', 4, 24))), 1), 3);
    expect(t.pendingVote).toBeFalsy();
    expect(t.session.finished).toBe(false);
    expect(t.game.phase).not.toBe('finished');
    expect(t.session.quitRequested).toEqual([false, false, false, false]);
  });
});

describe('Erinnerungssignale', () => {
  it('zehn verschiedene, gespeicherte Wahl wird geprüft', () => {
    expect(REMINDER_SOUNDS).toHaveLength(14);
    expect(new Set(REMINDER_SOUNDS.map((s) => s.id)).size).toBe(14);
    expect(sanitizePrefs({ reminderSound: 'kuckuck' }).reminderSound).toBe('kuckuck');
    expect(sanitizePrefs({ reminderSound: 'gibtsnicht' }).reminderSound).toBe('gong');
  });
});
