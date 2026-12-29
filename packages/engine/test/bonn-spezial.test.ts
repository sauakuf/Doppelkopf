import { describe, expect, it } from 'vitest';
import {
  BOT_LEVELS,
  DEFAULT_RULES,
  type GameState,
  type Reservation,
  type RuleSet,
  type Seat,
  applyAction,
  bonnCard,
  botAction,
  createGame,
  createReport,
  createRng,
  dealHands,
  defaultConfig,
  knownParty,
  legalPlays,
  randomBotAction,
  replayReport,
  roundFacts,
  sampleDeals,
  scoreGame,
  tableRules,
} from '../src/index.js';
import { C, act, autoPlay, declareAll, handsWith, playId } from './helpers.js';

const RULES: RuleSet = { ...DEFAULT_RULES, bonnSpezial: true, maxSchwein: null, pflichtsolo: false };

/**
 * Sitz 0 kommt heraus. Re sind 0 und 1 (je eine Kreuz Dame). Sitz 2 hat die erste, Sitz 3 die zweite Pik Dame.
 */
const HANDS = handsWith({
  0: 'karo-9-1 karo-K-1 kreuz-D-1 herz-9-1 kreuz-9-1',
  1: 'karo-9-2 karo-K-2 kreuz-D-2 herz-9-2 kreuz-9-2',
  2: 'pik-D-1 herz-B-1 herz-B-2 herz-K-1',
  3: 'pik-D-2 karo-B-1 karo-B-2 herz-K-2',
});
const start = (rules: RuleSet = RULES, hands = HANDS, rs: Partial<Record<Seat, Reservation>> = {}) => declareAll(createGame(defaultConfig(3, rules), hands), rs);
const plays = (s: GameState, ids: string) => ids.split(' ').reduce(playId, s);

/** Stich 1: Sitz 2 gewinnt mit der ersten Pik Dame. Stich 2: Sitz 3 gewinnt mit der zweiten. */
const FIRST = 'karo-9-1 karo-9-2 pik-D-1 karo-B-1';
const SECOND = 'herz-B-1 pik-D-2 karo-K-1 karo-K-2';

describe('Bonn spezial: die zweite Pik Dame', () => {
  it('spielt allein als Re, sobald sie ihren Stich macht', () => {
    let s = plays(start(), FIRST);
    expect(s.bonn).toBeUndefined();
    expect(s.parties).toEqual(['re', 're', 'kontra', 'kontra']);
    s = plays(s, SECOND);
    expect(s.bonn).toEqual({ seat: 3, trick: 2 });
    expect(s.parties).toEqual(['kontra', 'kontra', 'kontra', 're']);
    // Das haben alle gesehen.
    expect(([0, 1, 2, 3] as Seat[]).map((x) => knownParty(s, 0, x))).toEqual(['kontra', 'kontra', 'kontra', 're']);
  });

  it('ändert nichts, wenn sie überstochen wird oder die Regel aus ist', () => {
    const beaten = plays(plays(start(), FIRST), 'herz-B-1 pik-D-2 kreuz-D-1 karo-K-2');
    expect(beaten.bonn).toBeUndefined();
    expect(beaten.parties).toEqual(['re', 're', 'kontra', 'kontra']);
    const off = plays(plays(start({ ...RULES, bonnSpezial: false }), FIRST), SECOND);
    expect(off.bonn).toBeUndefined();
    expect(off.parties).toEqual(['re', 're', 'kontra', 'kontra']);
  });

  it('ändert nichts, wenn beide im selben Stich liegen: Den macht die erste', () => {
    const s = plays(start(), 'karo-9-1 karo-9-2 pik-D-1 pik-D-2');
    expect(s.tricks[0]!.winner).toBe(2);
    expect(s.bonn).toBeUndefined();
  });

  it('spielt auch gegen ein fremdes Solo allein, der Solist gehört dann zu Kontra', () => {
    let s = start(RULES, HANDS, { 0: { type: 'solo', kind: 'normal' } });
    expect(s.parties).toEqual(['re', 'kontra', 'kontra', 'kontra']);
    s = plays(plays(s, FIRST), SECOND);
    expect(s.parties).toEqual(['kontra', 'kontra', 'kontra', 're']);
    s = autoPlay(s);
    expect(s.result!.scoring).toBe('solo');
    expect(s.result!.bonn).toEqual({ seat: 3, trick: 2 });
    const [a, b, c, d] = s.result!.scores;
    expect([b, c]).toEqual([a, a]);
    expect(d).toBe(-3 * a);
  });

  it('löst eine offene Hochzeit auf', () => {
    const hands = handsWith({ 0: 'karo-9-1 kreuz-D-1 kreuz-D-2 karo-K-1 herz-B-1 karo-K-2', 1: 'pik-D-1 pik-D-2 karo-9-2', 2: 'karo-B-1 karo-10-1', 3: 'karo-B-2 karo-10-2' });
    // Partner wird erst der erste Fehlstich: Zwei Trumpfstiche klären noch nichts.
    let s = start(RULES, hands, { 0: { type: 'hochzeit', finding: 'fehl' } });
    s = plays(s, 'karo-9-1 pik-D-1 karo-B-1 karo-B-2');
    s = plays(s, 'pik-D-2 karo-10-1 karo-10-2 karo-K-1');
    expect(s.parties).toEqual(['kontra', 're', 'kontra', 'kontra']);
    expect(s.contract).toMatchObject({ type: 'hochzeit', clarifiedAtTrick: 2, partner: null, dissolved: true });
    expect(autoPlay(s).result!.parties).toEqual(['kontra', 're', 'kontra', 'kontra']);
  });
});

describe('Bonn spezial: Ansagen', () => {
  it('wechseln mit ihrem Spieler die Partei, und je Partei zählt die höchste (Beispiel von till)', () => {
    let s = start();
    s = act(s, { type: 'announce', seat: 0, level: 're-kontra' });
    s = act(s, { type: 'announce', seat: 2, level: 're-kontra' });
    s = act(s, { type: 'announce', seat: 2, level: 'keine90' });
    s = plays(plays(s, FIRST), SECOND);
    expect(s.announcements.map((a) => [a.seat, a.party, a.saidAs])).toEqual([
      [0, 'kontra', 're'],
      [2, 'kontra', undefined],
      [2, 'kontra', undefined],
    ]);
    const r = autoPlay(s).result!;
    const keys = r.items.map((i) => i.key);
    expect(keys.filter((k) => k === 'kontra-angesagt')).toHaveLength(1);
    expect(keys).toContain('kontra-keine90');
    expect(keys.some((k) => k.startsWith('re-'))).toBe(false);
  });

  it('eine Absage, die für Re gemacht war, zählt für Kontra, und die der Pik Dame für Re', () => {
    let s = start();
    s = act(s, { type: 'announce', seat: 0, level: 'keine60' });
    s = act(s, { type: 'announce', seat: 3, level: 're-kontra' });
    s = plays(plays(s, FIRST), SECOND);
    expect(s.announcements.map((a) => [a.seat, a.party, a.saidAs])).toEqual([
      [0, 'kontra', 're'],
      [3, 're', 'kontra'],
    ]);
    const done = autoPlay(s);
    // Kontra braucht jetzt 181 Augen.
    expect(done.result!.winner === 'kontra').toBe(done.result!.eyes.kontra >= 181);
  });
});

describe('Bonn spezial: ganze Spiele', () => {
  it('jedes Spiel geht auf, lässt sich nachspielen und wird mit einem Alleinspieler als Solo gewertet', () => {
    let hits = 0;
    let solos = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const rng = createRng(seed);
      const rules = { ...DEFAULT_RULES, bonnSpezial: true, withNines: seed % 4 !== 0 };
      let s = createGame(defaultConfig((seed % 4) as Seat, rules), dealHands(seed, rules));
      while (s.phase !== 'finished') s = applyAction(s, randomBotAction(s, rng, { reservationRate: 0.25 })!);
      const r = s.result!;
      expect(r.scores.reduce((a, b) => a + b, 0)).toBe(0);
      if (r.scoring === 'kein-spiel') continue;
      expect(r.eyes.re + r.eyes.kontra).toBe(240);
      expect(replayReport(JSON.parse(JSON.stringify(createReport(s)))).result).toEqual(r);
      expect(scoreGame(s)).toEqual(r);
      // Gegenprobe direkt an den Stichen.
      const queens = s.tricks.flatMap((t) => t.plays.filter((p) => p.card.suit === 'pik' && p.card.rank === 'D').map((p) => ({ seat: p.seat, wins: t.winner === p.seat })));
      expect(!!r.bonn).toBe(queens[1]!.wins);
      if (!r.bonn) continue;
      hits++;
      if (s.contract!.type === 'solo') solos++;
      expect(r.bonn.seat).toBe(queens[1]!.seat);
      expect(r.parties.map((p, i) => (p === 're' ? i : -1)).filter((i) => i >= 0)).toEqual([r.bonn.seat]);
      expect(r.scoring).toBe('solo');
    }
    expect(hits).toBeGreaterThan(20);
    expect(solos).toBeGreaterThan(3);
  });

  it('alle Computerstufen spielen damit zu Ende', () => {
    for (const level of BOT_LEVELS.filter((l) => l !== 'random+')) {
      const rng = createRng(7);
      const quick = level === 'gott' || level === 'profi' ? 1 : 3;
      for (let seed = 1; seed <= quick; seed++) {
        let s = createGame(defaultConfig(0, RULES), dealHands(seed, RULES));
        while (s.phase !== 'finished') {
          const a = ([0, 1, 2, 3] as Seat[]).map((x) => botAction(s, x, level, rng)).find(Boolean)!;
          s = applyAction(s, a);
        }
        expect(s.result!.scores.reduce((a, b) => a + b, 0)).toBe(0);
      }
    }
  }, 60_000);
});

describe('Bonn spezial: Computer', () => {
  it('erkennen die Karte, mit der sie allein spielen würden, erst wenn die andere Pik Dame weg ist', () => {
    expect(bonnCard(start(), 3, C('pik-D-2'))).toBe(false);
    const s = plays(start(), FIRST);
    expect(bonnCard(s, 3, C('pik-D-2'))).toBe(true);
    expect(bonnCard(s, 3, C('karo-B-2'))).toBe(false);
  });

  it('Leicht spielt nicht aus Versehen allein, wenn es eine andere Karte gibt', () => {
    const s = plays(plays(start(), FIRST), 'herz-B-1');
    expect(s.turn).toBe(3);
    const a = botAction(s, 3, 'leicht')!;
    expect(a.type === 'play' && a.card).not.toBe('pik-D-2');
  });

  it('die Faustregeln lassen die zweite Pik Dame immer zur Wahl, nie als einzige Karte', () => {
    const s = plays(plays(start(), FIRST), 'herz-B-1');
    const kept = tableRules(s, 3, legalPlays(s));
    expect(kept.some((c) => c.suit === 'pik' && c.rank === 'D')).toBe(true);
    expect(kept.length).toBeGreaterThan(1);
  });

  it('verteilen nach dem Wechsel die Kreuz Damen nicht nach den neuen Parteien', () => {
    let s = start();
    s = act(s, { type: 'announce', seat: 0, level: 're-kontra' });
    s = plays(plays(s, FIRST), SECOND);
    const deals = sampleDeals(s, 3, 30, createRng(1));
    expect(deals.length).toBe(30);
    // Sitz 0 hat Re angesagt und hält noch eine Kreuz Dame, obwohl er jetzt Kontra ist.
    for (const d of deals) expect(d[0]!.some((c) => c.suit === 'kreuz' && c.rank === 'D')).toBe(true);
  });
});

describe('Bonn spezial: Erfolge rund um die zweite Pik Dame', () => {
  /** Kontra sind 2 und 3. Sitz 3 kommt mit der zweiten Pik Dame heraus, Sitz 2 legt als Letzter. */
  const round = (dulle: 0 | 2, known: boolean, last = 'karo-B-1') => {
    const hands = handsWith({
      0: `karo-9-1 karo-K-1 kreuz-D-1${dulle === 0 ? ' herz-10-1' : ''}`,
      1: 'karo-9-2 karo-K-2 kreuz-D-2',
      2: `pik-D-1 karo-B-1${dulle === 2 ? ' herz-10-1' : ''}`,
      3: 'herz-10-2 pik-D-2',
    });
    let s = start(RULES, hands);
    if (known) s = act(s, { type: 'announce', seat: 3, level: 're-kontra' });
    s = autoPlay(plays(plays(s, 'karo-9-1 karo-9-2 pik-D-1 herz-10-2'), `pik-D-2 karo-K-1 karo-K-2 ${last}`));
    const { seats } = roundFacts(createReport(s))!;
    const who = (key: 'letGo' | 'heldBack' | 'dodged') => seats.flatMap((x, i) => (x[key] ? [i] : []));
    return { letGo: who('letGo'), heldBack: who('heldBack'), dodged: who('dodged') };
  };

  it('ziehen lassen zählt nur für den Partner, der es wusste und überstechen konnte', () => {
    expect(round(2, true)).toEqual({ letGo: [2], heldBack: [], dodged: [] });
    // Partner noch unbekannt, nichts zum Überstechen (auch der Gegner mit der Dulle zählt nicht).
    expect(round(2, false)).toEqual({ letGo: [], heldBack: [], dodged: [] });
    expect(round(0, true)).toEqual({ letGo: [], heldBack: [], dodged: [] });
  });

  it('überstechen zählt nur beim bekannten Partner, der verpasste Stich immer', () => {
    expect(round(2, true, 'herz-10-1')).toEqual({ letGo: [], heldBack: [2], dodged: [3] });
    expect(round(2, false, 'herz-10-1')).toEqual({ letGo: [], heldBack: [], dodged: [3] });
  });

  it('Koalitionsbruch nur, wenn der Partner vorher etwas angesagt hat', () => {
    const broke = (caller: Seat, second = SECOND) => {
      const s = autoPlay(plays(plays(act(start(), { type: 'announce', seat: caller, level: 're-kontra' }), FIRST), second));
      return roundFacts(createReport(s))!.seats.flatMap((x, i) => (x.brokeAway ? [i] : []));
    };
    expect(broke(2)).toEqual([3]);
    expect(broke(0)).toEqual([]);
    expect(broke(3)).toEqual([]);
    expect(broke(2, 'herz-B-1 pik-D-2 kreuz-D-1 karo-K-2')).toEqual([]);
  });

  it('Von langer Hand geplant nur mit beiden Pik Damen und eigener Ansage davor', () => {
    const hands = handsWith({ 0: 'karo-9-1 karo-K-1 kreuz-D-1', 1: 'karo-9-2 karo-K-2 kreuz-D-2', 2: 'karo-B-1 karo-10-1', 3: 'pik-D-1 pik-D-2 karo-10-2' });
    const planned = (h: typeof hands, caller: Seat | null, ids: string[]) => {
      let s = start(RULES, h);
      if (caller !== null) s = act(s, { type: 'announce', seat: caller, level: 're-kontra' });
      s = autoPlay(ids.reduce(plays, s));
      expect(s.result!.bonn?.seat).toBe(3);
      return roundFacts(createReport(s))!.seats.flatMap((x, i) => (x.planned ? [i] : []));
    };
    const both = ['karo-9-1 karo-9-2 karo-B-1 pik-D-1', 'pik-D-2 karo-K-1 karo-K-2 karo-10-1'];
    expect(planned(hands, 3, both)).toEqual([3]);
    expect(planned(hands, null, both)).toEqual([]);
    expect(planned(hands, 2, both)).toEqual([]);
    expect(planned(HANDS, 3, [FIRST, SECOND])).toEqual([]);
  });

  it('Vorsätzlicher Betrug nur mit dem Fuchs des bisherigen Partners im eigenen Stich', () => {
    // Sitz 2 ist Partner von 3, Sitz 0 Gegner.
    const fraud = (foxAt: Seat, caller: Seat, when: 1 | 2) => {
      const low: Record<Seat, string[]> = { 0: ['karo-9-1', 'karo-K-1'], 1: ['karo-9-2', 'karo-K-2'], 2: ['karo-B-1', 'karo-10-1'], 3: ['pik-D-1', 'pik-D-2'] };
      low[foxAt][when - 1] = 'karo-A-1';
      const hands = handsWith({ 0: `${low[0].join(' ')} kreuz-D-1`, 1: `${low[1].join(' ')} kreuz-D-2`, 2: `${low[2].join(' ')} herz-9-1`, 3: `${low[3].join(' ')} karo-A-2` });
      let s = act(start(RULES, hands), { type: 'announce', seat: caller, level: 're-kontra' });
      s = plays(s, `${low[0][0]} ${low[1][0]} ${low[2][0]} ${low[3][0]}`);
      s = plays(s, `${low[3][1]} ${low[0][1]} ${low[1][1]} ${low[2][1]}`);
      expect(s.bonn?.seat).toBe(3);
      return roundFacts(createReport(autoPlay(s)))!.seats.flatMap((x, i) => (x.fraud ? [i] : []));
    };
    expect(fraud(2, 3, 1)).toEqual([3]);
    expect(fraud(2, 3, 2)).toEqual([3]);
    expect(fraud(0, 3, 1)).toEqual([]);
    expect(fraud(2, 2, 1)).toEqual([]);
  });

  it('Familienkrach zählt nach den Parteien zur Zeit des Stichs', () => {
    const hands = handsWith({ 0: 'herz-10-1 karo-9-1 kreuz-D-1 karo-10-1', 1: 'herz-10-2 kreuz-D-2 pik-D-1 karo-9-2', 2: 'karo-B-1 karo-K-1 herz-B-1', 3: 'karo-B-2 karo-K-2 pik-D-2' });
    const rules = { ...RULES, secondDulleBeatsFirst: true };
    const s = plays(start(rules, hands), 'herz-10-1 herz-10-2 karo-B-1 karo-B-2');
    const facts = (g: GameState) => roundFacts(createReport(g))!.seats.map((x) => x.partnerDulles);
    expect(s.tricks[0]!.winner).toBe(1);
    expect(facts(autoPlay(s))).toEqual([0, 1, 0, 0]);
    // Danach spielt Sitz 3 allein; 0 und 1 waren im ersten Stich trotzdem schon Partner.
    const later = plays(plays(s, 'pik-D-1 karo-K-1 karo-K-2 karo-9-1'), 'karo-9-2 herz-B-1 pik-D-2 karo-10-1');
    expect(later.bonn?.seat).toBe(3);
    expect(facts(autoPlay(later))).toEqual([0, 1, 0, 0]);
  });

  it('nichts davon zählt, wer vorher schon allein war oder ohne die Regel spielt', () => {
    const solo = start(RULES, HANDS, { 3: { type: 'solo', kind: 'normal' } });
    const lost = autoPlay(plays(plays(solo, FIRST), 'herz-B-1 pik-D-2 kreuz-D-1 karo-K-2'));
    const off = autoPlay(plays(plays(start({ ...RULES, bonnSpezial: false }), FIRST), 'herz-B-1 pik-D-2 kreuz-D-1 karo-K-2'));
    for (const s of [lost, off]) expect(roundFacts(createReport(s))!.seats.some((x) => x.letGo || x.heldBack || x.dodged)).toBe(false);
  });
});
