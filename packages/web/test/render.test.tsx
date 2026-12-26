import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { type PlayerStats, type Seat, STAT_MODES, applyAction, emptyModeStats, simpleBotAction } from '@doppelkopf/engine';
import App from '../src/App';
import { actorOf, newTable, type Table } from '../src/useTable';
import { saveTable } from '../src/persist';
import { DEFAULT_PREFS } from '../src/prefs';
import { PrefsCtx } from '../src/prefs-context';
import { Setup } from '../src/components/Setup';
import { Settings } from '../src/components/Settings';
import { RulesEditor } from '../src/components/RulesEditor';
import { Final, Result } from '../src/components/Results';
import { Scores } from '../src/components/Scores';
import { PRESETS } from '../src/rules';
import { Tutorial } from '../src/components/Tutorial';
import { StatsView } from '../src/components/StatsView';
import { HistoryView } from '../src/components/HistoryView';
import { COMPANIONS, loadCompanion, saveCompanion } from '../src/companions';

/** Rauchtests: jede Ansicht lässt sich in typischen Zuständen ohne Fehler aufbauen. */
class MemoryStorage {
  data = new Map<string, string>();
  getItem = (k: string) => this.data.get(k) ?? null;
  setItem = (k: string, v: string) => void this.data.set(k, v);
  removeItem = (k: string) => void this.data.delete(k);
  clear = () => this.data.clear();
}
beforeEach(() => {
  (globalThis as { localStorage?: unknown }).localStorage = new MemoryStorage();
});
afterEach(() => {
  delete (globalThis as { localStorage?: unknown }).localStorage;
});

const html = (el: React.ReactElement) => renderToStaticMarkup(<PrefsCtx.Provider value={DEFAULT_PREFS}>{el}</PrefsCtx.Provider>);

function finished(t: Table): Table {
  let g = t.game;
  while (g.phase !== 'finished') g = applyAction(g, simpleBotAction(g, actorOf(g) as Seat)!);
  return { ...t, game: g };
}

describe('Oberfläche baut sich auf', () => {
  it('erster Besuch: Tutorial-Angebot', () => {
    expect(renderToStaticMarkup(<App />)).toContain('Tutorial');
  });

  it('gespeichertes Spiel mitten im Stichspiel wird fortgesetzt', () => {
    let t = newTable('Du', 4, 12, { levels: ['schwer', 'mittel', 'random+'] });
    let g = t.game;
    for (let i = 0; i < 14; i++) g = applyAction(g, simpleBotAction(g, actorOf(g) as Seat)!);
    t = { ...t, game: g };
    saveTable(t);
    const out = renderToStaticMarkup(<App />);
    expect(out).toContain('Könner');
    expect(out).toContain('Random+');
    expect(out).not.toContain('Tutorial starten');
  });

  it('Abrechnung, Rundenende und Seitenleiste', () => {
    const t = finished(newTable('Du', 4, 13));
    const res = html(<Result table={t} onNext={() => {}} />);
    expect(res).toMatch(/Re|Kontra/);
    let seed = 1;
    let p = finished(newTable('Du', 4, seed));
    while (p.game.tricks.length === 0) p = finished(newTable('Du', 4, ++seed));
    const played = html(<Result table={p} onNext={() => {}} />);
    // Alle Stiche: eine Spalte je Spieler, du zuerst; je Stich genau eine aufgespielte Karte.
    const start = played.indexOf('<table class="alltricks">');
    const head = played.slice(start, played.indexOf('</thead>', start));
    expect(head).toMatch(/<th class="tn">Stich<\/th><th class="me">Du<\/th>/);
    expect(head.match(/<th class/g)?.length).toBe(6);
    expect(played.match(/<td class="lead">/g)?.length).toBe(p.game.tricks.length);
    expect(played.match(/class="win"/g)?.length).toBe(p.game.tricks.length);
    expect(html(<Final table={{ ...t, session: { ...t.session, finished: true } }} onRestart={() => {}} />)).toContain('Du');
    expect(html(<Scores table={t} myParty="re" />)).toContain('Regeln an diesem Tisch (Hausregeln)');
  });

  it('Neue Runde mit Regelwahl, auch mit eigenen Regeln und Fehlern', () => {
    expect(html(<Setup onStart={() => {}} onCancel={() => {}} />)).toContain('Hausregeln');
    const own = { ...PRESETS[0]!.rules, withNines: false };
    const out = html(<RulesEditor rules={own} onChange={() => {}} />);
    expect(out).toContain('Eigene Regeln</option>');
    expect(out).not.toContain('Als eigene Regeln speichern'); // mit Fehlern nicht speicherbar
    expect(out).toContain('Ohne Neunen gibt es kein Schwein aus Karo 9');
    expect(html(<RulesEditor rules={{ ...PRESETS[0]!.rules, bock: true }} onChange={() => {}} />)).toContain('Als eigene Regeln speichern');
  });

  it('Einstellungen', () => {
    expect(html(<Settings prefs={DEFAULT_PREFS} update={() => {}} onClose={() => {}} />)).toContain('Fertig');
  });

  it('Tutorial: erst alle Figuren zur Auswahl, danach begleitet die gewählte Figur', () => {
    const tut = () => html(<Tutorial prefs={DEFAULT_PREFS} paused={false} tools={null} onExit={() => {}} />);
    const pick = tut();
    expect(pick).toContain('Wer soll dich begleiten?');
    // Erst die hochdeutschen Figuren, die mit Dialekt hinter einem eigenen Knopf.
    for (const c of COMPANIONS) {
      if (c.dialect) expect(pick).not.toContain(c.name);
      else expect(pick).toContain(c.name);
    }
    expect(pick).toContain('Figuren mit Dialekt');
    expect(pick).toContain('Ohne Begleiter');
    saveCompanion({ id: 'rosi', autoRead: false });
    expect(loadCompanion()).toEqual({ id: 'rosi', autoRead: false });
    const lesson = tut();
    expect(lesson).not.toContain('Wer soll dich begleiten?');
    expect(lesson).toContain('Wirtin Rosi');
    expect(lesson).toContain('Schätzchen');
    saveCompanion({ id: 'marie', autoRead: false });
    expect(tut()).toContain('Jeckche');
    saveCompanion({ id: 'gibtsnicht', autoRead: true });
    expect(loadCompanion()).toEqual({ id: null, autoRead: true });
  });
  it('jede Dialekt-Figur hat zu jeder Lektion und jedem Übungsspiel einen Spruch', () => {
    const keys = ['blatt', 'punkte', 'truempfe', 'fehl', 'stich', 'partner', 'abrechnung', 'sonder', 'spiel1', 'spiel2', 'vorbehalt', 'hochzeit', 'armut', 'solo', 'schweine', 'fertig'] as const;
    const dialects = COMPANIONS.filter((c) => c.dialect);
    expect(dialects.map((c) => c.dialect)).toEqual(['Kölsch', 'Plattdeutsch', 'Ruhrpott', 'Bairisch', 'Berlinerisch', 'Sächsisch', 'Schwäbisch']);
    expect(new Set(COMPANIONS.map((c) => c.id)).size).toBe(COMPANIONS.length);
    for (const c of dialects) for (const k of keys) expect(c.asides?.[k], `${c.id}.${k}`).toBeTruthy();
  });
  it('Statistik: Tabelle je Spieler mit Ansagen, Mitziehen und Runterziehen', () => {
    const t = (o: Partial<ReturnType<typeof emptyModeStats>>) => ({ ...emptyModeStats(), ...o });
    const modes = (normal: ReturnType<typeof emptyModeStats>) => Object.fromEntries(STAT_MODES.map((m) => [m, m === 'normal' ? normal : emptyModeStats()])) as PlayerStats['modes'];
    const out = html(<StatsView stats={[{ name: 'Du', modes: modes(t({ games: 4, wins: 3, points: 5, announced: 2, announcedLost: 1, lead: 2, leadWon: 1, pulledUp: 3, pulledDown: 2 })) }, { name: 'Anna', modes: modes(t({ games: 4 })) }]} />);
    expect(out).toContain('Mitgezogen');
    expect(out).toContain('2 (50 %)');
    expect(out).toContain('+3');
    expect(out).toContain('−2');
    expect(out).toContain('Armut, angenommen');
  });
});

describe('Hochzeit-Findung', () => {
  it('bietet die drei Varianten an und meldet sie groß', async () => {
    const { Reservations } = await import('../src/components/Reservations');
    const { contractNews } = await import('../src/hooks');
    const { cardId } = await import('@doppelkopf/engine');
    let t: Table | null = null;
    for (let seed = 1; seed < 500 && !t; seed++) {
      const c = newTable('Till', 1, seed);
      if (c.game.hands[c.human]!.filter((x) => cardId(x).startsWith('kreuz-D')).length === 2) t = c;
    }
    let g = t!.game;
    while (actorOf(g) !== t!.human) g = applyAction(g, simpleBotAction(g, actorOf(g) as Seat)!);
    const out = html(<Reservations table={{ ...t!, game: g }} onPick={() => {}} />);
    // Die Findung steht im Fenster hinter dem Knopf „Hochzeit“.
    expect(out).toContain('>Hochzeit</button>');
    expect(out).toContain('>Gesund</button>');
    const name = (s: number) => `S${s}`;
    expect(contractNews({ type: 'hochzeit', hochzeiter: 1, clarifiedAtTrick: null, partner: null, finding: 'fehl' }, name)).toContain('ersten Fehlstich');
    expect(contractNews({ type: 'hochzeit', hochzeiter: 1, clarifiedAtTrick: 2, partner: 3, finding: 'fehl' }, name)).toBe('S3 heiratet S1!');
    expect(contractNews({ type: 'normal' }, name)).toBeNull();
    // Der eigene Platz heißt „Du“.
    const du = (s: number) => (s === 0 ? 'Du' : `S${s}`);
    expect(contractNews({ type: 'geschmissen', seat: 0, reason: 'schmeissen' }, du)).toBe('Du hast geschmissen.');
    expect(contractNews({ type: 'geschmissen', seat: 1, reason: 'schmeissen' }, du)).toBe('S1 hat geschmissen.');
    expect(contractNews({ type: 'hochzeit', hochzeiter: 1, clarifiedAtTrick: 2, partner: 0 }, du)).toBe('Du heiratest S1!');
    expect(contractNews({ type: 'hochzeit', hochzeiter: 0, clarifiedAtTrick: 2, partner: 1 }, du)).toBe('S1 heiratet dich!');
    expect(contractNews({ type: 'hochzeit', hochzeiter: 0, clarifiedAtTrick: 3, partner: null }, du)).toBe('Kein Partner gefunden: Du spielst allein.');
    expect(contractNews({ type: 'armut', poor: 1, partner: 0, cardCount: 3 }, du)).toBe('Du nimmst die Armut von S1.');
    expect(contractNews({ type: 'armut', poor: 0, partner: 1, cardCount: 3 }, du)).toBe('S1 nimmt die Armut von dir.');
    const { schweineNews } = await import('../src/hooks');
    const pig = { suit: 'karo', rank: 'A', level: 'schwein', holder: 2 };
    const pg = { ...t!.game, schweine: [pig], tricks: [] } as never;
    expect(schweineNews(pg, name)).toBeNull();
    const played = { ...t!.game, schweine: [pig], tricks: [], currentTrick: { leader: 2, plays: [{ seat: 2, card: { suit: 'karo', rank: 'A', copy: 1 } }] } } as never;
    expect(schweineNews(played, name)).toBe('S2: Schweine! (Karo Ass)');
  });
});

describe('Statistik-Verlauf', () => {
  it('leer: Hinweis statt Kurve; mit Runden: Kurve und eine Zeile je Runde, neueste oben', () => {
    expect(renderToStaticMarkup(<HistoryView archive={[]} />)).toContain('Noch kein abgeschlossenes Spiel');
    const round = (day: number, pts: number[], withGames: boolean) => ({
      endedAt: new Date(2026, 11, day).toISOString(),
      games: pts.length,
      endedEarly: false,
      players: [{ name: 'Du', total: pts.reduce((a, b) => a + b, 0) }, { name: 'C1', total: 0 }, { name: 'C2', total: 99 }, { name: 'C3', total: -1 }],
      ...(withGames ? { me: pts.map((p, i) => ({ mode: i === 0 ? ('solo-solist' as const) : ('normal' as const), won: p > 0, points: p, announced: i === 1 })) } : {}),
    });
    const html = renderToStaticMarkup(<HistoryView archive={[round(3, [3, -1, 2], true), round(2, [4], false)]} />);
    expect(html).toContain('<path');
    expect(html.indexOf('03.12.26')).toBeLessThan(html.indexOf('02.12.26'));
    expect(html).toContain('2.</td>'); // Platz hinter C2
    expect(html).toContain('67 %'); // 2 von 3 gewonnen
    expect(html).toContain('1/1'); // Solo gewonnen
  });
});

describe('Replay mit Tipps', () => {
  it('Tipp-Stelle: Zwischenstand vor der eigenen Karte im Stich', async () => {
    const { tipStep, replaySteps } = await import('../src/components/Replay');
    let t = newTable('Du', 1, 4);
    let g = t.game;
    for (let i = 0; i < 400 && g.phase !== 'finished'; i++) g = applyAction(g, simpleBotAction(g, actorOf(g)!)!);
    const steps = replaySteps(g);
    for (let trick = 1; trick <= g.tricks.length; trick++) {
      const i = tipStep(g, t.human, trick);
      const played = g.tricks[trick - 1]!.plays.find((p) => p.seat === t.human)!;
      // Vor der Karte ist der Mensch dran und hat sie noch, danach liegt sie.
      expect(steps[i]!.turn).toBe(t.human);
      expect(steps[i]!.hands[t.human]!.some((c) => c.suit === played.card.suit && c.rank === played.card.rank && c.copy === played.card.copy)).toBe(true);
      expect(steps[i + 1]!.hands[t.human]!.length).toBe(steps[i]!.hands[t.human]!.length - 1);
    }
    expect(tipStep(g, t.human, 99)).toBe(-1);
    t = { ...t, game: g };
  });
});

describe('Regeln beim Start eines Online-Tisches', () => {
  it('zeigt Vorlage, wer Tipps und Gewinnchance hat, und die Regeln zum Aufklappen', async () => {
    const { TableRulesIntro } = await import('../src/components/TableRules');
    const { newOnlineTable, onlineRules } = await import('../src/table-logic');
    const t = newOnlineTable(['Till', 'Anna'], 1, 3, { rules: onlineRules([0], 0, PRESETS[0]!.rules, [1]) });
    const html = renderToStaticMarkup(<TableRulesIntro table={{ ...t, human: t.next.seatPlayers.indexOf(0) as Seat }} onClose={() => {}} />);
    expect(html).toContain('Hausregeln');
    expect(html).toContain('Tipps: Anna');
    expect(html).toContain('Gewinnchance bei der Solowahl: Du');
    expect(html).toContain('<details>');
  });
});
