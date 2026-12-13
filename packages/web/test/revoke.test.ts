import { describe, expect, it } from 'vitest';
import { type GameState, type Seat, applyAction, cardId, legalPlays, playSuit, trumpScheme } from '@doppelkopf/engine';
import { type Table, actorOf, botAccusationOf, newTable } from '../src/useTable';
import { redactGame } from '../src/net/redact';
import { PRESETS, presetOf, rulesSummary, sanitizeRules, withRevoke } from '../src/rules';

/** Sucht eine Stelle, an der der Mensch falsch bedienen kann, und tut es. Spielt sonst erlaubt. */
function revokeOnce(t: Table): GameState {
  let g = t.game;
  for (let i = 0; i < 200 && g.phase !== 'finished'; i++) {
    const seat = actorOf(g)!;
    if (g.phase !== 'playing') {
      g = applyAction(g, { type: 'declare', seat, reservation: { type: 'gesund' } });
      continue;
    }
    const legal = legalPlays(g).map(cardId);
    const wrong = seat === t.human && !g.revokes?.length ? g.hands[seat]!.find((c) => !legal.includes(cardId(c))) : undefined;
    g = applyAction(g, { type: 'play', seat, card: wrong ? cardId(wrong) : legal[0]! });
  }
  return g;
}

describe('Falsch bedienen an der Oberfläche', () => {
  const rules = withRevoke(PRESETS[0]!.rules, true);

  it('Regel bleibt beim Speichern erhalten, ohne Regel ändert sich nichts an den Vorlagen', () => {
    expect(sanitizeRules(rules).revoke).toBe(true);
    expect(sanitizeRules(withRevoke(rules, true, 'ddv')).revokePenalty).toBe('ddv');
    expect('revoke' in sanitizeRules(PRESETS[0]!.rules)).toBe(false);
    expect(presetOf(withRevoke(rules, false))).toBe(PRESETS[0]!.id);
    expect(presetOf(rules)).toBeNull();
    expect(rulesSummary(rules).join(' ')).toContain('Falsch bedienen erlaubt');
  });

  it('Mitspieler sehen nicht, wer falsch bedient hat; Schwer ruft, sobald es beweisbar ist', () => {
    let found = false;
    for (let seed = 1; seed < 40 && !found; seed++) {
      const t = newTable('Du', 4, seed, { rules, levels: ['schwer', 'schwer', 'schwer'] });
      const g = revokeOnce(t);
      if (!g.revokes?.length) continue;
      found = true;
      expect(redactGame({ ...g, phase: 'playing' }, 1 as Seat).revokes).toEqual([]);
      // Am Spielende ist jedes Falschbedienen beweisbar.
      const a = botAccusationOf({ ...t, game: g });
      expect(a).toMatchObject({ type: 'accuse', accused: t.human });
      const after = applyAction(g, a!);
      expect(after.result!.aborted).toBe(true);
      expect(after.result!.scores[t.human]).toBeLessThan(0);
      expect(after.result!.scores.reduce((x, y) => x + y, 0)).toBe(0);
      // Der Ruf passt zur gelegten Karte: falsche Farbe zum Ausspiel.
      expect(after.accusations![0]!.trick).toBe(g.revokes[0]!.trick);
      const trick = after.tricks[after.accusations![0]!.trick! - 1]!;
      const scheme = trumpScheme(after);
      expect(playSuit(trick.plays.find((p) => p.seat === t.human)!.card, scheme)).not.toBe(playSuit(trick.plays[0]!.card, scheme));
    }
    expect(found).toBe(true);
  });

  it('Leicht ruft nie', () => {
    const t = newTable('Du', 4, 3, { rules, levels: ['leicht', 'leicht', 'leicht'] });
    const g = revokeOnce(t);
    expect(botAccusationOf({ ...t, game: g })).toBeNull();
  });
});
