/** Schlagzeile des Abends: das Auffälligste einer Spielrunde in einem Satz, für das Bild zum Teilen. Reine Funktionen. */
import type { SessionState } from '@doppelkopf/engine';
import { type Facts, eveningCurve, eveningFacts, isPlayed, leaders, scoresOf, turningPoints } from './evening';
import { decimal, signed } from './format';
import { formatPoints } from './points';
import type { Past } from './stammtisch-form';

/** Je Teilnehmer seine früheren Partien am Stammtisch (`pastOf`). */
export type Pasts = readonly (Past | null)[] | null;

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

/** „Anna, Ben und Cleo“ */
const list = (names: readonly string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} und ${names.at(-1)}`);

/** Vornamen lassen sich beugen („Annas“, „Hans’“), Computernamen wie „Kühnes Känguru“ nicht ohne Weiteres. */
const oneWord = (name: string) => !/\s/.test(name);
const genitive = (name: string) => (/[sßxz]$/i.test(name) ? `${name}’` : `${name}s`);

/** So heißt man in der Schlagzeile, solange man nirgends einen Namen eingetragen hat. */
export const NO_NAME = 'Spieler 1';

/** Namen für Schlagzeile und Bild: Beides geht an andere, deshalb steht dort nie „Du“, sondern `myName`. */
export const imageNames = (s: SessionState, myName = ''): string[] => s.players.map((p) => (p.name === 'Du' ? myName.trim() || NO_NAME : p.name));

/** Zahl aus dem Punkteverlauf (FNV-1a, danach gemischt): dieselbe Partie ergibt auf jedem Gerät und bei jedem Öffnen dieselbe Schlagzeile. */
function seedOf(s: SessionState): number {
  let h = 0x811c9dc5;
  for (const c of JSON.stringify([s.totals, s.games.map((g) => g.report.result.scores)])) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return (h ^ (h >>> 13)) >>> 0;
}

/** Eine der Auffälligkeiten des Abends, die auffälligeren öfter, in einer ihrer Formulierungen. */
export function eveningHeadline(s: SessionState, myName?: string, past?: Pasts): Headline {
  const stories = eveningStories(s, myName, past);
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
export function eveningStories(s: SessionState, myName?: string, past?: Pasts): Story[] {
  const names = imageNames(s, myName);
  const name = (p: number) => names[p]!;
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
  const won = `${name(w)} gewinnt`;

  if (since > s.games.length)
    return only('ausgleich', ['Das Pflichtsolo entscheidet den Abend', `${won} erst nach dem letzten Spiel`], `Erst der Ausgleich am Ende bringt ${name(w)} mit ${formatPoints(top)} nach vorn.`);
  if (since === lastPlayed && since > 1) {
    const before = leaders(at(since - 1)).map(name);
    return only(
      'letztes-spiel',
      [`${won} im letzten Spiel`, `${name(w)} schlägt in letzter Minute zu`, 'Das letzte Spiel entscheidet alles'],
      `${before.length > 1 ? `Davor lagen ${list(before)} noch gleichauf.` : `Davor lag ${list(before)} noch vorn.`} Am Ende stehen ${formatPoints(top)} für ${name(w)}.`,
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
  const lead = `${points(gap)} Vorsprung vor ${list(seconds.map(name))}`;
  const winLine = `Den Abend gewinnt ${name(w)} mit ${formatPoints(top)}.`;

  // Wie der Sieg zustande kam.
  const since1 = since === 1 && lastPlayed > 1;
  add('sieg', 1, [`${won} den Abend`, `${name(w)} holt den Sieg`, `Der Abend geht an ${name(w)}`], since1 ? `Am Ende ${lead}.` : `Seit ${xLabels[since]} vorn, am Ende ${lead}.`);
  if (gap <= CLOSE) add('knapp', 8, [`${won} hauchdünn`, `${name(w)} rettet den Sieg ins Ziel`, 'Ein Sieg um Haaresbreite'], `${name(w)} hat am Ende nur ${lead}.`);
  if (gap >= Math.max(5, 1.3 * usual))
    add('davon', 3, [`${name(w)} zieht allen davon`, `${name(w)} spielt in einer eigenen Liga`, `Niemand hält mit ${name(w)} mit`, `${name(w)} lässt allen das Nachsehen`], `Am Ende ${lead}.`);
  if (since1) add('start-ziel', 5, [`${name(w)} führt vom ersten Spiel an`, `Start-Ziel-Sieg für ${name(w)}`, `${name(w)} gibt die Führung nie her`], `Am Ende ${lead}.`);
  else if (since > 0.8 * lastPlayed && lastPlayed >= 8)
    add('endspurt', 4, [`${won} auf der Zielgeraden`, `${name(w)} setzt zum Endspurt an`, `${name(w)} fängt alle noch ab`], `Erst ab ${xLabels[since]} dauerhaft vorn, am Ende ${lead}.`);
  const low = Math.min(...lines[w]!.map((p) => p.y));
  if (low <= -Math.max(3, 0.6 * usual) && top - low >= 8)
    add('gedreht', 3, [`${name(w)} dreht den Abend`, `${name(w)} kommt aus dem Keller`, oneWord(name(w)) ? `${name(w)} gelingt die Aufholjagd` : `${name(w)} schafft die Aufholjagd`], `Von ${formatPoints(low)} noch auf ${formatPoints(top)} gekommen.`);
  const half = Math.floor(lastPlayed / 2);
  if (half >= 4 && others.every((p) => lines[p]![half]!.y > lines[w]![half]!.y))
    add('von-hinten', 5, ['Vom letzten Platz zum Sieg', `${name(w)} rollt das Feld von hinten auf`], `Zur Halbzeit liegt ${name(w)} mit ${formatPoints(lines[w]![half]!.y)} noch ganz hinten, am Ende stehen ${formatPoints(top)}.`);

  // Das Feld.
  if (top > 0 && others.every((p) => s.totals[p]! < 0)) add('allein-im-plus', 2, [`Nur ${name(w)} im Plus`, `${name(w)} kassiert alle ab`], `${formatPoints(top)} am Ende, alle anderen stehen im Minus.`);
  const minus = everyone.filter((p) => s.totals[p]! < 0);
  if (minus.length === 1) {
    const p = minus[0]!;
    add('zeche', 3, [`${name(p)} zahlt die Zeche`, `Nur ${name(p)} im Minus`], `${formatPoints(s.totals[p]!)} am Ende, sonst steht niemand im Minus. ${winLine}`);
  }
  const third = ranked[2]!;
  if (gap > CLOSE && gap <= 0.4 * usual && ranked[1]! - third >= Math.max(5, usual))
    add('zweikampf', 5, [`Zweikampf zwischen ${list([name(w), name(seconds[0]!)])}`, `${name(w)} vor ${name(seconds[0]!)}, der Rest schaut zu`], `Am Ende ${lead}, Platz drei liegt ${points(top - third)} zurück.`);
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
  if (key) add('schluesselrunde', 5, [`Runde ${key.game + 1} entscheidet den Abend`, 'Eine Runde stellt alles auf den Kopf'], `Ohne Runde ${key.game + 1} hätte ${name(key.without![0]!)} gewonnen. ${winLine}`);
  const best = Math.max(...scores.flat());
  const catches = scores.flatMap((g, i) => g.flatMap((n, p) => (n === best ? [{ p, i }] : [])));
  if (lastPlayed >= 4 && catches.length === 1 && best >= 8) {
    const { p, i } = catches[0]!;
    add('fang', 2, [`${name(p)} landet den dicksten Fang`, `${name(p)} räumt in Runde ${i + 1} ab`], `${formatPoints(best)} auf einen Schlag, mehr gab es in keiner anderen Runde. ${winLine}`);
  }

  // Die anderen am Tisch.
  for (const p of others) {
    const ys = lines[p]!.map((l) => l.y);
    const final = s.totals[p]!;
    const high = Math.max(...ys);
    const peak = ys.lastIndexOf(high);
    if (peak >= lastPlayed / 3 && leaders(at(peak)).join() === String(p) && high - final >= Math.max(6, usual))
      add('verspielt', 4, [`${name(p)} verspielt die Führung`, `${name(p)} bricht am Ende ein`, oneWord(name(p)) ? `${name(p)} geht am Ende die Puste aus` : `${name(p)} kommt am Ende aus der Puste`, `${name(p)} hat den Sieg schon in der Hand`], `Nach ${xLabels[peak]} noch mit ${formatPoints(high)} vorn, am Ende ${formatPoints(final)}. ${winLine}`);
    const fails = gap <= Math.max(CLOSE, 0.3 * usual) ? 'scheitert nur knapp' : 'reicht nicht';
    const deep = Math.min(...ys);
    if (deep <= -Math.max(3, 0.8 * usual) && final > 0 && final - deep >= Math.max(8, 1.5 * usual) && seconds.includes(p))
      add('zu-spaet', 4, [`${name(p)} kommt zu spät in Fahrt`, oneWord(name(p)) ? `${genitive(name(p))} Aufholjagd ${fails}` : `Aufholjagd von ${name(p)} ${fails}`], `Von ${formatPoints(deep)} noch auf ${formatPoints(final)} gekommen. ${winLine}`);
  }

  // Besser als sonst am Stammtisch. Ein Schnitt je Runde schwankt in kurzen Partien stärker; geteilt durch die Wurzel sind sie vergleichbar.
  const played = s.games.filter(isPlayed).length;
  past?.forEach((own, p) => {
    if (!own || !played) return;
    const form = own.map((x) => x.points / Math.sqrt(x.deals));
    const mean = form.reduce((a, x) => a + x, 0) / form.length;
    const spread = Math.sqrt(form.reduce((a, x) => a + (x - mean) ** 2, 0) / form.length);
    const today = s.totals[p]!;
    const now = today / played;
    const usually = own.reduce((a, x) => a + x.points, 0) / own.reduce((a, x) => a + x.deals, 0);
    const perRound = (n: number) => signed(Math.round(n * 10) / 10, (x) => decimal(x));
    if (today > 0 && now - usually >= 0.2 && today / Math.sqrt(played) >= mean + 1.3 * spread)
      add('bestform', 6, [`${name(p)} wächst über sich hinaus`, `${name(p)} ist in Bestform`, `${name(p)} spielt so gut wie selten`], `${perRound(now)} Punkte je Runde, sonst am Stammtisch im Schnitt ${perRound(usually)}.${p === w ? '' : ` ${winLine}`}`);
    const dry = own.length - 1 - own.map((x) => x.won).lastIndexOf(true);
    if (p === w && dry >= 5 && dry < own.length) add('endlich', 6, [`${won} endlich wieder`, `${name(w)} beendet die Durststrecke`], `Der erste Sieg am Stammtisch nach ${dry} Partien ohne. Am Ende ${lead}.`);
  });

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
  feat('soli', 4, (f) => f.soloWon, often(2, 0.05), (p) => [`${name(p)} spielt am liebsten allein`, `${name(p)} räumt mit Soli ab`], (f) => `${f.soloWon} Soli gewonnen.`);
  feat('fuechse', 4, (f) => f.foxes, often(3, 0.08), (p) => [`${name(p)} geht auf Fuchsjagd`, `Kein Fuchs ist vor ${name(p)} sicher`], (f) => `${f.foxes} Füchse gefangen.`);
  feat('verlorene-fuechse', 3, (f) => f.foxesLost, often(3, 0.08), (p) => [`${name(p)} und die verlorenen Füchse`, `${name(p)} verliert einen Fuchs nach dem anderen`], (f) => `${f.foxesLost} Füchse an die Gegner verloren.`);
  feat('karlchen', 4, (f) => f.karlchen, often(2, 0.05), (p) => [`${name(p)} und Karlchen: ein starkes Paar`, `Karlchen hält zu ${name(p)}`], (f) => `${f.karlchen}-mal mit Karlchen den letzten Stich geholt.`);
  feat('doppelkoepfe', 4, (f) => f.doppelkoepfe, often(2, 0.05), (p) => [`${name(p)} sammelt Doppelköpfe`, `Die fetten Stiche gehen an ${name(p)}`], (f) => `${f.doppelkoepfe} Doppelköpfe geholt.`);
  feat('serie', 4, (f) => f.streak, often(4, 0.1), (p) => [`${name(p)} ist nicht zu stoppen`, `${name(p)} hat einen Lauf`], (f) => `${f.streak} Runden in Folge gewonnen.`);
  feat('ansagen', 3, (f) => (f.announcedWon >= 0.75 * f.announced ? f.announcedWon : 0), often(3, 0.15), (p) => [`${name(p)} sagt an und liefert`, `${name(p)} hält Wort`], (f) => `In ${f.announced} Runden angesagt, ${f.announcedWon === f.announced ? 'alle' : `${f.announcedWon} davon`} gewonnen.`);
  return stories;
}
