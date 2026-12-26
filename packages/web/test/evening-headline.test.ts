import { describe, expect, it } from 'vitest';
import type { SessionState } from '@doppelkopf/engine';
import { eveningHeadline } from '../src/evening-headline';
import { fitText, wrapWords } from '../src/headline-image';

/** Nur, was die Schlagzeile braucht: Punkte je Spiel (Teilnehmer = Sitz). */
const session = (scores: number[][], extra: Partial<SessionState> = {}): SessionState =>
  ({
    players: ['Du', 'Anna', 'Ben', 'Cleo'].map((name) => ({ name, computer: false })),
    games: scores.map((x) => ({ seatPlayers: [0, 1, 2, 3], report: { result: { scoring: x.some(Boolean) ? 'normal' : 'kein-spiel', scores: x } } })),
    totals: [0, 1, 2, 3].map((p) => scores.reduce((a, x) => a + x[p]!, 0)),
    ...extra,
  }) as unknown as SessionState;
const say = (scores: number[][], extra?: Partial<SessionState>) => {
  const h = eveningHeadline(session(scores, extra));
  return `${h.title} | ${h.detail}`;
};

describe('Schlagzeile des Abends', () => {
  it('Gleichstand', () => {
    expect(say([[2, 2, -2, -2], [1, 1, -1, -1]])).toBe('Gleichstand an der Spitze | Anna und ich liegen am Ende mit +3 gleichauf.');
  });

  it('Entscheidung im letzten Spiel; Gaben ohne Spiel danach zählen nicht', () => {
    expect(say([[5, -1, -2, -2], [-9, 9, 0, 0], [0, 0, 0, 0]])).toBe('Anna gewinnt im letzten Spiel | Davor lag ich noch vorn.');
    expect(say([[2, 2, -2, -2], [-1, 1, 1, -1]])).toBe('Anna gewinnt im letzten Spiel | Davor lagen Anna und ich noch gleichauf.');
  });

  it('erst der Pflichtsolo-Ausgleich entscheidet', () => {
    expect(say([[3, 1, -2, -2], [1, 1, -1, -1]], { totals: [-2, 4, -1, -1] })).toBe('Das Pflichtsolo entscheidet den Abend | Erst der Ausgleich am Ende bringt Anna mit +4 nach vorn.');
  });

  it('Aufholjagd, auch die eigene', () => {
    expect(say([[-6, 2, 2, 2], [9, -3, -3, -3], [6, -2, -2, -2]])).toBe('Ich drehe den Abend | Von -6 noch auf +9 gekommen.');
  });

  it('knapp, deutlich, von Anfang an oder irgendwann übernommen', () => {
    expect(say([[1, 2, -1, -2], [1, 1, -1, -1]])).toBe('Anna gewinnt hauchdünn | Am Ende nur 1 Punkt Vorsprung vor mir.');
    expect(say([[9, -3, -3, -3], [3, -1, -1, -1]])).toBe('Ich ziehe allen davon | Am Ende 16 Punkte Vorsprung vor Anna, Ben und Cleo.');
    expect(say([[1, 5, -3, -3], [0, 1, 0, -1]])).toBe('Anna führt vom ersten Spiel an | Am Ende 5 Punkte Vorsprung vor mir.');
    expect(say([[2, 1, -1, -2], [-1, 5, -2, -2], [0, 1, 0, -1]])).toBe('Anna gewinnt den Abend | Seit Runde 2 vorn, am Ende 6 Punkte Vorsprung vor mir.');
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
