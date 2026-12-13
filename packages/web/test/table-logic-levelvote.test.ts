import { describe, expect, it } from 'vitest';
import { applyLevelVote, levelTargets, newOnlineTable, withComputer } from '../src/table-logic';

describe('applyLevelVote', () => {
  it('stellt einen oder alle Computer um, aber keine Vertretung', () => {
    let t = newOnlineTable(['Till', 'Anna'], 1, 7, { levels: ['mittel', 'mittel'] });
    expect(levelTargets(t)).toEqual([2, 3]);
    t = withComputer(t, 1, true);
    expect(levelTargets(t)).toEqual([2, 3]);
    const one = applyLevelVote(t, 3, 'schwer');
    expect(one.session.players.map((p) => p.level)).toEqual([undefined, 'mittel', 'mittel', 'schwer']);
    const all = applyLevelVote(t, -1, 'leicht');
    expect(all.session.players.map((p) => p.level)).toEqual([undefined, 'mittel', 'leicht', 'leicht']);
    expect(applyLevelVote(t, 1, 'schwer')).toBe(t);
  });
});
