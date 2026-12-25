import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, type AnnouncementLevel, type GameState, type Seat, announcementWorth, applyAction, createGame, defaultConfig, reviewAnnouncements } from '../src/index.js';
import { autoPlay, declareAll, handsWith } from './helpers.js';

const RULES = { ...DEFAULT_RULES, pflichtsolo: false, maxSchwein: null };
const N = 100;
/** Re mit beiden Dullen, Kreuz Dame, Pik Damen und zwei Fehl-Assen. */
const STARK = 'kreuz-D-1 herz-10-1 herz-10-2 pik-D-1 pik-D-2 herz-D-1 herz-D-2 kreuz-B-1 kreuz-B-2 karo-A-1 kreuz-A-1 pik-A-1';
/** Re mit guten Aussichten, aber nicht genug für „keine 60“. */
const GUT = 'kreuz-D-1 herz-10-1 pik-D-1 herz-D-1 kreuz-B-1 pik-B-1 karo-A-1 karo-K-1 kreuz-A-1 pik-A-1 pik-9-1 herz-K-1';
/** Re mit fast nur Fehlkarten. */
const SCHWACH = 'kreuz-D-1 karo-9-1 karo-K-1 kreuz-9-1 kreuz-K-1 kreuz-10-1 pik-9-1 pik-K-1 pik-10-1 herz-9-1 herz-K-1 herz-9-2';

/** Sitz 0 bekommt `hand`, Sitz 2 die zweite Kreuz Dame; `say`: Ansagen vor der eigenen Karte im Stich (ab 1). */
function played(hand: string, say: { seat: Seat; trick: number; level: AnnouncementLevel }[] = []): GameState {
  let s = declareAll(createGame(defaultConfig(3, RULES), handsWith({ 0: hand, 2: 'kreuz-D-2' })));
  for (const { seat, trick, level } of say) {
    s = autoPlay(s, (g) => g.turn === seat && g.tricks.length === trick - 1);
    s = applyAction(s, { type: 'announce', seat, level });
  }
  return autoPlay(s);
}

describe('Spielanalyse: Ansagen (reviewAnnouncements)', () => {
  it('starke Hand ohne Ansage: der Meister hätte Re gesagt, im letzten erlaubten Moment', () => {
    const r = reviewAnnouncements(played(STARK), 0, N);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ kind: 'missed', trick: 2, level: 're-kontra', party: 're' });
    expect(r[0]!.chance).toBeGreaterThan(0.7);
  });

  it('zeigt auf den Stand vor der eigenen Karte', () => {
    const g = played(STARK);
    const [x] = reviewAnnouncements(g, 0, N);
    const plays = g.actions.filter((a) => a.type === 'play');
    expect(plays[x!.cardsBefore]).toMatchObject({ seat: 0 });
    expect(Math.floor(x!.cardsBefore / 4)).toBe(1);
  });

  it('selbst oder vom Partner angesagt: kein Hinweis', () => {
    expect(reviewAnnouncements(played(STARK, [{ seat: 0, trick: 1, level: 're-kontra' }]), 0, N)).toEqual([]);
    expect(reviewAnnouncements(played(STARK, [{ seat: 2, trick: 1, level: 're-kontra' }]), 0, N)).toEqual([]);
  });

  it('schwache Hand: Re war zu mutig, ohne Ansage kein Hinweis', () => {
    const [x, ...rest] = reviewAnnouncements(played(SCHWACH, [{ seat: 0, trick: 1, level: 're-kontra' }]), 0, N);
    expect(rest).toEqual([]);
    expect(x).toMatchObject({ kind: 'bold', trick: 1, level: 're-kontra' });
    expect(x!.chance).toBeLessThan(announcementWorth('re-kontra'));
    expect(reviewAnnouncements(played(SCHWACH), 0, N)).toEqual([]);
  });

  it('Re in Ordnung, die Absage danach zu mutig: nur sie wird genannt', () => {
    const g = played(GUT, [{ seat: 0, trick: 1, level: 're-kontra' }, { seat: 0, trick: 1, level: 'keine60' }]);
    expect(reviewAnnouncements(g, 0, N)).toMatchObject([{ kind: 'bold', level: 'keine60' }]);
  });

  it('rechnet nur mit dem eigenen Wissen: andere Verteilung der fremden Karten, gleicher Wert', () => {
    const say = [{ seat: 0 as Seat, trick: 1, level: 're-kontra' as const }];
    const other = (hands: Partial<Record<Seat, string>>) => {
      let s = declareAll(createGame(defaultConfig(3, RULES), handsWith({ 0: SCHWACH, ...hands })));
      s = applyAction(s, { type: 'announce', seat: 0, level: say[0]!.level });
      return reviewAnnouncements(autoPlay(s), 0, N)[0]!.chance;
    };
    expect(other({ 1: 'kreuz-D-2 herz-10-1 herz-10-2' })).toBe(other({ 3: 'kreuz-D-2 pik-D-1 pik-D-2' }));
  });
});
