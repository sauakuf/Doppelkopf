import { type GameState, type SessionGame, type SessionState, cardId, replayReport, roundPoints } from '@doppelkopf/engine';
import type { ChartPoint } from './components/LineChart';
import { decimal } from './format';
import { formatPoints } from './points';

/** Rückblick auf den Abend: Punktekurve, Wendepunkte und Titel einer Spielrunde. Reine Funktionen, auf jedem Gerät dasselbe Ergebnis. */

export const isPlayed = (g: SessionGame) => g.report.result.scoring !== 'kein-spiel';

/** Ab zwei gespielten Spielen gibt es etwas zu erzählen; nachgespielte Blätter sind kein Abend. */
export const hasEvening = (s: SessionState): boolean => !s.replay && s.games.filter(isPlayed).length >= 2;

/** Punkte je Spiel und Teilnehmer; null: setzt aus. */
export const scoresOf = (s: SessionState, g: SessionGame): (number | null)[] =>
  s.players.map((_, p) => {
    const seat = g.seatPlayers.indexOf(p);
    return seat < 0 ? null : g.report.result.scores[seat]!;
  });

export interface Curve {
  /** Je Teilnehmer der Stand nach jedem Spiel, x = 0 ist der Start. */
  lines: ChartPoint[][];
  xLabels: string[];
}

/** Punktestand nach jedem Spiel. Am Ende steht genau der Endstand, ein Pflichtsolo-Ausgleich bekommt dafür eine eigene Stelle. */
export function eveningCurve(s: SessionState): Curve {
  const sum = s.players.map(() => 0);
  const lines: ChartPoint[][] = s.players.map(() => [{ x: 0, y: 0 }]);
  const xLabels = ['Start'];
  const add = (label: string, points: readonly (number | null)[]) => {
    const x = xLabels.length;
    xLabels.push(label);
    points.forEach((n, p) => {
      sum[p] = roundPoints(sum[p]! + (n ?? 0));
      lines[p]!.push({ x, y: sum[p]!, note: n === null ? 'setzt aus' : formatPoints(n) });
    });
  };
  s.games.forEach((g, i) => add(`Runde ${i + 1}`, scoresOf(s, g)));
  const rest = s.totals.map((t, p) => roundPoints(t - sum[p]!));
  if (rest.some((n) => n !== 0)) add('Pflichtsolo-Ausgleich', rest);
  return { lines, xLabels };
}

/** Teilnehmer mit dem höchsten Stand (mehrere bei Gleichstand). */
export function leaders(totals: readonly number[]): number[] {
  const top = Math.max(...totals.map(roundPoints));
  return totals.flatMap((t, p) => (roundPoints(t) === top ? [p] : []));
}

/** „Ben gewinnt mit +12“ oder „Gleichstand mit +12“. */
export function winnerLine(totals: readonly number[], me: number, name: (p: number) => string): string {
  const first = leaders(totals);
  const top = formatPoints(totals[first[0]!]!);
  return first.length > 1 ? `Gleichstand mit ${top}` : `${name(first[0]!)} ${first[0] === me ? 'gewinnst' : 'gewinnt'} mit ${top}`;
}

export interface TurningPoint {
  /** Index in `session.games`. */
  game: number;
  /** Abstand zwischen dem besten und dem schlechtesten Ergebnis dieses Spiels. */
  swing: number;
  /** Wer ohne dieses Spiel vorn gelegen hätte, falls das jemand anderes gewesen wäre. */
  without: number[] | null;
  /** Wer mit diesem Spiel allein die Führung übernimmt, und ob sie bis zum Schluss hält. */
  lead: { player: number; kept: boolean } | null;
  /** Das Spiel mit dem größten Ausschlag des Abends (allein). */
  biggest: boolean;
}

/**
 * Die Spiele, die den Abend entschieden haben (höchstens drei und höchstens jedes zweite), in der Reihenfolge des
 * Abends. Am meisten zählt, ob ohne das Spiel jemand anderes gewonnen hätte, dann die endgültige Übernahme der
 * Führung, dann der Ausschlag in Punkten.
 */
export function turningPoints(s: SessionState, max = 3): TurningPoint[] {
  const { lines } = eveningCurve(s);
  const at = (x: number) => leaders(lines.map((l) => l[x]!.y));
  const last = lines[0]!.length - 1;
  const winners = leaders(s.totals);
  const swings = s.games.map((g) => Math.max(...g.report.result.scores) - Math.min(...g.report.result.scores));
  const top = Math.max(...swings);
  // Wer führt allein? Bei Gleichstand gilt die alte Führung weiter, bis jemand allein vorbeizieht.
  let holder: number | null = null;
  const takes = new Map<number, number>();
  for (let x = 1; x <= last; x++) {
    const now = at(x);
    if (now.length === 1 && now[0] !== holder) takes.set(x, (holder = now[0]!));
  }
  const lastTake = Math.max(...takes.keys());
  const all = s.games.map((g, i): TurningPoint & { weight: number } => {
    const pts = scoresOf(s, g);
    const alt = leaders(s.totals.map((t, p) => t - (pts[p] ?? 0)));
    const without = alt.join() === winners.join() ? null : alt;
    const taker = takes.get(i + 1);
    const lead = taker === undefined ? null : { player: taker, kept: i + 1 === lastTake && winners.includes(taker) };
    const swing = swings[i]!;
    return {
      game: i,
      swing,
      without,
      lead,
      biggest: swing === top && swings.filter((x) => x === top).length === 1,
      weight: swing / (top || 1) + (without ? 1 : 0) + (lead?.kept ? 0.75 : lead && i > 0 ? 0.25 : 0),
    };
  });
  const count = Math.min(max, Math.floor(s.games.filter(isPlayed).length / 2));
  return all
    .filter((t) => t.swing > 0)
    .sort((a, b) => b.weight - a.weight || b.game - a.game)
    .slice(0, count)
    .sort((a, b) => a.game - b.game)
    .map(({ weight: _, ...t }) => t);
}

const list = (names: readonly string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} und ${names.at(-1)}`);

/** Warum das Spiel ein Wendepunkt ist, in ein oder zwei Sätzen. `name` liefert „Du“ für den Menschen an diesem Gerät. */
export function turningText(t: TurningPoint, s: SessionState, name: (p: number) => string): string {
  const out: string[] = [];
  const verb = (p: number, du: string, er: string) => (name(p) === 'Du' ? du : er);
  if (t.lead?.kept) out.push(`${name(t.lead.player)} ${verb(t.lead.player, 'übernimmst', 'übernimmt')} die Führung und ${verb(t.lead.player, 'wirst', 'wird')} nicht mehr überholt.`);
  else if (t.lead && t.game > 0) out.push(`${name(t.lead.player)} ${verb(t.lead.player, 'übernimmst', 'übernimmt')} die Führung.`);
  if (t.without) {
    const [p] = t.without;
    if (t.without.length > 1) {
      const names = t.without.map(name);
      out.push(`Ohne diese Runde ${names.includes('Du') ? 'lägt' : 'lägen'} ${list(names.map((n) => (n === 'Du' ? 'du' : n)))} am Ende gleichauf vorn.`);
    } else {
      const shared = leaders(s.totals).includes(p!) ? 'allein ' : '';
      out.push(`Ohne diese Runde ${verb(p!, 'hättest du', `hätte ${name(p!)}`)} den Abend ${shared}gewonnen.`);
    }
  }
  if (out.length < 2 && t.biggest) out.push('Der größte Ausschlag des Abends.');
  if (!out.length) out.push(`${decimal(t.swing)} Punkte Unterschied in einer einzigen Runde.`);
  return out.join(' ');
}

/** Was ein Teilnehmer an dem Abend gemacht hat. Abgebrochene Spiele zählen nur für die Punkte. */
export interface Facts {
  games: number;
  tricks: number;
  eyes: number;
  foxes: number;
  foxesLost: number;
  karlchen: number;
  doppelkoepfe: number;
  announced: number;
  announcedWon: number;
  soloWon: number;
  /** Spiele zu zweit in einer Partei. */
  partnered: number;
  partneredWon: number;
  armutTaken: number;
  hochzeiten: number;
  /** Längste Folge gewonnener Spiele. */
  streak: number;
  /** Tiefster und höchster Stand (auch der Start mit 0) und Endstand. */
  low: number;
  high: number;
  final: number;
}

const FOX_KEYS = ['fuchs', 'fuchs-am-schwanz'];

function replayed(g: SessionGame): GameState | null {
  try {
    return replayReport(g.report);
  } catch {
    return null;
  }
}

/** Dafür wird jedes Spiel nachgespielt; Schlagzeile, Bild und Titel fragen nacheinander nach derselben Partie. */
const factsOf = new WeakMap<SessionState, Facts[]>();

export function eveningFacts(s: SessionState): Facts[] {
  let facts = factsOf.get(s);
  if (!facts) factsOf.set(s, (facts = collectFacts(s)));
  return facts;
}

function collectFacts(s: SessionState): Facts[] {
  const { lines } = eveningCurve(s);
  const facts = lines.map((l, p): Facts => {
    const ys = l.map((x) => x.y);
    return { games: 0, tricks: 0, eyes: 0, foxes: 0, foxesLost: 0, karlchen: 0, doppelkoepfe: 0, announced: 0, announcedWon: 0, soloWon: 0, partnered: 0, partneredWon: 0, armutTaken: 0, hochzeiten: 0, streak: 0, low: Math.min(...ys), high: Math.max(...ys), final: s.totals[p]! };
  });
  const run = s.players.map(() => 0);
  for (const sg of s.games) {
    const { result: r, contract: c, actions } = sg.report;
    if (!isPlayed(sg) || r.aborted) continue;
    const of = (seat: number) => facts[sg.seatPlayers[seat]!]!;
    sg.seatPlayers.forEach((p, seat) => {
      const f = facts[p]!;
      const party = r.parties[seat]!;
      const won = r.winner === party;
      f.games++;
      run[p] = won ? run[p]! + 1 : 0;
      f.streak = Math.max(f.streak, run[p]!);
      if (actions.some((a) => a.type === 'announce' && a.seat === seat)) {
        f.announced++;
        if (won) f.announcedWon++;
      }
      if (r.parties.filter((x) => x === party).length === 2) {
        f.partnered++;
        if (won) f.partneredWon++;
      }
      if (won && c.type === 'solo' && c.soloist === seat && (!r.bonn || r.bonn.seat === seat)) f.soloWon++;
      if (c.type === 'armut' && c.partner === seat) f.armutTaken++;
      if (c.type === 'hochzeit' && c.hochzeiter === seat) f.hochzeiten++;
    });
    // Wer einen Stich gemacht und wer den Fuchs verloren hat, steht nicht im Ergebnis, nur in den Karten.
    const tricks = replayed(sg)?.tricks ?? [];
    for (const t of tricks) {
      of(t.winner).tricks++;
      of(t.winner).eyes += t.eyes;
    }
    // Zwei Füchse in einem Stich stehen als zwei Wertungspunkte da, verloren wird je Fuchs einmal.
    const foxTricks = new Set<number>();
    for (const it of r.items) {
      const t = it.trickNumber ? tricks[it.trickNumber - 1] : undefined;
      if (!t) continue;
      if (FOX_KEYS.includes(it.key)) {
        of(t.winner).foxes++;
        foxTricks.add(it.trickNumber!);
      }
      if (it.key === 'karlchen') of(t.winner).karlchen++;
      if (it.key === 'doppelkopf') of(t.winner).doppelkoepfe++;
    }
    for (const n of foxTricks) {
      const t = tricks[n - 1]!;
      for (const x of t.plays) if (cardId(x.card).startsWith('karo-A') && r.parties[x.seat] !== r.parties[t.winner]) of(x.seat).foxesLost++;
    }
  }
  return facts;
}

export interface Title {
  id: string;
  name: string;
  detail: string;
}

interface TitleRule {
  id: string;
  name: string;
  /** Wie besonders der Titel ist: Der seltenere gewinnt, wenn jemand mehrere haben könnte. */
  weight: number;
  /** Notfalls auch für jemanden, der darin nicht der Beste ist, damit niemand leer ausgeht. */
  soft?: boolean;
  /** Wer den höchsten Wert hat, kann den Titel bekommen; 0: kommt nicht in Frage. */
  value: (f: Facts) => number;
  detail: (f: Facts) => string;
}

const times = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`);
const furthest = (f: Facts) => Math.max(f.high, -f.low);

export const TITLES: readonly TitleRule[] = [
  { id: 'zaungast', name: 'Zaungast', weight: 20, value: (f) => (f.games === 0 ? 1 : 0), detail: () => 'Heute keine Runde mitgemacht' },
  { id: 'solo', name: 'Solokönig', weight: 10, value: (f) => f.soloWon, detail: (f) => `${times(f.soloWon, 'Ein Solo', 'Soli')} gewonnen` },
  { id: 'fuchs', name: 'Fuchsschreck', weight: 10, value: (f) => f.foxes, detail: (f) => `${times(f.foxes, 'Einen Fuchs', 'Füchse')} gefangen` },
  { soft: true, id: 'comeback', name: 'Comeback des Abends', weight: 9, value: (f) => (f.low < 0 && f.final - f.low >= 8 ? f.final - f.low : 0), detail: (f) => `Von ${formatPoints(f.low)} noch auf ${formatPoints(f.final)} gekommen` },
  { id: 'mutig', name: 'Der Mutige', weight: 9, value: (f) => (f.announced >= 2 ? f.announced : 0), detail: (f) => `In ${f.announced} Runden angesagt, ${['keine', 'eine'][f.announcedWon] ?? f.announcedWon} davon gewonnen` },
  { id: 'retter', name: 'Retter', weight: 9, value: (f) => (f.partneredWon >= 2 ? Math.max(0, 2 * f.partneredWon - f.partnered) : 0), detail: (f) => `Als Partner ${f.partneredWon} von ${f.partnered} Runden gewonnen` },
  { soft: true, id: 'karlchen', name: 'Karlchens Liebling', weight: 9, value: (f) => f.karlchen, detail: (f) => `${f.karlchen === 1 ? 'Einmal' : `${f.karlchen}-mal`} mit Karlchen den letzten Stich geholt` },
  { soft: true, id: 'doppelkopf', name: 'Doppelkopf-Sammler', weight: 8, value: (f) => f.doppelkoepfe, detail: (f) => `${times(f.doppelkoepfe, 'Einen Doppelkopf', 'Doppelköpfe')} geholt` },
  { soft: true, id: 'serie', name: 'Serientäter', weight: 8, value: (f) => (f.streak >= 3 ? f.streak : 0), detail: (f) => `${f.streak} Runden in Folge gewonnen` },
  { soft: true, id: 'armut', name: 'Samariter', weight: 8, value: (f) => f.armutTaken, detail: (f) => `${times(f.armutTaken, 'Eine Armut', 'Armuten')} mitgenommen` },
  { soft: true, id: 'hochzeit', name: 'Hochzeiter', weight: 6, value: (f) => f.hochzeiten, detail: (f) => `${times(f.hochzeiten, 'Eine Hochzeit', 'Hochzeiten')} gefeiert` },
  { soft: true, id: 'pech', name: 'Pechvogel', weight: 6, value: (f) => f.foxesLost, detail: (f) => `${times(f.foxesLost, 'Einen Fuchs', 'Füchse')} an die Gegner verloren` },
  { soft: true, id: 'achterbahn', name: 'Achterbahnfahrer', weight: 5, value: (f) => (f.low <= -3 && f.high >= 3 && f.high - f.low >= 10 ? f.high - f.low : 0), detail: (f) => `Zwischen ${formatPoints(f.low)} und ${formatPoints(f.high)} unterwegs` },
  { soft: true, id: 'stiche', name: 'Stichesammler', weight: 5, value: (f) => (f.games ? f.tricks / f.games : 0), detail: (f) => `Im Schnitt ${decimal(f.tricks / f.games)} Stiche je Runde` },
  { id: 'ruhig', name: 'Stilles Wasser', weight: 5, value: (f) => (f.games >= 4 && f.announced === 0 ? 1 : 0), detail: () => 'Den ganzen Abend nichts angesagt' },
  { soft: true, id: 'fels', name: 'Fels in der Brandung', weight: 4, value: (f) => (f.games ? 1 / (1 + furthest(f)) : 0), detail: (f) => `Nie weiter als ${times(furthest(f), 'einen Punkt', 'Punkte').replace('.', ',')} von der Null entfernt` },
  { soft: true, id: 'augen', name: 'Punktesammler', weight: 4, value: (f) => (f.games ? f.eyes / f.games : 0), detail: (f) => `Im Schnitt ${decimal(f.eyes / f.games, 0)} der 240 Punkte je Runde` },
];

/** Falls für jemanden kein Titel übrig bleibt (nur bei sehr kurzen Abenden oder großen Tischen). */
const COMPANY = (f: Facts): Title => ({ id: 'gesellschaft', name: 'Gute Gesellschaft', detail: `${times(f.games, 'Eine Runde', 'Runden')} mitgespielt` });

/**
 * Genau ein Titel je Teilnehmer, keiner doppelt. Einen Titel bekommt, wer darin der Beste ist (bei Gleichstand einer
 * davon); nur wer sonst leer ausginge, bekommt einen `soft`-Titel, in dem ein anderer noch besser war. Verteilt wird so, dass möglichst jeder einen hat und die Titel zusammen möglichst besonders sind.
 */
export function eveningTitles(facts: readonly Facts[]): Title[] {
  // Beste Verteilung je Menge schon versorgter Teilnehmer (Bitmaske), Titel für Titel.
  let best = new Map<number, { score: number; got: (TitleRule | undefined)[] }>([[0, { score: 0, got: [] }]]);
  for (const rule of TITLES) {
    const values = facts.map(rule.value);
    const top = Math.max(...values);
    if (top <= 0) continue;
    // Vorsprung vor dem Zweiten: Je deutlicher, desto besser passt der Titel.
    const second = [...values].sort((a, b) => b - a)[1] ?? 0;
    const scores = values.map((v) => (v === top ? 100 + rule.weight + 2 * (1 - second / top) : rule.soft && v > 0 ? 50 + 10 * (v / top) : 0));
    const next = new Map(best);
    for (const [mask, cur] of best) {
      scores.forEach((score, p) => {
        if (!score || mask & (1 << p)) return;
        const to = mask | (1 << p);
        if (cur.score + score <= (next.get(to)?.score ?? 0)) return;
        const got = [...cur.got];
        got[p] = rule;
        next.set(to, { score: cur.score + score, got });
      });
    }
    best = next;
  }
  const { got } = [...best.values()].reduce((a, b) => (b.score > a.score ? b : a));
  return facts.map((f, p) => {
    const rule = got[p];
    return rule ? { id: rule.id, name: rule.name, detail: rule.detail(f) } : COMPANY(f);
  });
}
