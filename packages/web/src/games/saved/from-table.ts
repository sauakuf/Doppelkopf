/**
 * Das beendete Spiel eines Tisches zum Speichern, aus Sicht von `me`. null: lässt sich nicht speichern (noch nicht
 * beendet, eingepasst, nicht mitgespielt oder aus einer älteren Version ohne die nötigen Angaben).
 */
import { cardId } from '@doppelkopf/skat-engine';
import { dealOf } from '@doppelkopf/stiche-engine';
import type { MauTable } from '../maumau/mau-table';
import type { RommeTable } from '../romme/romme-table';
import { cardId as rommeId } from '../romme/melds';
import type { SchafkopfTable } from '../schafkopf/table';
import type { Match } from '../schwimmen/engine';
import type { SkatDeck } from '../skat/card-names';
import { type BauernTable, type SkatTable, BAUERN_BOT_NAME } from '../skat/skat-table';
import type { StTable } from '../stiche/st-table';
import type { BauernStart, MauStart, RommeStart, SchafkopfStart, SchwimmenStart, SkatStart, StStart } from './hand';
import type { PlayedRound } from '../../recent-games';
import { textId } from '../../year';
import type { GameHand, Move } from './types';

/** Liste je Platz so drehen, dass `me` vorn steht. */
const turned = <T>(list: readonly T[], me: number): T[] => list.map((_, i) => list[(i + me) % list.length]!);

type Seated = { name: string; computer: boolean; level?: string };

function hand<S>(kind: GameHand['kind'], deck: SkatDeck, me: number, players: readonly Seated[], start: S, actions: readonly Move[]): GameHand<S> | null {
  const n = players.length;
  // Wer gar nicht am Zug war (gleich nach dem Geben vorbei), hat nichts nachzuspielen.
  if (!actions.some((a) => a.seat === me)) return null;
  const at = turned(players, me);
  return {
    v: 1,
    kind,
    deck,
    names: at.map((p, i) => (i === 0 ? 'Du' : p.name)),
    levels: at.map((p) => (p.computer ? (p.level ?? 'mittel') : null)),
    start,
    actions: actions.map((a) => ({ ...a, seat: (a.seat - me + n) % n })),
  };
}
const seatOf = (seat: number, me: number, n: number) => (seat - me + n) % n;

export function skatHand(t: SkatTable, player: number, deck: SkatDeck): GameHand<SkatStart> | null {
  const g = t.game;
  const me = t.next.seatPlayers.indexOf(player);
  if (g.phase !== 'finished' || me < 0 || g.result!.type === 'eingepasst') return null;
  const { seatPlayers } = t.next;
  const seated = (p: number): Seated => ({ ...t.session.players[p]!, level: t.levels[p - 1] });
  const start: SkatStart = { config: { ...g.config, dealer: seatOf(g.config.dealer, me, seatPlayers.length) as typeof g.config.dealer }, hands: turned(g.initialHands, me), skat: g.initialSkat };
  const h = hand('skat', deck, me, seatPlayers.map(seated), start, g.actions);
  // Wer ausgesetzt hat, steht hinten: Er gibt, und nach ihm richtet sich die Wertung.
  const out = t.session.players.flatMap((_, p) => (seatPlayers.includes(p) ? [] : [seated(p)]));
  return h && { ...h, names: [...h.names, ...out.map((p) => p.name)], levels: [...h.levels, ...out.map(() => null)] };
}

export function bauernHand(t: BauernTable, me: 0 | 1, deck: SkatDeck, players: readonly Seated[] = [{ name: 'Du', computer: false }, { name: BAUERN_BOT_NAME, computer: true, level: t.level }]): GameHand<BauernStart> | null {
  const g = t.game;
  if (g.phase !== 'finished' || g.result!.type === 'eingepasst') return null;
  const { hidden, open } = g.initialDeal;
  return hand('bauernskat', deck, me, players, { rules: g.config.rules, dealer: seatOf(g.config.dealer, me, 2), hidden: turned(hidden, me), open: turned(open, me) }, g.actions);
}

export function schafkopfHand(t: SchafkopfTable, me: number, deck: SkatDeck): GameHand<SchafkopfStart> | null {
  const g = t.game;
  if (g.phase !== 'finished' || me < 0 || g.result!.type === 'eingepasst') return null;
  const players = t.session.players.map((p, i) => ({ ...p, level: t.levels[i - 1] }));
  return hand('schafkopf', deck, me, players, { rules: g.config.rules, dealer: seatOf(g.config.dealer, me, players.length), hands: turned(g.initialHands, me) }, g.actions);
}

export function stHand(t: StTable, me: number): GameHand<StStart> | null {
  const g = t.game;
  if (!g.scores || me < 0) return null;
  const { hands, trumpCard } = dealOf(g);
  return hand('stiche', 'franzoesisch', me, t.players, { rules: g.rules, dealer: seatOf(g.dealer, me, hands.length), hands: turned(hands, me), trumpCard }, g.actions);
}

export function mauHand(t: MauTable, me: number, deck: SkatDeck): GameHand<MauStart> | null {
  const g = t.game;
  if (g.winner === null || me < 0 || !g.deal || !g.actions) return null;
  const players = t.players.map((p, i) => ({ ...p, level: t.levels[i] }));
  return hand('maumau', deck, me, players, { rules: g.rules, deal: { ...g.deal, hands: turned(g.deal.hands, me), dealer: seatOf(g.deal.dealer, me, players.length) } }, g.actions);
}

export function rommeHand(t: RommeTable, me: number): GameHand<RommeStart> | null {
  const g = t.game;
  if (g.winner === null || me < 0 || !g.deal || !g.actions) return null;
  const players = t.players.map((p, i) => ({ ...p, level: t.levels[i] }));
  const { hands, stock, first, dealer, seed } = g.deal;
  // 110 Karten: Als Kennungen bleibt das Blatt klein genug zum Speichern.
  const start: RommeStart = { rules: g.rules, deal: { hands: turned(hands, me).map((h) => h.map(rommeId)), stock: stock.map(rommeId), first: rommeId(first), dealer: seatOf(dealer, me, players.length), seed } };
  return hand('romme', 'franzoesisch', me, players, start, g.actions);
}

export function schwimmenHand(m: Match, me: number, deck: SkatDeck): GameHand<SchwimmenStart> | null {
  const r = m.round;
  if (r.phase !== 'finished' || me < 0 || !r.deal) return null;
  // Die Züge stehen im Verlauf; „neue Karten in die Mitte“ ergibt sich daraus von selbst.
  const actions = r.log.flatMap((e): Move[] => (e.type === 'renew' ? [] : [{ type: e.type, seat: e.seat, ...(e.type === 'swap' ? { hand: cardId(e.gave!), middle: cardId(e.took!) } : {}), ...(e.knock ? { knock: true } : {}) }]));
  // Leben vor diesem Spiel.
  const lives = m.players.map((p, i) => p.lives + (r.result!.losers.includes(i) ? 1 : 0));
  return hand('schwimmen', deck, me, m.players, { rules: m.rules, lives: turned(lives, me), dealer: seatOf(r.dealer, me, lives.length), deal: { ...r.deal, hands: turned(r.deal.hands, me) } }, actions);
}

/** Welche Runde welcher Partie gerade zu Ende ging, für „Letzte Spiele“ im Profil. */
export const partyRound = (t: { id?: string; history: readonly unknown[] }): PlayedRound => ({ party: t.id, no: t.history.length + 1 });

/** Skat hat kein Kennzeichen der Liste am Tisch: Das erste Blatt der Liste ist eins. */
export function skatRound({ session: { games }, game }: SkatTable): PlayedRound {
  const first = games[0]?.report ?? { initialHands: game.initialHands.map((h) => h.map(cardId)), initialSkat: game.initialSkat.map(cardId) };
  return { party: textId(JSON.stringify([first.initialHands, first.initialSkat])), no: games.length + 1 };
}
