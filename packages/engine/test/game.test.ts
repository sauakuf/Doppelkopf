import { describe, expect, it } from 'vitest';
import {
  DDV_RULES,
  IllegalActionError,
  createGame,
  defaultConfig,
  dealHands,
  legalAnnouncements,
  simpleBotAction,
  type GameConfig,
  type GameState,
  type RuleSet,
} from '../src/index.js';
import { act, autoPlay, declareAll, handsWith, playId } from './helpers.js';

const cfg = (over: Partial<GameConfig> = {}): GameConfig => ({ ...defaultConfig(0, DDV_RULES), ...over });

describe('Spielstart und Kartenspiel', () => {
  it('Geben ist per Seed reproduzierbar', () => {
    expect(dealHands(42)).toEqual(dealHands(42));
    expect(dealHands(42)).not.toEqual(dealHands(43));
    expect(dealHands(1).flat()).toHaveLength(48);
  });

  it('lehnt unvollständige Hände ab', () => {
    const hands = dealHands(1);
    hands[0]![0] = hands[1]![0]!;
    expect(() => createGame(cfg(), hands)).toThrow(IllegalActionError);
  });

  it('Vorbehaltsabfrage beginnt links vom Geber, Vorhand spielt aus', () => {
    let s = createGame(cfg({ dealer: 2 }), handsWith({ 0: 'kreuz-D-1', 1: 'kreuz-D-2' }));
    expect(s.turn).toBe(3);
    expect(() => act(s, { type: 'declare', seat: 0, reservation: { type: 'gesund' } })).toThrow(/nicht an der Reihe/);
    s = declareAll(s);
    expect(s.contract).toEqual({ type: 'normal' });
    expect(s.parties).toEqual(['re', 're', 'kontra', 'kontra']);
    expect(s.turn).toBe(3);
  });

  it('erzwingt Zugreihenfolge, Kartenbesitz und Bedienpflicht', () => {
    let s = declareAll(
      createGame(cfg(), handsWith({ 1: 'pik-A-1', 2: 'pik-9-1 karo-9-1', 0: 'kreuz-D-1', 3: 'kreuz-D-2' })),
    );
    expect(() => act(s, { type: 'play', seat: 2, card: 'pik-9-1' })).toThrow(/nicht an der Reihe/);
    expect(() => playId(s, 'pik-9-1')).toThrow(/nicht/);
    s = playId(s, 'pik-A-1');
    expect(() => playId(s, 'karo-9-1')).toThrow(/Bedienpflicht/);
    s = playId(s, 'pik-9-1');
    expect(s.turn).toBe(3);
  });

  it('Stichgewinner spielt aus, nach 12 Stichen ist das Spiel beendet', () => {
    const s = autoPlay(declareAll(createGame(cfg(), dealHands(7))));
    expect(s.phase).toBe('finished');
    expect(s.tricks).toHaveLength(12);
    for (let i = 1; i < 12; i++) expect(s.tricks[i]!.leader).toBe(s.tricks[i - 1]!.winner);
    expect(s.result!.eyes.re + s.result!.eyes.kontra).toBe(240);
  });
});

describe('Vorbehalte', () => {
  const hands = () => handsWith({ 2: 'kreuz-D-1 kreuz-D-2' });

  it('Pflichtsolo vor Lustsolo vor Hochzeit (TSR 4.1.5)', () => {
    const owes: GameConfig['owesPflichtsolo'] = [true, false, true, true];
    const s = declareAll(createGame(cfg({ owesPflichtsolo: owes }), hands()), {
      1: { type: 'solo', kind: 'fleischlos' },
      2: { type: 'hochzeit' },
      3: { type: 'solo', kind: 'damen' },
    });
    expect(s.contract).toEqual({ type: 'solo', soloist: 3, kind: 'damen', pflicht: true, vorgefuehrt: false });
    expect(s.turn).toBe(3); // Pflichtsolist spielt aus
    expect(s.parties).toEqual(['kontra', 'kontra', 'kontra', 're']);
  });

  it('Lustsolo schlägt Hochzeit, Vorhand spielt aus', () => {
    const s = declareAll(createGame(cfg({ owesPflichtsolo: [true, false, true, true] }), hands()), {
      1: { type: 'solo', kind: 'buben' },
      2: { type: 'hochzeit' },
    });
    expect(s.contract).toMatchObject({ type: 'solo', soloist: 1, pflicht: false });
    expect(s.turn).toBe(1);
  });

  it('Bei gleichem Rang gewinnt der weiter vorn Sitzende', () => {
    const s = declareAll(createGame(cfg({ dealer: 1 }), hands()), {
      0: { type: 'solo', kind: 'herz' },
      3: { type: 'solo', kind: 'kreuz' },
    });
    // Reihenfolge ab Geber 1: 2, 3, 0, 1 → Sitz 3 vor Sitz 0
    expect(s.contract).toMatchObject({ type: 'solo', soloist: 3, kind: 'kreuz' });
  });

  it('Hochzeit nur mit beiden Kreuz Damen', () => {
    const s = createGame(cfg(), hands());
    expect(() => act(s, { type: 'declare', seat: 1, reservation: { type: 'hochzeit' } })).toThrow(/Kreuz Damen/);
  });

  it('Beide Kreuz Damen ohne Vorbehalt ergeben eine stille Hochzeit', () => {
    const s = declareAll(createGame(cfg(), hands()));
    expect(s.contract).toEqual({ type: 'stille-hochzeit', soloist: 2 });
    expect(s.parties).toEqual(['kontra', 'kontra', 're', 'kontra']);
    const done = autoPlay(s);
    expect(done.result!.scoring).toBe('solo');
  });

  it('Vorführung: keine Abfrage, nur der Vorgeführte wählt ein Solo', () => {
    const s = createGame(cfg({ forcedSoloist: 3 }), hands());
    expect(s.turn).toBe(3);
    expect(() => act(s, { type: 'declare', seat: 3, reservation: { type: 'gesund' } })).toThrow(/Solo/);
    const p = act(s, { type: 'declare', seat: 3, reservation: { type: 'solo', kind: 'karo' } });
    expect(p.contract).toEqual({ type: 'solo', soloist: 3, kind: 'karo', pflicht: true, vorgefuehrt: true });
    expect(p.turn).toBe(3);
  });
});

describe('Hochzeit', () => {
  // Geber 0, Hochzeiter ist Vorhand (Sitz 1).
  const hochzeit = (hands: ReturnType<typeof handsWith>) =>
    declareAll(createGame(cfg(), hands), { 1: { type: 'hochzeit' } });

  it('Wer als Erster einen Stich macht, wird Partner', () => {
    let s = hochzeit(handsWith({ 1: 'kreuz-D-1 kreuz-D-2 karo-9-1', 2: 'herz-10-1' }));
    expect(s.parties).toEqual([null, 're', null, null]);
    expect(legalAnnouncements(s, 1)).toEqual([]);
    s = playId(s, 'karo-9-1');
    s = playId(s, 'herz-10-1');
    s = autoPlay(s, (x) => x.tricks.length === 1);
    expect(s.contract).toEqual({ type: 'hochzeit', hochzeiter: 1, clarifiedAtTrick: 1, partner: 2, finding: 'erster' });
    expect(s.parties).toEqual(['kontra', 're', 're', 'kontra']);
    expect(legalAnnouncements(s, 0)).toContain('re-kontra');
    expect(autoPlay(s).result!.scoring).toBe('normal');
  });

  it('Hausregel: Auch ein Findungsstich im ersten Stich verschiebt die Ansagefristen', () => {
    const found = (rules: Partial<RuleSet>) => {
      const c = cfg();
      let s = declareAll(createGame({ ...c, rules: { ...c.rules, ...rules } }, handsWith({ 1: 'kreuz-D-1 kreuz-D-2 karo-9-1', 2: 'herz-10-1' })), { 1: { type: 'hochzeit' } });
      s = playId(playId(s, 'karo-9-1'), 'herz-10-1');
      s = autoPlay(s, (x) => x.tricks.length === 1);
      expect(s.contract).toMatchObject({ clarifiedAtTrick: 1, partner: 2 });
      return s;
    };
    const atCards = (s: GameState, n: number) => legalAnnouncements(autoPlay(s, (x) => x.hands[1]!.length === n), 1);
    const all = ['re-kontra', 'keine90', 'keine60', 'keine30', 'schwarz'];
    const normal = found({});
    expect(atCards(normal, 11)).toEqual(all);
    expect(atCards(normal, 10)).toEqual([]);
    const house = found({ hochzeitShiftsFromFirst: true });
    expect(atCards(house, 10)).toEqual(all);
    expect(atCards(house, 9)).toEqual([]);
    // Eine Ansage mit 10 Karten ist damit rechtzeitig und keine Erwiderung.
    const ten = autoPlay(house, (x) => x.hands[1]!.length === 10);
    const said = act(ten, { type: 'announce', seat: 1, level: 're-kontra' });
    expect(said.announcements[0]).toMatchObject({ handSize: 10, reply: false });
    // Die Absagen verschieben sich mit: „keine 90“ geht noch mit 9 Karten.
    expect(atCards(said, 9)).toContain('keine90');
    expect(atCards(said, 8)).toEqual([]);
  });

  it('Hausregel: Klärt sich die Hochzeit erst im dritten Stich, verschieben sich die Fristen um 3 Karten', () => {
    const c = cfg();
    let s = declareAll(createGame({ ...c, rules: { ...c.rules, hochzeitShiftsFromFirst: true } }, handsWith({ 1: 'herz-10-1 herz-10-2 kreuz-D-1 kreuz-D-2' })), { 1: { type: 'hochzeit' } });
    for (const id of ['herz-10-1', 'herz-10-2', 'kreuz-D-1']) s = autoPlay(playId(s, id), (x) => x.currentTrick!.plays.length === 0);
    expect(s.contract).toMatchObject({ clarifiedAtTrick: 3 });
    expect(legalAnnouncements(autoPlay(s, (x) => x.hands[1]!.length === 8), 1)).toContain('re-kontra');
    expect(legalAnnouncements(autoPlay(s, (x) => x.hands[1]!.length === 7), 1)).toEqual([]);
  });

  it('Ohne Partner nach drei Stichen spielt der Hochzeiter allein (wie Solo)', () => {
    let s = hochzeit(handsWith({ 1: 'herz-10-1 herz-10-2 kreuz-D-1 kreuz-D-2' }));
    for (const id of ['herz-10-1', 'herz-10-2', 'kreuz-D-1']) {
      s = playId(s, id);
      s = autoPlay(s, (x) => x.currentTrick!.plays.length === 0);
    }
    expect(s.contract).toEqual({ type: 'hochzeit', hochzeiter: 1, clarifiedAtTrick: 3, partner: null, finding: 'erster' });
    expect(s.parties).toEqual(['kontra', 're', 'kontra', 'kontra']);
    // Fristen verringern sich um 2: die Erstansage ist mit 9 Karten noch möglich, mit 8 nicht mehr.
    expect(s.hands[1]).toHaveLength(9);
    expect(legalAnnouncements(s, 1)).toEqual(['re-kontra', 'keine90', 'keine60', 'keine30', 'schwarz']);
    const later = autoPlay(s, (x) => x.hands[1]!.length === 8);
    expect(legalAnnouncements(later, 1)).toEqual([]);
    const done = autoPlay(s);
    expect(done.result!.scoring).toBe('solo');
    expect(done.result!.scores[1]).toBe(-3 * done.result!.scores[0]);
  });
});

describe('An- und Absagen (TSR 6)', () => {
  // Geber 0: Re = Sitze 1 und 3.
  const start = () => declareAll(createGame(cfg(), handsWith({ 1: 'kreuz-D-1', 3: 'kreuz-D-2' })));
  const finishTrick = (s: ReturnType<typeof start>) => autoPlay(s, (x) => x.currentTrick!.plays.length === 0);
  const playTricks = (s: ReturnType<typeof start>, n: number) => {
    for (let i = 0; i < n; i++) s = finishTrick(playId(s, legalFirst(s)));
    return s;
  };
  const legalFirst = (s: ReturnType<typeof start>) => {
    const auto = autoPlay(s, (x) => x.actions.length > s.actions.length);
    const last = auto.actions[auto.actions.length - 1]!;
    return last.type === 'play' ? last.card : '';
  };

  it('Erstansage bis 11 Karten, nicht mehr mit 10', () => {
    let s = playTricks(start(), 1);
    expect(s.hands[1]).toHaveLength(11);
    s = act(s, { type: 'announce', seat: 1, level: 're-kontra' });
    expect(s.announcements[0]).toMatchObject({ party: 're', level: 're-kontra', handSize: 11, reply: false });
    s = playTricks(s, 1);
    expect(() => act(s, { type: 'announce', seat: 1, level: 're-kontra' })).toThrow(/bereits/);
  });

  it('Kontra als Erwiderung eine Karte später, danach keine Absage', () => {
    let s = act(start(), { type: 'announce', seat: 3, level: 're-kontra' });
    s = playTricks(s, 2);
    expect(s.hands[0]).toHaveLength(10);
    expect(legalAnnouncements(s, 0)).toEqual(['re-kontra']);
    s = act(s, { type: 'announce', seat: 0, level: 're-kontra' });
    expect(s.announcements[1]).toMatchObject({ party: 'kontra', reply: true });
    expect(() => act(s, { type: 'announce', seat: 2, level: 'keine90' })).toThrow(/Erwiderung/);
    // Re darf mit 10 Karten noch "keine 90" absagen
    expect(legalAnnouncements(s, 1)).toEqual(['keine90', 'keine60', 'keine30', 'schwarz']);
  });

  it('Ohne gegnerische Ansage ist eine späte Erstansage unzulässig', () => {
    const s = playTricks(start(), 2);
    expect(legalAnnouncements(s, 0)).toEqual([]);
    expect(() => act(s, { type: 'announce', seat: 0, level: 're-kontra' })).toThrow(/Frist/);
  });

  it('Absagefristen: Re bis 11, keine 90 bis 10, keine 60 bis 9, keine 30 bis 8, schwarz bis 7 Karten', () => {
    let s = playTricks(start(), 2);
    expect(legalAnnouncements(s, 1)).toEqual([]); // 10 Karten ohne Erstansage: zu spät
    s = playTricks(start(), 1);
    expect(legalAnnouncements(s, 1)).toEqual(['re-kontra', 'keine90', 'keine60', 'keine30', 'schwarz']);
    s = act(s, { type: 'announce', seat: 1, level: 're-kontra' });
    const steps = [
      { cards: 10, legal: ['keine90', 'keine60', 'keine30', 'schwarz'], say: 'keine90' },
      { cards: 9, legal: ['keine60', 'keine30', 'schwarz'], say: 'keine60' },
      { cards: 8, legal: ['keine30', 'schwarz'], say: 'keine30' },
      { cards: 7, legal: ['schwarz'], say: null },
      { cards: 6, legal: [], say: null },
    ] as const;
    for (const step of steps) {
      s = playTricks(s, 1);
      expect(s.hands[1]).toHaveLength(step.cards);
      expect(legalAnnouncements(s, 1)).toEqual(step.legal);
      if (step.say) s = act(s, { type: 'announce', seat: 1, level: step.say });
    }
  });

  it('Ohne vorherige Absage ist keine 60 mit 9 Karten zu spät', () => {
    let s = act(start(), { type: 'announce', seat: 1, level: 're-kontra' });
    s = playTricks(s, 3);
    expect(s.hands[1]).toHaveLength(9);
    expect(legalAnnouncements(s, 1)).toEqual([]);
  });

  it('Übersprungene Stufen zählen, wiederholte Ansagen sind unzulässig', () => {
    let s = act(start(), { type: 'announce', seat: 1, level: 'keine60' });
    expect(legalAnnouncements(s, 3)).toEqual(['keine30', 'schwarz']);
    expect(() => act(s, { type: 'announce', seat: 3, level: 'keine90' })).toThrow(/bereits/);
    s = autoPlay(s);
    const keys = s.result!.items.filter((i) => i.key.startsWith('re-')).map((i) => i.key);
    if (s.result!.winner) expect(keys).toEqual(['re-angesagt', 're-keine90', 're-keine60']);
  });

  it('Keine Ansagen vor Spielbeginn', () => {
    const s = createGame(cfg(), handsWith({ 1: 'kreuz-D-1', 3: 'kreuz-D-2' }));
    expect(() => act(s, { type: 'announce', seat: 1, level: 're-kontra' })).toThrow(/während des Spiels/);
  });
});

describe('Hochzeit: Findungsvarianten', () => {
  // Geber 0, Hochzeiter Sitz 1 (Vorhand). Stich 1: Trumpf, Sitz 2 gewinnt mit Herz 10.
  const hands = () =>
    handsWith({ 1: 'kreuz-D-1 kreuz-D-2 karo-9-1', 2: 'herz-10-1' });
  const start = (finding?: 'erster' | 'fehl' | 'trumpf') =>
    declareAll(createGame(cfg(), hands()), { 1: { type: 'hochzeit', finding } });
  const firstTrick = (s: ReturnType<typeof start>) => {
    s = playId(s, 'karo-9-1');
    s = playId(s, 'herz-10-1');
    return autoPlay(s, (x) => x.tricks.length === 1);
  };
  it('merkt sich die Variante, Standard ist der erste fremde Stich', () => {
    expect(start().contract).toMatchObject({ type: 'hochzeit', finding: 'erster' });
    expect(start('fehl').contract).toMatchObject({ type: 'hochzeit', finding: 'fehl' });
  });
  it('Fehlstich: ein fremder Trumpfstich klärt nichts', () => {
    const s = firstTrick(start('fehl'));
    expect(s.contract).toMatchObject({ clarifiedAtTrick: null, partner: null });
  });
  it('Trumpfstich: der erste fremde Trumpfstich klärt', () => {
    const s = firstTrick(start('trumpf'));
    expect(s.contract).toMatchObject({ clarifiedAtTrick: 1, partner: 2 });
  });
  it('lehnt unbekannte Varianten ab', () => {
    expect(() => start('quatsch' as never)).toThrow();
  });
});

describe('Hochzeit: Der Findungsstich wird erst gefragt, wenn sie gespielt wird', () => {
  const hands = () => handsWith({ 1: 'kreuz-D-1 kreuz-D-2 karo-9-1', 2: 'herz-10-1' });
  const ask = { type: 'hochzeit', ask: true } as const;

  it('höchster Vorbehalt: Nach der Abfrage wählt der Hochzeiter, dann geht es los', () => {
    let s = declareAll(createGame(cfg(), hands()), { 1: ask });
    expect(s).toMatchObject({ phase: 'hochzeit-stich', turn: 1, contract: { type: 'hochzeit', hochzeiter: 1, finding: null } });
    expect(() => act(s, { type: 'hochzeit-finding', seat: 2, finding: 'fehl' })).toThrow();
    expect(() => act(s, { type: 'hochzeit-finding', seat: 1, finding: 'quatsch' as never })).toThrow();
    expect(() => playId(s, 'karo-9-1')).toThrow();
    expect(simpleBotAction(s, 1)).toEqual({ type: 'hochzeit-finding', seat: 1, finding: 'erster' });
    expect(simpleBotAction(s, 2)).toBeNull();
    s = act(s, { type: 'hochzeit-finding', seat: 1, finding: 'fehl' });
    expect(s).toMatchObject({ phase: 'playing', turn: 1, contract: { type: 'hochzeit', finding: 'fehl' }, parties: [null, 're', null, null] });
  });

  it('überstimmt: Es wird nicht gefragt', () => {
    const s = declareAll(createGame(cfg(), hands()), { 1: ask, 3: { type: 'solo', kind: 'damen' } });
    expect(s).toMatchObject({ phase: 'playing', contract: { type: 'solo', soloist: 3 } });
    expect(() => act(s, { type: 'hochzeit-finding', seat: 1, finding: 'fehl' })).toThrow();
  });
});
