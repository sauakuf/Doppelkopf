/** Schlagzeile des Abends: das Auffälligste einer Spielrunde in einem Satz, für das Bild zum Teilen. Reine Funktionen. */
import type { SessionState } from '@doppelkopf/engine';
import { type Facts, eveningCurve, eveningFacts, isPlayed, leaders, scoresOf, turningPoints } from './evening';
import { formatPoints } from './points';

export interface Headline {
  title: string;
  /** Ein Satz darunter, der die Schlagzeile belegt. */
  detail: string;
}

/** Etwas, das an diesem Abend auffiel. */
export interface Story {
  id: string;
  /** Wie auffällig es ist: So viel häufiger wird es zur Schlagzeile. */
  weight: number;
  /** Verschiedene Formulierungen derselben Sache. */
  titles: string[];
  detail: string;
}

/** Bis zu diesem Vorsprung ist es knapp. */
const CLOSE = 2;

/** „Anna, Ben und ich“: mitten im Satz, man selbst zuletzt. */
function list(all: readonly string[], ich = 'ich'): string {
  const names = [...all.filter((n) => n !== 'Ich'), ...(all.includes('Ich') ? [ich] : [])];
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} und ${names.at(-1)}`;
}

/** Namen für das Bild: Es geht an andere, deshalb steht dort nie „Du“. Ohne eigenen Namen heißt man „Ich“, wie im Bericht. */
export const imageNames = (s: SessionState): string[] => s.players.map((p) => (p.name === 'Du' ? 'Ich' : p.name));

/** Zahl aus dem Punkteverlauf (FNV-1a, danach gemischt): dieselbe Partie ergibt auf jedem Gerät und bei jedem Öffnen dieselbe Schlagzeile. */
function seedOf(s: SessionState): number {
  let h = 0x811c9dc5;
  for (const c of JSON.stringify([s.totals, s.games.map((g) => g.report.result.scores)])) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return (h ^ (h >>> 13)) >>> 0;
}

/** Eine der Auffälligkeiten des Abends, die auffälligeren öfter, in einer ihrer Formulierungen. */
export function eveningHeadline(s: SessionState): Headline {
  const stories = eveningStories(s);
  const seed = seedOf(s);
  let at = ((seed % 10_000) / 10_000) * stories.reduce((sum, x) => sum + x.weight, 0);
  const story = stories.find((x) => (at -= x.weight) < 0) ?? stories[0]!;
  return { title: story.titles[Math.floor(seed / 10_000) % story.titles.length]!, detail: story.detail };
}

/**
 * Alles, was sich über den Abend sagen lässt. Gleichstand, Ausgleich und Entscheidung im letzten Spiel stehen für sich;
 * sonst kommen mehrere in Frage. Was „viel“ ist, richtet sich nach der Partie: In 64 Spielen kommen von allein
 * größere Abstände zusammen als in vier.
 */
export function eveningStories(s: SessionState): Story[] {
  const names = imageNames(s);
  const name = (p: number) => names[p]!;
  const isMe = (p: number) => name(p) === 'Ich';
  const verb = (p: number, ich: string, er: string) => `${name(p)} ${isMe(p) ? ich : er}`;
  const dat = (p: number) => list([name(p)], 'mir');
  const points = (n: number) => `${formatPoints(n).replace(/^[+-]/, '')} ${n === 1 ? 'Punkt' : 'Punkte'}`;
  const winners = leaders(s.totals);
  const top = s.totals[winners[0]!]!;
  const only = (id: string, titles: string[], detail: string): Story[] => [{ id, weight: 1, titles, detail }];
  if (winners.length > 1) {
    const all = list(winners.map(name));
    return only('gleichstand', ['Gleichstand an der Spitze', 'Kein Sieger an diesem Abend', `${all} teilen den Sieg`], `${all} liegen am Ende mit ${formatPoints(top)} gleichauf.`);
  }

  const w = winners[0]!;
  const { lines, xLabels } = eveningCurve(s);
  const at = (x: number) => lines.map((l) => l[x]!.y);
  const end = xLabels.length - 1;
  // Ab hier liegt der Sieger ununterbrochen allein vorn.
  let since = end;
  while (since > 1 && leaders(at(since - 1)).join() === String(w)) since--;
  const lastPlayed = s.games.reduce((last, g, i) => (isPlayed(g) ? i + 1 : last), 0);
  const won = verb(w, 'gewinne', 'gewinnt');

  if (since > s.games.length)
    return only('ausgleich', ['Das Pflichtsolo entscheidet den Abend', `${won} erst nach dem letzten Spiel`], `Erst der Ausgleich am Ende bringt ${list([name(w)], 'mich')} mit ${formatPoints(top)} nach vorn.`);
  if (since === lastPlayed && since > 1) {
    const before = leaders(at(since - 1)).map(name);
    return only(
      'letztes-spiel',
      [`${won} im letzten Spiel`, `${verb(w, 'schlage', 'schlägt')} in letzter Minute zu`, 'Das letzte Spiel entscheidet alles'],
      `${before.length > 1 ? `Davor lagen ${list(before)} noch gleichauf.` : `Davor lag ${list(before)} noch vorn.`} Am Ende stehen ${formatPoints(top)} für ${list([name(w)], 'mich')}.`,
    );
  }

  const stories: Story[] = [];
  const add = (id: string, weight: number, titles: string[], detail: string) => void stories.push({ id, weight, titles, detail });
  const everyone = s.players.map((_, p) => p);
  const others = everyone.filter((p) => p !== w);
  const scores = s.games.map((g) => scoresOf(s, g).map((n) => n ?? 0));
  /** So weit streuen die Punktestände bei Spielen dieser Zahl und Höhe von allein. */
  const usual = Math.sqrt(scores.flat().reduce((sum, n) => sum + n * n, 0) / everyone.length);
  const ranked = [...s.totals].sort((a, b) => b - a);
  const gap = top - ranked[1]!;
  const seconds = others.filter((p) => s.totals[p] === ranked[1]);
  const lead = `${points(gap)} Vorsprung vor ${list(seconds.map(name), 'mir')}`;
  const winLine = isMe(w) ? `Den Abend gewinne ich mit ${formatPoints(top)}.` : `Den Abend gewinnt ${name(w)} mit ${formatPoints(top)}.`;

  // Wie der Sieg zustande kam.
  const since1 = since === 1 && lastPlayed > 1;
  add('sieg', 1, [`${won} den Abend`, `${verb(w, 'hole', 'holt')} den Sieg`, `Der Abend geht an ${list([name(w)], 'mich')}`], since1 ? `Am Ende ${lead}.` : `Seit ${xLabels[since]} vorn, am Ende ${lead}.`);
  if (gap <= CLOSE) add('knapp', 8, [`${won} hauchdünn`, `${verb(w, 'rette', 'rettet')} den Sieg ins Ziel`, 'Ein Sieg um Haaresbreite'], `${name(w)} ${isMe(w) ? 'habe' : 'hat'} am Ende nur ${lead}.`);
  if (gap >= Math.max(5, 1.3 * usual))
    add('davon', 3, [`${verb(w, 'ziehe', 'zieht')} allen davon`, `${verb(w, 'spiele', 'spielt')} in einer eigenen Liga`, `Niemand hält mit ${dat(w)} mit`, `${verb(w, 'lasse', 'lässt')} allen das Nachsehen`], `Am Ende ${lead}.`);
  if (since1) add('start-ziel', 5, [`${verb(w, 'führe', 'führt')} vom ersten Spiel an`, `Start-Ziel-Sieg für ${list([name(w)], 'mich')}`, `${verb(w, 'gebe', 'gibt')} die Führung nie her`], `Am Ende ${lead}.`);
  else if (since > 0.8 * lastPlayed && lastPlayed >= 8)
    add('endspurt', 4, [`${won} auf der Zielgeraden`, `${verb(w, 'setze', 'setzt')} zum Endspurt an`, `${verb(w, 'fange', 'fängt')} alle noch ab`], `Erst ab ${xLabels[since]} dauerhaft vorn, am Ende ${lead}.`);
  const low = Math.min(...lines[w]!.map((p) => p.y));
  if (low <= -Math.max(3, 0.6 * usual) && top - low >= 8)
    add('gedreht', 3, [`${verb(w, 'drehe', 'dreht')} den Abend`, `${verb(w, 'komme', 'kommt')} aus dem Keller`, `${verb(w, 'starte', 'startet')} die große Aufholjagd`], `Von ${formatPoints(low)} noch auf ${formatPoints(top)} gekommen.`);
  const half = Math.floor(lastPlayed / 2);
  if (half >= 4 && others.every((p) => lines[p]![half]!.y > lines[w]![half]!.y))
    add('von-hinten', 5, ['Vom letzten Platz zum Sieg', `${verb(w, 'rolle', 'rollt')} das Feld von hinten auf`], `Zur Halbzeit ${isMe(w) ? 'liege ich' : `liegt ${name(w)}`} mit ${formatPoints(lines[w]![half]!.y)} noch ganz hinten, am Ende stehen ${formatPoints(top)}.`);

  // Das Feld.
  if (top > 0 && others.every((p) => s.totals[p]! < 0)) add('allein-im-plus', 2, [`Nur ${list([name(w)])} im Plus`, `${verb(w, 'kassiere', 'kassiert')} alle ab`], `${formatPoints(top)} am Ende, alle anderen stehen im Minus.`);
  const minus = everyone.filter((p) => s.totals[p]! < 0);
  if (minus.length === 1) {
    const p = minus[0]!;
    add('zeche', 3, [`${verb(p, 'zahle', 'zahlt')} die Zeche`, `Nur ${list([name(p)])} im Minus`], `${formatPoints(s.totals[p]!)} am Ende, sonst steht niemand im Minus. ${winLine}`);
  }
  const third = ranked[2]!;
  if (gap > CLOSE && gap <= 0.4 * usual && ranked[1]! - third >= Math.max(5, usual))
    add('zweikampf', 5, [`Zweikampf zwischen ${list([name(w), name(seconds[0]!)], 'mir')}`, `${name(w)} vor ${dat(seconds[0]!)}, der Rest schaut zu`], `Am Ende ${lead}, Platz drei liegt ${points(top - third)} zurück.`);
  if (lastPlayed >= 4 && top - ranked.at(-1)! <= 0.6 * usual) add('eng', 5, ['Alle dicht beieinander', 'Enger geht es kaum', 'Ein Abend auf Augenhöhe'], `Zwischen dem ersten und dem letzten Platz liegen nur ${points(top - ranked.at(-1)!)}. ${winLine}`);
  let changes = 0;
  let holder = -1;
  for (let x = 1; x <= end; x++) {
    const now = leaders(at(x));
    if (now.length > 1 || now[0] === holder) continue;
    if (holder >= 0) changes++;
    holder = now[0]!;
  }
  if (changes >= Math.max(3, 1.2 * Math.sqrt(lastPlayed))) add('wechsel', 4, ['Ein Krimi an der Spitze', 'Die Führung wandert um den Tisch', 'Hin und her bis zum Sieg'], `${changes}-mal wechselt die Führung. ${winLine}`);

  // Einzelne Runden.
  const key = turningPoints(s).find((t) => t.biggest && t.without?.length === 1 && t.without[0] !== w);
  if (key) add('schluesselrunde', 5, [`Runde ${key.game + 1} entscheidet den Abend`, 'Eine Runde stellt alles auf den Kopf'], `Ohne Runde ${key.game + 1} hätte ${list([name(key.without![0]!)])} gewonnen. ${winLine}`);
  const best = Math.max(...scores.flat());
  const catches = scores.flatMap((g, i) => g.flatMap((n, p) => (n === best ? [{ p, i }] : [])));
  if (lastPlayed >= 4 && catches.length === 1 && best >= 8) {
    const { p, i } = catches[0]!;
    add('fang', 2, [`${verb(p, 'lande', 'landet')} den dicksten Fang`, `${verb(p, 'räume', 'räumt')} in Runde ${i + 1} ab`], `${formatPoints(best)} auf einen Schlag, mehr gab es in keiner anderen Runde. ${winLine}`);
  }

  // Die anderen am Tisch.
  for (const p of others) {
    const ys = lines[p]!.map((l) => l.y);
    const final = s.totals[p]!;
    const high = Math.max(...ys);
    const peak = ys.lastIndexOf(high);
    if (peak >= lastPlayed / 3 && leaders(at(peak)).join() === String(p) && high - final >= Math.max(6, usual))
      add('verspielt', 4, [`${verb(p, 'verspiele', 'verspielt')} die Führung`, `${verb(p, 'breche', 'bricht')} am Ende ein`, `${verb(p, 'habe', 'hat')} den Sieg schon in der Hand`], `Nach ${xLabels[peak]} noch mit ${formatPoints(high)} vorn, am Ende ${formatPoints(final)}. ${winLine}`);
    const deep = Math.min(...ys);
    if (deep <= -Math.max(3, 0.8 * usual) && final > 0 && final - deep >= Math.max(8, 1.5 * usual) && seconds.includes(p))
      add('zu-spaet', 4, [`${verb(p, 'komme', 'kommt')} zu spät in Fahrt`, isMe(p) ? 'Meine Aufholjagd reicht nicht' : `Aufholjagd von ${name(p)} reicht nicht`], `Von ${formatPoints(deep)} noch auf ${formatPoints(final)} gekommen. ${winLine}`);
  }

  // Was jemand öfter geschafft hat als alle anderen: mindestens `min`-mal und deutlich vor dem Nächsten.
  const facts = eveningFacts(s);
  const feat = (id: string, weight: number, value: (f: Facts) => number, min: number, titles: (p: number) => string[], detail: (f: Facts) => string) => {
    const values = facts.map(value);
    const [first, next] = [...values].sort((a, b) => b - a) as [number, number];
    if (first < min || first < 1.4 * next) return;
    const p = values.indexOf(first);
    add(id, weight, titles(p), `${detail(facts[p]!)} ${winLine}`);
  };
  /** Mindestzahl, die mit der Länge der Partie wächst. */
  const often = (min: number, perGame: number) => Math.max(min, Math.ceil(perGame * lastPlayed));
  feat('soli', 4, (f) => f.soloWon, often(2, 0.05), (p) => [`${verb(p, 'spiele', 'spielt')} am liebsten allein`, `${verb(p, 'räume', 'räumt')} mit Soli ab`], (f) => `${f.soloWon} Soli gewonnen.`);
  feat('fuechse', 4, (f) => f.foxes, often(3, 0.08), (p) => [`${verb(p, 'gehe', 'geht')} auf Fuchsjagd`, `Kein Fuchs ist vor ${dat(p)} sicher`], (f) => `${f.foxes} Füchse gefangen.`);
  feat('verlorene-fuechse', 3, (f) => f.foxesLost, often(3, 0.08), (p) => [`${name(p)} und die verlorenen Füchse`, `${verb(p, 'verliere', 'verliert')} einen Fuchs nach dem anderen`], (f) => `${f.foxesLost} Füchse an die Gegner verloren.`);
  feat('karlchen', 4, (f) => f.karlchen, often(2, 0.05), (p) => [`${name(p)} und Karlchen: ein starkes Paar`, `Karlchen hält zu ${dat(p)}`], (f) => `${f.karlchen}-mal mit Karlchen den letzten Stich geholt.`);
  feat('doppelkoepfe', 4, (f) => f.doppelkoepfe, often(2, 0.05), (p) => [`${verb(p, 'sammle', 'sammelt')} Doppelköpfe`, `Die fetten Stiche gehen an ${list([name(p)], 'mich')}`], (f) => `${f.doppelkoepfe} Doppelköpfe geholt.`);
  feat('serie', 4, (f) => f.streak, often(4, 0.1), (p) => [`${verb(p, 'bin', 'ist')} nicht zu stoppen`, `${verb(p, 'habe', 'hat')} einen Lauf`], (f) => `${f.streak} Runden in Folge gewonnen.`);
  feat('ansagen', 3, (f) => (f.announcedWon >= 0.75 * f.announced ? f.announcedWon : 0), often(3, 0.15), (p) => [`${verb(p, 'sage', 'sagt')} an und ${isMe(p) ? 'liefere' : 'liefert'}`, `${verb(p, 'halte', 'hält')} Wort`], (f) => `In ${f.announced} Runden angesagt, ${f.announcedWon === f.announced ? 'alle' : `${f.announcedWon} davon`} gewonnen.`);
  return stories;
}
