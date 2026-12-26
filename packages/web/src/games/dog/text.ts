/** Züge bei Dog in Worten: für die Liste am Tisch, zum Vorlesen und für den Tipp. */
import { createRng } from '@doppelkopf/skat-engine';
import type { Tip } from '../TipBar';
import type { NewsLine } from '../table-feel';
import { isJoker, label, parseCard } from '../romme/melds';
import { botAction } from './bot';
import { type Action, type DogState, type Hop, type LogEntry, type PawnRef, type Rank, boardAfter, trackLength } from './engine';

/** So heißen die Karten bei Dog: nach dem, was sie zählen. Im Blatt sind es Ass, Bube, Dame und König. */
export const RANK_NAME: Record<Rank, string> = { A: '1/11', '2': '2', '3': '3', '4': '4', '5': '5', '6': '6', '7': '7', '8': '8', '9': '9', '10': '10', B: 'Tauschkarte', D: '12', K: '13' };
/** Kurz für die Auswahl beim Joker. */
export const rankSign = (r: Rank): string => (r === 'B' ? '⇄' : RANK_NAME[r]);
/** „13“, beim Joker mit dem gewählten Wert. Die Kartenfarbe zählt bei Dog nicht und steht auch nicht auf den Karten. */
export const cardText = (card: string, rank?: Rank): string => {
  const c = parseCard(card);
  return !isJoker(c) ? RANK_NAME[c.rank] : rank ? `Joker als ${RANK_NAME[rank]}` : label(c);
};
/** „die 8“, „den Joker“; hinter „mit“ „der 8“, „dem Joker“. */
const inSentence = (card: string, dative = false, rank?: Rank): string => {
  const text = cardText(card, rank);
  if (isJoker(parseCard(card))) return `${dative ? 'dem' : 'den'} ${text}`;
  return `${dative ? 'der' : 'die'} ${text}`;
};

const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} und ${xs[xs.length - 1]}` : (xs[0] ?? ''));

/** „Ingrid und eine eigene Figur“ */
export const hitNames = (s: Pick<DogState, 'players'>, hits: readonly PawnRef[], me: number): string => list([...new Set(hits.map((r) => (r.seat === me ? 'eine eigene Figur' : s.players[r.seat]!.name)))]);

/** „13 vor“, „4 zurück“, „3 ins Ziel“, „heraus“. */
export const hopText = (h: Hop & { from?: number }, L: number): string => (h.by === 0 ? 'heraus' : h.by < 0 ? `${-h.by} zurück` : h.to >= L ? ((h.from ?? 0) >= L ? `${h.by} im Ziel vor` : `${h.by} ins Ziel`) : `${h.by} vor`);

export interface Line {
  who: string;
  text: string;
}

/** Ein Eintrag der Liste; das Weitergeben der Karten steht nicht darin. */
export function logLine(s: DogState, e: LogEntry, me: number): Line | null {
  const name = (seat: number) => (seat === me ? 'Du' : s.players[seat]!.name);
  const L = trackLength(s.players.length);
  switch (e.type) {
    case 'deal':
      return { who: '', text: `Neu gegeben: ${e.cards} Karten` };
    case 'swapCards':
      return null;
    case 'fold':
      return { who: name(e.seat), text: 'kann nicht ziehen, alle Karten weg' };
    case 'discard':
      return { who: name(e.seat), text: `kann nicht ziehen, ${cardText(e.card)} weg${e.drew ? ', eine neue gezogen' : ''}` };
    case 'play': {
      const owner = (r: PawnRef) => (r.seat === me ? 'dir' : s.players[r.seat]!.name);
      const helped = e.hops.some((h) => h.seat !== e.seat) || (e.swap && e.swap.own.seat !== e.seat);
      const what = e.swap ? `${e.seat === me ? 'tauschst' : 'tauscht'} mit ${owner(e.swap.other)}` : list(e.hops.map((h) => hopText(h, L)));
      const hit = [...new Set(e.hit.map((r) => r.seat))].map((seat) => (seat === me ? 'dich' : s.players[seat]!.name));
      return { who: name(e.seat), text: `${cardText(e.card, e.rank)}: ${what}${helped ? ' für den Partner' : ''}${hit.length ? `, ${e.seat === me ? 'schickst' : 'schickt'} ${list(hit)} heim` : ''}` };
    }
  }
}

/** Neue Einträge: Die Liste ist hinten gewachsen und vorn vielleicht gekürzt. Online kommt sie jedes Mal als Kopie an. */
function freshLog(now: readonly LogEntry[], old: readonly LogEntry[]): LogEntry[] {
  const [a, b] = [old, now].map((l) => l.map((e) => JSON.stringify(e)));
  const cut = a!.findIndex((_, i) => a!.slice(i).every((e, k) => e === b![k]));
  return cut < 0 ? [...now] : now.slice(a!.length - cut);
}

/** Was seit dem Stand `before` passiert ist, zum Vorlesen. */
export function dogNews(s: DogState, before: DogState | null, me: number): NewsLine[] {
  const out = freshLog(s.log, before?.log ?? []).flatMap((e): NewsLine[] => {
    const l = logLine(s, e, me);
    return l ? [{ kind: 'seat' in e && e.seat === me ? 'own-card' : 'info', text: `${l.who ? `${l.who}: ` : ''}${l.text}.` }] : [];
  });
  if (s.phase === 'finished') out.push({ kind: 'info', text: resultText(s, me) });
  else if (s.phase === 'play' && s.turn === me && (before?.turn !== me || before.phase !== 'play')) out.push({ kind: 'info', text: 'Du bist dran.' });
  return out;
}

export function resultText(s: DogState, me: number): string {
  const w = s.winners ?? [];
  const others = w.filter((x) => x !== me).map((x) => s.players[x]!.name);
  if (!w.includes(me)) return `${list(others)} ${others.length > 1 ? 'gewinnen' : 'gewinnt'}.`;
  return others.length ? `Du gewinnst mit ${list(others)}!` : 'Du gewinnst!';
}

/** Tipp: der Zug des stärksten Computers, der nur die eigene Hand und alles Offene kennt. */
export function dogTip(s: DogState, me: number): Tip<Action> | null {
  const a = botAction(s, me, 'schwer', createRng(1000 + s.step));
  if (!a || a.type === 'fold') return null;
  const tip = (text: string) => ({ action: a, cards: [a.card], text });
  if (a.type === 'give') return tip(`${inSentence(a.card)} weitergeben`);
  if (a.type === 'discard') return tip(`${inSentence(a.card)} abwerfen`);
  const L = trackLength(s.players.length);
  if (a.move.swap) {
    const { other } = a.move.swap;
    return tip(`mit ${inSentence(a.card, true, a.rank)} tauschen, und zwar mit ${s.players[other.seat]!.name}`);
  }
  const hops = a.move.hops.map((h) => ({ ...h, from: s.pawns[h.seat]![h.pawn]! }));
  const hit = hitNames(s, boardAfter(s.pawns, a.rank, a.move).hit, me);
  return tip(`mit ${inSentence(a.card, true, a.rank)} ${hops[0]!.by === 0 ? 'eine Figur herausbringen' : `ziehen: ${list(hops.map((h) => hopText(h, L)))}`}${hit ? `, das schickt ${hit} heim` : ''}`);
}
