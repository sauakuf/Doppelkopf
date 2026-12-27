/**
 * Was die ewige Bestenliste des Stammtischs (stammtisch-rekorde.ts) über den Endstand hinaus braucht: Soli, das
 * wertvollste einzelne Spiel und wer mit wem gewonnen hat. Der Tisch zählt es am Ende einer Partie zusammen, gespeichert
 * werden nur diese Summen, keine Karten.
 */
import type { SessionState } from '@doppelkopf/engine';
import type { SessionState as SchafkopfSession } from '@doppelkopf/schafkopf-engine';
import type { SessionState as SkatSession } from '@doppelkopf/skat-engine';
import { partnerOf } from '../games/dog/engine';
import type { OnlineDog } from '../games/dog/online';

/** Ein Spiel (einmal Geben); alle Nummern sind Teilnehmer am Tisch. */
export interface DealFacts {
  /** Punkte je Teilnehmer; null: hat ausgesetzt oder saß noch nicht am Tisch. */
  scores: (number | null)[];
  /** Wer allein gespielt hat. */
  solo?: { by: number; won: boolean };
  /** Wer zu zweit zusammengespielt hat. */
  pairs: { who: [number, number]; won: boolean }[];
}

export interface RoundDetails {
  /** Je Teilnehmer; `best`: die meisten Punkte in einem einzelnen Spiel (null: nie im Plus). */
  players: { soli: number; soliWon: number; best: number | null }[];
  duos: { who: [number, number]; games: number; wins: number }[];
}

/** Gespielte Spiele, in derselben Zählung wie `dealsPlayed`. */
export function dokoDeals(s: SessionState): DealFacts[] {
  return s.games.flatMap(({ report: { result: r, contract: c }, seatPlayers }, game) => {
    if (r.scoring === 'kein-spiel') return [];
    const scores: DealFacts['scores'] = s.players.map(() => null);
    // Nach „Falsch bedient!“ abgebrochen: Es gab nur Strafpunkte.
    if (r.aborted) return [{ scores, pairs: [] }];
    // Wer einen Computer abgelöst hat, bekommt dessen Spiele nicht gutgeschrieben.
    const there = (p: number) => game >= (s.joined?.[p]?.games ?? 0);
    seatPlayers.forEach((p, seat) => there(p) && (scores[p] = r.scores[seat]!));
    const pairs = (['re', 'kontra'] as const).flatMap((party) => {
      const who = seatPlayers.filter((_, seat) => r.parties[seat] === party);
      return who.length === 2 && who.every(there) ? [{ who: who as [number, number], won: r.winner === party }] : [];
    });
    const by = c.type === 'solo' ? seatPlayers[c.soloist] : undefined;
    const won = c.type === 'solo' && r.winner === r.parties[c.soloist] && (!r.bonn || r.bonn.seat === c.soloist);
    return [{ scores, pairs, ...(by !== undefined && there(by) ? { solo: { by, won } } : {}) }];
  });
}

export function skatDeals(s: SkatSession): DealFacts[] {
  return s.games.flatMap(({ report: { result: r }, seatPlayers }) => {
    if (r.type === 'eingepasst') return [];
    const scores: DealFacts['scores'] = s.players.map(() => null);
    seatPlayers.forEach((p, seat) => (scores[p] = r.scores[seat]!));
    if (r.type !== 'spiel' || r.soloist === null) return [{ scores, pairs: [] }];
    const by = seatPlayers[r.soloist]!;
    // Skat zu fünft: Mit gerufenem Partner ist es kein Alleinspiel. Duos gibt es beim Skat keine.
    if (r.partner !== undefined) return [{ scores, pairs: [] }];
    return [{ scores, pairs: [], solo: { by, won: r.won } }];
  });
}

export function schafkopfDeals(s: SchafkopfSession): DealFacts[] {
  return s.games.map(({ type, contract, declarer, partner, won, scores }) => {
    if (type !== 'spiel' || declarer === null) return { scores: type === 'eingepasst' ? scores.map(() => null) : scores, pairs: [] };
    if (contract?.type !== 'ruf') return { scores, pairs: [], solo: { by: declarer, won } };
    if (partner === null) return { scores, pairs: [] };
    const others = scores.flatMap((_, p) => (p === declarer || p === partner ? [] : [p]));
    return { scores, pairs: [{ who: [declarer, partner], won }, { who: others as [number, number], won: !won }] };
  });
}

/** Dog hat keine Punkte, nur Partner. Jede Partie zählt einzeln. */
export function dogDeals(t: Pick<OnlineDog, 'place' | 'players' | 'teams' | 'winners'>): DealFacts[] {
  const pairs = t.place.flatMap((seat, p) => {
    const mate = partnerOf(t, seat);
    const q = mate === null ? -1 : t.place.indexOf(mate);
    return q > p ? [{ who: [p, q] as [number, number], won: !!t.winners?.includes(seat) }] : [];
  });
  return [{ scores: t.place.map(() => null), pairs }];
}

export function roundDetails(deals: readonly DealFacts[], players: number): RoundDetails {
  const out: RoundDetails = { players: Array.from({ length: players }, () => ({ soli: 0, soliWon: 0, best: null })), duos: [] };
  for (const d of deals) {
    d.scores.forEach((x, p) => {
      const o = out.players[p]!;
      if (x !== null && x > (o.best ?? 0)) o.best = x;
    });
    if (d.solo) {
      out.players[d.solo.by]!.soli++;
      if (d.solo.won) out.players[d.solo.by]!.soliWon++;
    }
    for (const { who, won } of d.pairs) {
      const [a, b] = who[0] < who[1] ? who : [who[1], who[0]];
      let duo = out.duos.find((x) => x.who[0] === a && x.who[1] === b);
      if (!duo) out.duos.push((duo = { who: [a, b], games: 0, wins: 0 }));
      duo.games++;
      if (won) duo.wins++;
    }
  }
  return out;
}
