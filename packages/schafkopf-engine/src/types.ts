import type { Card, CardId } from '@doppelkopf/skat-engine';

/** Farben im Schafkopf: Eichel (Kreuz), Gras (Pik), Herz, Schellen (Karo). */
export type SkSuit = 'kreuz' | 'pik' | 'herz' | 'karo';
/** Reihenfolge der Farben, von hoch nach niedrig (zählt bei Obern und Untern). */
export const SK_SUITS: readonly SkSuit[] = ['kreuz', 'pik', 'herz', 'karo'];
/** Farben, deren Ass (Sau) man rufen kann: alle außer Herz. */
export const CALL_SUITS: readonly SkSuit[] = ['kreuz', 'pik', 'karo'];

/** Sitz 0–3 im Uhrzeigersinn, zugleich der Tischspieler. */
export type Seat = number;
export const PLAYERS = 4;
export const HAND_SIZE = 8;
export const SEATS: readonly Seat[] = [0, 1, 2, 3];
export const nextSeat = (s: Seat): Seat => (s + 1) % PLAYERS;

/** Was der Spieler ansagt. */
export type Contract =
  /** Rufspiel (Sauspiel): Wer das Ass von `suit` hat, ist heimlich Partner. */
  | { type: 'ruf'; suit: SkSuit }
  /** Nur die Unter (Buben) sind Trumpf. */
  | { type: 'wenz'; tout?: boolean }
  /** Nur die Ober (Damen) sind Trumpf (Hausregel). */
  | { type: 'geier'; tout?: boolean }
  /** Ober, Unter und die Farbe `suit` sind Trumpf. */
  | { type: 'solo'; suit: SkSuit; tout?: boolean };

export type KontraLevel = 'kontra' | 're';

export interface RuleSet {
  /** Geier (nur Ober sind Trumpf) erlaubt. */
  geier: boolean;
  /** Passen alle: neu geben oder Ramsch. */
  allPass: 'neu' | 'ramsch';
  /** Kontra und Re erlaubt. */
  kontra: boolean;
  /** Grundwert von Wenz, Geier und Solo (Rufspiel, Schneider, Schwarz und Laufende zählen je 10). */
  soloValue: 20 | 50;
  /** Revanche: Nach dem Spiel darf man dieselben Karten noch einmal verlangen, jeder mit dem Blatt seines rechten Nachbarn (fehlt: aus). */
  rematch?: boolean;
}

export const DEFAULT_RULES: RuleSet = { geier: false, allPass: 'neu', kontra: true, soloValue: 50 };

export interface GameConfig {
  rules: RuleSet;
  /** Der Geber; links von ihm sitzt der Ausspieler. */
  dealer: Seat;
}

export type GameAction =
  | { type: 'pass'; seat: Seat }
  | { type: 'declare'; seat: Seat; contract: Contract }
  | { type: 'kontra'; seat: Seat; level: KontraLevel }
  | { type: 'play'; seat: Seat; card: CardId };

export interface Play {
  seat: Seat;
  card: Card;
}

export interface Trick {
  leader: Seat;
  plays: Play[];
  winner: Seat;
  eyes: number;
}

export type Phase = 'bidding' | 'playing' | 'finished';

export interface GameResult {
  /** `eingepasst`: Alle haben gepasst, es wird neu gegeben. */
  type: 'spiel' | 'ramsch' | 'eingepasst';
  contract: Contract | null;
  declarer: Seat | null;
  partner: Seat | null;
  /** Hat die Spielerpartei gewonnen? */
  won: boolean;
  /** Augen je Sitz. */
  eyes: number[];
  tricks: number[];
  /** Augen der Spielerpartei. */
  partyEyes: number;
  schneider: boolean;
  schwarz: boolean;
  /** Laufende (0, wenn es zu wenige sind) und ob die Spielerpartei sie hatte. */
  laufende: number;
  /** Alle Ober und Unter auf einer Hand im Solo: zählt vierfach. */
  sie: boolean;
  /** 1, mit Kontra 2, mit Re 4. */
  kontraFactor: number;
  /** Punkte, die jeder Verlierer je Gewinner zahlt. */
  value: number;
  /** Punkte je Sitz, Summe 0. */
  scores: number[];
  /** Ramsch: wer verloren hat und wer alle Stiche gemacht hat. */
  ramsch?: { loser: Seat | null; durchmarsch: Seat | null; jungfrau: Seat[] };
}

export interface GameState {
  config: GameConfig;
  initialHands: Card[][];
  hands: Card[][];
  phase: Phase;
  /** Wer schon „weiter“ gesagt hat. */
  passed: Seat[];
  contract: Contract | null;
  declarer: Seat | null;
  /** Alle haben gepasst und es wird Ramsch gespielt. */
  ramsch: boolean;
  /** Im Rufspiel: Die Ruffarbe wurde angespielt, das gerufene Ass ist frei. */
  called: boolean;
  kontra: { seat: Seat; level: KontraLevel }[];
  tricks: Trick[];
  currentTrick: { leader: Seat; plays: Play[] } | null;
  turn: Seat | null;
  result: GameResult | null;
  actions: GameAction[];
}
