import { type Card, type GameState, type Seat, cardId, nextGame, recordGame } from '@doppelkopf/engine';
import { type Table } from './useTable';
import { contractLabel as rawContractLabel } from './labels';

/** Vertragsbezeichnung mit „dir“ statt „Du“, wo es grammatisch nötig ist. */
export const contractLabel: typeof rawContractLabel = (c, name) =>
  rawContractLabel(c, name).replace('von Du', 'von dir').replace('Du hat', 'Du hast').replace('mit Du', 'mit dir');

export const BASE = import.meta.env.BASE_URL;

let fourColor = false;
/** Vierfarbenblatt an- oder ausschalten (Karo blau, Kreuz grün). */
export const setFourColor = (on: boolean) => {
  fourColor = on;
};
/** Bild einer Karte. Beide Exemplare einer Karte sehen gleich aus und teilen sich ein Bild (…-1.webp). */
export const faceSrc = (id: string) => `${BASE}${fourColor && (id.startsWith('karo') || id.startsWith('kreuz')) ? 'cards4' : 'cards'}/${id.replace(/-2$/, '-1')}.webp`;
export const cardSrc = (c: Card) => faceSrc(cardId(c));

export const BACK = `${BASE}cards/back.webp`;

/** Bildschirmposition eines Sitzes aus Sicht des Menschen: 0 unten, 1 links, 2 oben, 3 rechts. */
export const posOf = (seat: Seat, human: Seat) => (seat - human + 4) % 4;

export const POS = ['bottom', 'left', 'top', 'right'] as const;

/** Name eines Tischspielers (Index in `players`); der Mensch ist immer Index 0. */
/** Teilnehmer-Nummer dessen, der an diesem Gerät spielt (lokal immer 0, online der eigene Platz). */
export const myPlayer = (t: Table): number => t.next.seatPlayers[t.human]!;
export const playerName = (t: Table, p: number) => (p === myPlayer(t) ? 'Du' : t.session.players[p]!.name);

const verb = (who: string, du: string, er: string) => `${who} ${who === 'Du' ? du : er}`;

/** Wer die erste Karte legt: beim Pflichtsolo der Solist, sonst der linke Nachbar des Gebers. */
export function leadSeatOf(g: GameState): Seat {
  const c = g.contract;
  if (c?.type === 'solo' && c.pflicht) return c.soloist;
  return g.config.forcedSoloist ?? (((g.config.dealer + 1) % 4) as Seat);
}

/** Wer im laufenden und im nächsten Spiel gibt und die erste Karte legt. */
export function dealInfo(t: Table): { now: string; next: string | null } {
  const g = t.game;
  const sp = t.next.seatPlayers;
  const leadSeat = leadSeatOf(g);
  const now = `${verb(playerName(t, sp[g.config.dealer]!), 'gibst', 'gibt')}, ${verb(playerName(t, sp[leadSeat]!), 'kommst', 'kommt')} raus.`;
  let next: string | null = null;
  if (g.phase === 'finished') {
    const n = nextGame(recordGame(t.session, g, t.next));
    if (n) next = `${verb(playerName(t, n.seatPlayers[3]), 'gibst', 'gibt')}, ${verb(playerName(t, n.seatPlayers[n.config.forcedSoloist ?? 0]), 'kommst', 'kommt')} raus.`;
  } else if (!t.session.finished) {
    const n = t.session.players.length;
    // Nach einem Pflichtsolo gibt derselbe noch einmal.
    const again = g.config.forcedSoloist !== null || (g.contract?.type === 'solo' && g.contract.pflicht);
    const d = (t.session.dealer + (again ? 0 : 1)) % n;
    next = `${verb(playerName(t, d), 'gibst', 'gibt')}, ${verb(playerName(t, (d + 1) % n), 'kommst', 'kommt')} raus.`;
  }
  return { now, next };
}

export function nameOf(t: Table, seat: number): string {
  const p = t.session.players[t.next.seatPlayers[seat]!]!;
  return seat === t.human ? 'Du' : p.name;
}
