import { type Card, type GameState, type Seat, cardId, dealerOf, nextGame, recordGame, sittingOut } from '@doppelkopf/engine';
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

/** Spielsitz unten am Bildschirm: der eigene; beim Zuschauen der, dem man zusieht, sonst der letzte. */
export function bottomSeat(t: Table): Seat {
  if (t.human >= 0) return t.human;
  const seat = typeof t.look === 'number' ? t.next.seatPlayers.indexOf(t.look) : -1;
  return (seat >= 0 ? seat : 3) as Seat;
}

/** Zuschauer: Liegen die Karten dieses Sitzes offen? */
export const isOpenSeat = (t: Table, seat: Seat): boolean => t.look === 'all' || (t.look !== undefined && t.next.seatPlayers[seat] === t.look);

export const POS = ['bottom', 'left', 'top', 'right'] as const;

/** Name eines Tischspielers (Index in `players`); der Mensch ist immer Index 0. */
/** Teilnehmer-Nummer dessen, der an diesem Gerät spielt (lokal immer 0, online der eigene Platz). */
export const myPlayer = (t: Table): number => t.next.seatPlayers[t.human] ?? t.me ?? 0;
export const playerName = (t: Table, p: number) => (p === myPlayer(t) ? 'Du' : t.session.players[p]!.name);

const verb = (who: string, du: string, er: string) => `${who} ${who === 'Du' ? du : er}`;

/** Wer die erste Karte legt: beim Pflichtsolo der Solist, sonst der linke Nachbar des Gebers. */
export function leadSeatOf(g: GameState): Seat {
  const c = g.contract;
  if (c?.type === 'solo' && c.pflicht) return c.soloist;
  return g.config.forcedSoloist ?? (((g.config.dealer + 1) % 4) as Seat);
}

/** Teilnehmer, die im laufenden Spiel aussetzen (ab 5 am Tisch, der Geber zuerst). */
export const sittersOf = (t: Table): number[] => sittingOut(t.session.players.length, t.next.seatPlayers);

/** „ Setzt aus: Anna.“ bzw. „ Setzen aus: Anna, Du.“; leer bei 4 am Tisch. */
function sitText(t: Table, seatPlayers: readonly number[]): string {
  const out = sittingOut(t.session.players.length, seatPlayers).map((p) => playerName(t, p));
  return out.length ? ` ${out.length === 1 ? 'Setzt' : 'Setzen'} aus: ${out.join(', ')}.` : '';
}

/** Wer im laufenden und im nächsten Spiel gibt und die erste Karte legt. */
export function dealInfo(t: Table): { now: string; next: string | null } {
  const g = t.game;
  const sp = t.next.seatPlayers;
  const n = t.session.players.length;
  const leadSeat = leadSeatOf(g);
  // Ab 5 am Tisch gibt jemand, der selbst nicht mitspielt.
  const giver = n > 4 ? dealerOf(n, sp) : sp[g.config.dealer]!;
  const now = `${verb(playerName(t, giver), 'gibst', 'gibt')}, ${verb(playerName(t, sp[leadSeat]!), 'kommst', 'kommt')} raus.${sitText(t, sp)}`;
  let next: string | null = null;
  if (g.phase === 'finished') {
    const ng = nextGame(recordGame(t.session, g, t.next));
    if (ng) next = `${verb(playerName(t, dealerOf(n, ng.seatPlayers)), 'gibst', 'gibt')}, ${verb(playerName(t, ng.seatPlayers[ng.config.forcedSoloist ?? 0]), 'kommst', 'kommt')} raus.${sitText(t, ng.seatPlayers)}`;
  } else if (!t.session.finished) {
    // Nach einem Pflichtsolo gibt derselbe noch einmal.
    const again = g.config.forcedSoloist !== null || (g.contract?.type === 'solo' && g.contract.pflicht);
    const d = (t.session.dealer + (again ? 0 : 1)) % n;
    next = `${verb(playerName(t, d), 'gibst', 'gibt')}, ${verb(playerName(t, (d + 1) % n), 'kommst', 'kommt')} raus.${sitText(t, [1, 2, 3, 4].map((i) => (d + i) % n))}`;
  }
  return { now, next };
}

export function nameOf(t: Table, seat: number): string {
  const p = t.session.players[t.next.seatPlayers[seat]!]!;
  return seat === t.human ? 'Du' : p.name;
}
