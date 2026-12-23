import { type BauernKind, type BauernResult, type Declaration, type GameKind, type GameResult, type KontraLevel, type Suit, type GameState, type Seat, BASE_VALUE, SUITS, hinterhandOf, matadors, mittelhandOf, nullValue, type Card, vorhandOf } from '@doppelkopf/skat-engine';
import { type SkatDeck, skatCardLabel, suitName } from './card-names';

export function kindName(k: GameKind | BauernKind, deck: SkatDeck): string {
  if (k === 'grand') return 'Grand';
  if (k === 'null') return 'Null';
  if (k === 'ramsch') return 'Ramsch';
  return suitName(k, deck);
}

export function declarationLabel(d: Declaration, deck: SkatDeck): string {
  const parts = [kindName(d.kind, deck)];
  if (d.hand) parts.push('Hand');
  if (d.kind !== 'null') {
    if (d.schwarz) parts.push('Schwarz angesagt');
    else if (d.schneider) parts.push('Schneider angesagt');
  }
  if (d.ouvert) parts.push('ouvert');
  if (d.ruf) parts.push(`(Ruf: ${skatCardLabel({ suit: d.ruf, rank: 'A' }, deck)})`);
  return parts.join(' ');
}

export const KONTRA_LABEL: Record<KontraLevel, string> = { kontra: 'Kontra', re: 'Re', bock: 'Bock', hirsch: 'Hirsch' };

/**
 * Mindestwert einer Ansage mit den Karten des Alleinspielers (inklusive Skat bzw. gedrückter Karten),
 * ohne Schneider/Schwarz, die erst im Spiel entstehen. Für die Überreizt-Warnung.
 */
export function minimumValue(d: Declaration, cards: readonly Card[], suits: readonly Suit[] = SUITS): number {
  if (d.kind === 'null') return nullValue(d);
  const m = Math.abs(matadors(cards, d.kind, suits));
  const level = m + 1 + (d.hand ? 1 : 0) + (d.schneider ? 1 : 0) + (d.schwarz ? 1 : 0) + (d.ouvert ? 1 : 0);
  return level * BASE_VALUE[d.kind];
}

/** Zahl mit echtem Minuszeichen. */
export const minus = (n: number) => (n < 0 ? `−${-n}` : String(n));

/** Kurzer Ergebnissatz aus Sicht des Tisches; name(seat) liefert „Du“ für den Menschen. */
export function resultText(r: GameResult, name: (s: number) => string, deck: SkatDeck): string {
  if (r.type === 'eingepasst') return 'Alle haben gepasst. Das Spiel wird neu gegeben.';
  if (r.type === 'ramsch') {
    const rm = r.ramsch!;
    if (rm.durchmarsch !== null) return `Durchmarsch! ${name(rm.durchmarsch)} ${name(rm.durchmarsch) === 'Du' ? 'hast' : 'hat'} alle Stiche gemacht.`;
    const losers = rm.losers.map(name).join(' und ');
    const eyes = r.eyes[rm.losers[0]!]!;
    const du = rm.losers.length === 1 && losers === 'Du';
    return `Ramsch: ${losers} ${du ? 'verlierst' : rm.losers.length > 1 ? 'verlieren' : 'verliert'} mit ${eyes} Augen.${rm.geschoben ? ` ${rm.geschoben}× geschoben.` : ''}${rm.jungfrau.length ? ` Jungfrau: ${rm.jungfrau.map(name).join(', ')}.` : ''}`;
  }
  const who = name(r.soloist!);
  const du = who === 'Du';
  const game = r.declaration ? declarationLabel(r.declaration, deck) : '';
  const verb = r.won ? (du ? 'gewinnst' : 'gewinnt') : du ? 'verlierst' : 'verliert';
  const partner = r.partner === undefined ? '' : name(r.partner) === 'Du' ? ' mit dir als Partner' : ` mit Partner ${name(r.partner)}`;
  let s = `${who}${partner} ${verb} ${game}`;
  if (r.declaration?.kind !== 'null') s += ` mit ${r.eyes[r.soloist!]! + (r.partner === undefined ? 0 : r.eyes[r.partner]!)} Augen`;
  if (r.ueberreizt) s += ' (überreizt)';
  else if (r.schwarz) s += ', schwarz';
  else if (r.schneider) s += ', Schneider';
  return `${s}.`;
}

export function bauernResultText(r: BauernResult, name: (s: number) => string, deck: SkatDeck): string {
  if (r.type === 'eingepasst') return 'Beide haben gepasst. Neu geben.';
  if (r.type === 'ramsch') {
    const loser = r.eyes[0] > r.eyes[1] ? 0 : r.eyes[1] > r.eyes[0] ? 1 : null;
    return loser === null ? 'Ramsch: Gleichstand.' : `Ramsch: ${name(loser)} ${name(loser) === 'Du' ? 'verlierst' : 'verliert'} mit ${r.eyes[loser]} Augen.`;
  }
  const who = name(r.declarer!);
  const du = who === 'Du';
  const verb = r.won ? (du ? 'gewinnst' : 'gewinnt') : du ? 'verlierst' : 'verliert';
  let s = `${who} ${verb} ${kindName(r.kind as BauernKind, deck)}`;
  if (r.kind !== 'null') s += ` mit ${r.eyes[r.declarer!]} Augen`;
  if (r.schwarz) s += ', schwarz';
  else if (r.schneider) s += ', Schneider';
  return `${s}.`;
}

/** Stellung zum Geber: Vorhand, Mittelhand, Hinterhand; bei mehr als drei Spielern (Skat zu fünft) sind die Plätze dazwischen gezählt. */
export function roleOf(g: GameState, s: Seat): string {
  if (s === vorhandOf(g)) return 'Vorhand';
  if (s === mittelhandOf(g)) return 'Mittelhand';
  if (s === hinterhandOf(g)) return 'Hinterhand';
  return `${((s - vorhandOf(g) + g.hands.length) % g.hands.length) + 1}. Hand`;
}
