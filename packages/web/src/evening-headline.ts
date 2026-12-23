/** Schlagzeile des Abends: das Auffälligste einer Spielrunde in einem Satz, für das Bild zum Teilen. Reine Funktionen. */
import type { SessionState } from '@doppelkopf/engine';
import { type Curve, eveningCurve, isPlayed, leaders } from './evening';
import { formatPoints } from './points';

export interface Headline {
  title: string;
  /** Ein Satz darunter, der die Schlagzeile belegt. */
  detail: string;
}

/** Ab diesem Vorsprung zieht jemand davon, bis zu diesem ist es knapp. */
const FAR = 12;
const CLOSE = 2;

/** „Anna, Ben und ich“: mitten im Satz, man selbst zuletzt. */
function list(all: readonly string[], ich = 'ich'): string {
  const names = [...all.filter((n) => n !== 'Ich'), ...(all.includes('Ich') ? [ich] : [])];
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} und ${names.at(-1)}`;
}

/** Ab welcher Stelle der Kurve der Sieger ununterbrochen allein vorn liegt. */
function aheadSince(curve: Curve, winner: number): number {
  let x = curve.xLabels.length;
  while (x > 1 && leaders(curve.lines.map((l) => l[x - 1]!.y)).join() === String(winner)) x--;
  return x;
}

/** Namen für das Bild: Es geht an andere, deshalb steht dort nie „Du“. Ohne eigenen Namen heißt man „Ich“, wie im Rundenbericht. */
export const imageNames = (s: SessionState): string[] => s.players.map((p) => (p.name === 'Du' ? 'Ich' : p.name));

export function eveningHeadline(s: SessionState): Headline {
  const names = imageNames(s);
  const name = (p: number) => names[p]!;
  const verb = (p: number, ich: string, er: string) => `${name(p)} ${name(p) === 'Ich' ? ich : er}`;
  const winners = leaders(s.totals);
  const top = s.totals[winners[0]!]!;
  if (winners.length > 1) return { title: 'Gleichstand an der Spitze', detail: `${list(winners.map(name))} liegen am Ende mit ${formatPoints(top)} gleichauf.` };

  const w = winners[0]!;
  const curve = eveningCurve(s);
  const line = curve.lines[w]!;
  const since = aheadSince(curve, w);
  const before = leaders(curve.lines.map((l) => l[since - 1]!.y));
  const lastPlayed = s.games.reduce((at, g, i) => (isPlayed(g) ? i + 1 : at), 0);
  const won = verb(w, 'gewinne', 'gewinnt');

  if (since > s.games.length) return { title: 'Das Pflichtsolo entscheidet den Abend', detail: `Erst der Ausgleich am Ende bringt ${list([name(w)], 'mich')} mit ${formatPoints(top)} nach vorn.` };
  if (since === lastPlayed && since > 1)
    return {
      title: `${won} im letzten Spiel`,
      detail: before.length > 1 ? `Davor lagen ${list(before.map(name))} noch gleichauf.` : `Davor lag ${list(before.map(name))} noch vorn.`,
    };
  const low = Math.min(...line.map((p) => p.y));
  if (low <= -3 && top - low >= 8) return { title: `${verb(w, 'drehe', 'dreht')} den Abend`, detail: `Von ${formatPoints(low)} noch auf ${formatPoints(top)} gekommen.` };

  const rest = s.totals.filter((_, p) => p !== w);
  const second = Math.max(...rest);
  const gap = top - second;
  const behind = list(s.totals.flatMap((t, p) => (p !== w && t === second ? [name(p)] : [])), 'mir');
  const lead = `${formatPoints(gap).slice(1)} ${gap === 1 ? 'Punkt' : 'Punkte'} Vorsprung vor ${behind}.`;
  if (gap <= CLOSE) return { title: `${won} hauchdünn`, detail: `Am Ende nur ${lead}` };
  if (gap >= FAR) return { title: `${verb(w, 'ziehe', 'zieht')} allen davon`, detail: `Am Ende ${lead}` };
  if (since === 1) return { title: `${verb(w, 'führe', 'führt')} vom ersten Spiel an`, detail: `Am Ende ${lead}` };
  return { title: `${won} den Abend`, detail: `Seit ${curve.xLabels[since]} vorn, am Ende ${lead}` };
}
