import { describe, expect, it } from 'vitest';
import type { SessionState } from '@doppelkopf/engine';
import { eveningHeadline, eveningStories } from '../src/evening-headline';
import { fitText, wrapWords } from '../src/headline-image';

/** Nur, was die Schlagzeile braucht: Punkte je Spiel (Teilnehmer = Sitz). */
const session = (scores: number[][], extra: Partial<SessionState> = {}): SessionState =>
  ({
    players: ['Du', 'Anna', 'Ben', 'Cleo'].map((name) => ({ name, computer: false })),
    games: scores.map((x) => ({ seatPlayers: [0, 1, 2, 3], report: { actions: [], contract: { type: 'normal' }, result: { scoring: x.some(Boolean) ? 'normal' : 'kein-spiel', scores: x, parties: ['re', 're', 'kontra', 'kontra'], winner: x[0]! > 0 ? 're' : 'kontra', items: [] } } })),
    totals: [0, 1, 2, 3].map((p) => scores.reduce((a, x) => a + x[p]!, 0)),
    ...extra,
  }) as unknown as SessionState;
/** Eine bestimmte Auffälligkeit: erste Formulierung und Beleg, oder nichts. */
const tell = (id: string, scores: number[][], extra?: Partial<SessionState>) => {
  const x = eveningStories(session(scores, extra), 'Till').find((y) => y.id === id);
  return x && `${x.titles[0]} | ${x.detail}`;
};
const ids = (scores: number[][]) => eveningStories(session(scores)).map((x) => x.id);

describe('Schlagzeile des Abends', () => {
  it('Gleichstand steht für sich', () => {
    const tie = [[2, 2, -2, -2], [1, 1, -1, -1]];
    expect(ids(tie)).toEqual(['gleichstand']);
    expect(tell('gleichstand', tie)).toBe('Gleichstand an der Spitze | Till und Anna liegen am Ende mit +3 gleichauf.');
  });

  it('Entscheidung im letzten Spiel steht für sich; Gaben ohne Spiel danach zählen nicht', () => {
    const late = [[5, -1, -2, -2], [-9, 9, 0, 0], [0, 0, 0, 0]];
    expect(ids(late)).toEqual(['letztes-spiel']);
    expect(tell('letztes-spiel', late)).toBe('Anna gewinnt im letzten Spiel | Davor lag Till noch vorn. Am Ende stehen +8 für Anna.');
    expect(tell('letztes-spiel', [[2, 2, -2, -2], [-1, 1, 1, -1]])).toBe('Anna gewinnt im letzten Spiel | Davor lagen Till und Anna noch gleichauf. Am Ende stehen +3 für Anna.');
  });

  it('erst der Pflichtsolo-Ausgleich entscheidet', () => {
    expect(tell('ausgleich', [[3, 1, -2, -2], [1, 1, -1, -1]], { totals: [-2, 4, -1, -1] })).toBe('Das Pflichtsolo entscheidet den Abend | Erst der Ausgleich am Ende bringt Anna mit +4 nach vorn.');
  });

  it('Aufholjagd, auch die eigene', () => {
    expect(tell('gedreht', [[-6, 2, 2, 2], [9, -3, -3, -3], [6, -2, -2, -2]])).toBe('Till dreht den Abend | Von -6 noch auf +9 gekommen.');
  });

  it('knapp, deutlich, von Anfang an oder irgendwann übernommen', () => {
    expect(tell('knapp', [[1, 2, -1, -2], [1, 1, -1, -1]])).toBe('Anna gewinnt hauchdünn | Anna hat am Ende nur 1 Punkt Vorsprung vor Till.');
    expect(tell('davon', [[9, -3, -3, -3], [3, -1, -1, -1]])).toBe('Till zieht allen davon | Am Ende 16 Punkte Vorsprung vor Anna, Ben und Cleo.');
    expect(tell('start-ziel', [[1, 5, -3, -3], [0, 1, 0, -1]])).toBe('Anna führt vom ersten Spiel an | Am Ende 5 Punkte Vorsprung vor Till.');
    expect(tell('sieg', [[2, 1, -1, -2], [-1, 5, -2, -2], [0, 1, 0, -1]])).toBe('Anna gewinnt den Abend | Seit Runde 2 vorn, am Ende 6 Punkte Vorsprung vor Till.');
  });

  it('„allen davon“ richtet sich nach der Länge der Partie', () => {
    // 64 Spiele, in denen 14 Punkte Vorsprung nichts Besonderes sind.
    const long = Array.from({ length: 64 }, (_, i) => (i % 2 ? [6, 6, -6, -6] : [-6, -6, 6, 6]));
    long[0] = [8, -6, -1, -1];
    expect(ids(long)).not.toContain('davon');
  });

  it('erzählt auch von den anderen am Tisch', () => {
    const collapse = [[1, 8, -4, -5], [1, 8, -4, -5], [6, -8, 1, 1], [6, -8, 1, 1], [1, 0, 0, -1]];
    expect(tell('verspielt', collapse)).toBe('Anna verspielt die Führung | Nach Runde 2 noch mit +16 vorn, am Ende 0. Den Abend gewinnt Till mit +15.');
    expect(tell('zeche', [[1, 2, 1, -4], [2, 1, 2, -5]])).toBeUndefined(); // Entscheidung im letzten Spiel geht vor
    expect(tell('zeche', [[1, 3, 1, -5], [1, 2, 2, -5]])).toBe('Cleo zahlt die Zeche | -10 am Ende, sonst steht niemand im Minus. Den Abend gewinnt Anna mit +5.');
    expect(tell('serie', Array.from({ length: 5 }, () => [3, 1, -2, -2]))).toBeUndefined(); // zwei mit derselben Serie
  });

  it('nennt immer den Namen, nie „Du“ oder „Ich“, auch ohne eingetragenen', () => {
    for (const scores of [[[9, -3, -3, -3], [3, -1, -1, -1]], [[2, 2, -2, -2], [1, 1, -1, -1]], [[-6, 2, 2, 2], [9, -3, -3, -3], [6, -2, -2, -2]]]) {
      for (const me of ['Till', ' ', undefined]) {
        const text = eveningStories(session(scores), me).flatMap((x) => [...x.titles, x.detail]).join(' ');
        expect(text).not.toMatch(/\b(du|dich|dir|ich|mich|mir|mein\w*)\b/i);
        expect(text).toContain(me === 'Till' ? 'Till' : 'Spieler 1');
      }
    }
  });

  it('beugt Vornamen, Computernamen nicht', () => {
    const late = [[-9, 3, 3, 3], [-9, 3, 3, 3], [10, 0, -5, -5], [10, 0, -5, -5], [2, 0, -1, -1], [0, 0, 0, 0]];
    const titles = (me: string) => eveningStories(session(late), me).find((x) => x.id === 'zu-spaet')?.titles[1];
    expect(titles('Till')).toBe('Tills Aufholjagd scheitert nur knapp');
    expect(titles('Hans')).toBe('Hans’ Aufholjagd scheitert nur knapp');
    expect(titles('Kühnes Känguru')).toBe('Aufholjagd von Kühnes Känguru scheitert nur knapp');
    const won = eveningStories(session([[-6, 2, 2, 2], [9, -3, -3, -3], [6, -2, -2, -2]]), 'Till').find((x) => x.id === 'gedreht')!;
    expect(won.titles).toContain('Till gelingt die Aufholjagd');
  });

  it('bleibt bei derselben Partie gleich und wechselt zwischen ähnlichen', () => {
    const one = [[9, -3, -3, -3], [3, -1, -1, -1]];
    expect(eveningHeadline(session(one))).toEqual(eveningHeadline(session(one)));
    const titles = Array.from({ length: 40 }, (_, i) => eveningHeadline(session([[9 + 3 * i, -3 - i, -3 - i, -3 - i], [3, -1, -1, -1]])).title);
    expect(new Set(titles).size).toBeGreaterThanOrEqual(8);
  });
});

describe('Text auf dem Bild', () => {
  const width = (s: string) => s.length;
  it('bricht an Leerzeichen um und kürzt, was nicht passt', () => {
    expect(wrapWords('Anna gewinnt den Abend', 12, width)).toEqual(['Anna gewinnt', 'den Abend']);
    expect(fitText('Brummiger Bär', 20, width)).toBe('Brummiger Bär');
    expect(fitText('Brummiger Bär', 11, width)).toBe('Brummiger…');
  });
});
