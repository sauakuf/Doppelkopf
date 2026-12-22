import type { Card } from '@doppelkopf/skat-engine';
import type { Contract, GameResult, SchafkopfLevel, SkSuit } from '@doppelkopf/schafkopf-engine';
import { type SkatDeck, skatCardLabel, skatCardSrc } from '../skat/cards';

/** Bayerische Namen fürs deutsche Blatt; beim französischen bleibt alles, wie man es von Skat kennt. */
const SUIT_DE: Record<SkSuit, string> = { kreuz: 'Eichel', pik: 'Gras', herz: 'Herz', karo: 'Schellen' };
const SUIT_FR: Record<SkSuit, string> = { kreuz: 'Kreuz', pik: 'Pik', herz: 'Herz', karo: 'Karo' };
const RANK_DE: Partial<Record<Card['rank'], string>> = { A: 'Sau', '10': 'Zehn', K: 'König', D: 'Ober', B: 'Unter', '9': 'Neun', '8': 'Acht', '7': 'Sieben' };

export const suitLabel = (s: SkSuit, deck: SkatDeck): string => (deck === 'deutsch' ? SUIT_DE : SUIT_FR)[s];
export const cardLabel = (c: Card, deck: SkatDeck): string => (deck === 'deutsch' ? `${SUIT_DE[c.suit as SkSuit]}-${RANK_DE[c.rank]}` : skatCardLabel(c, deck));
/** Kartenbild; im deutschen Blatt heißt das Ass hier Sau statt Daus. */
export const cardSrc = (c: Card, deck: SkatDeck): string => skatCardSrc(c, deck).replace('Daus', 'Sau');

/** „Ober und Unter“ bzw. „Damen und Buben“. */
export const highNames = (deck: SkatDeck) => (deck === 'deutsch' ? { ober: 'Ober', unter: 'Unter', ass: 'Sau', dasAss: 'die Sau', einAss: 'eine Sau', gerufen: 'Die gerufene Sau' } : { ober: 'Damen', unter: 'Buben', ass: 'Ass', dasAss: 'das Ass', einAss: 'ein Ass', gerufen: 'Das gerufene Ass' });

export const calledLabel = (suit: SkSuit, deck: SkatDeck): string => cardLabel({ suit, rank: 'A' }, deck);

export function contractLabel(c: Contract, deck: SkatDeck): string {
  if (c.type === 'ruf') return `Rufspiel auf ${calledLabel(c.suit, deck)}`;
  const name = c.type === 'wenz' ? 'Wenz' : c.type === 'geier' ? 'Geier' : `${suitLabel(c.suit, deck)}-Solo`;
  return c.tout ? `${name} Tout` : name;
}

export const LEVEL_LABEL: Record<SchafkopfLevel, string> = { leicht: 'Einsteiger', mittel: 'Könner', schwer: 'Meister' };
export const LEVEL_TEXT: Record<SchafkopfLevel, string> = {
  leicht: 'spielt nach Faustregeln und sagt nie Kontra',
  mittel: 'probiert einige mögliche Kartenverteilungen durch',
  schwer: 'probiert sehr viele Verteilungen durch und rechnet die letzten Stiche genau aus',
};

const list = (names: string[]) => names.join(' und ');

/** Ergebnis in einem Satz; `name(seat)` liefert „Du“ für den Menschen. */
export function resultText(r: Pick<GameResult, 'type' | 'contract' | 'declarer' | 'partner' | 'won' | 'partyEyes' | 'ramsch' | 'eyes' | 'schneider' | 'schwarz'>, name: (s: number) => string, deck: SkatDeck): string {
  if (r.type === 'eingepasst') return 'Alle haben gepasst. Das Spiel wird neu gegeben.';
  if (r.type === 'ramsch') {
    const { durchmarsch, loser, jungfrau } = r.ramsch!;
    if (durchmarsch !== null) return `Durchmarsch! ${name(durchmarsch)} ${name(durchmarsch) === 'Du' ? 'hast' : 'hat'} alle Stiche gemacht.`;
    return `Ramsch: ${name(loser!)} ${name(loser!) === 'Du' ? 'verlierst' : 'verliert'} mit ${r.eyes[loser!]} Augen.${jungfrau.length ? ` Ohne Stich: ${list(jungfrau.map(name))}.` : ''}`;
  }
  const names = [r.declarer!, ...(r.partner === null ? [] : [r.partner])].map(name);
  const verb = names.length > 1 ? (names.includes('Du') ? (r.won ? 'gewinnt' : 'verliert') : r.won ? 'gewinnen' : 'verlieren') : names[0] === 'Du' ? (r.won ? 'gewinnst' : 'verlierst') : r.won ? 'gewinnt' : 'verliert';
  // „Du“ steht vorn: „Du und Resi gewinnt …“.
  if (names[1] === 'Du') names.reverse();
  return `${list(names)} ${verb} ${contractLabel(r.contract!, deck)} mit ${r.partyEyes} Augen${r.schwarz ? ', schwarz' : r.schneider ? ', Schneider' : ''}.`;
}

/** Wie sich der Spielwert zusammensetzt, z. B. „Rufspiel 10 + 3 Laufende 30 + Schneider 10, Kontra ×2“. */
export function valueText(r: GameResult, soloValue: number): string {
  if (r.type === 'ramsch') return r.ramsch!.durchmarsch !== null ? 'Durchmarsch 40' : `Ramsch 10${r.ramsch!.jungfrau.length ? ` ×${2 ** r.ramsch!.jungfrau.length} (ohne Stich)` : ''}`;
  const c = r.contract!;
  const base = c.type === 'ruf' ? 10 : soloValue;
  const kontra = r.kontraFactor > 1 ? `, ${r.kontraFactor > 2 ? 'Re ×4' : 'Kontra ×2'}` : '';
  if (r.sie) return `Sie: ${base} ×4${kontra}`;
  const tout = c.type !== 'ruf' && !!c.tout;
  const parts = [`${{ ruf: 'Rufspiel', wenz: 'Wenz', geier: 'Geier', solo: 'Solo' }[c.type]} ${base}`];
  if (r.laufende) parts.push(`${r.laufende} Laufende ${r.laufende * 10}`);
  if (!tout && r.schneider) parts.push('Schneider 10');
  if (!tout && r.schwarz) parts.push('Schwarz 10');
  return `${parts.join(' + ')}${tout ? ', Tout ×2' : ''}${kontra}`;
}

