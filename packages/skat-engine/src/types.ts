import type { Card, CardId, Suit } from './cards.js';
import type { SkatVariant } from './format.js';

/**
 * Sitzplatz im Uhrzeigersinn, 0 bis Spielerzahl − 1. Der linke Nachbar von Sitz s ist (s + 1) % n.
 * Normales Skat hat drei Sitze (0–2).
 */
export type Seat = number;
export const SEATS: readonly Seat[] = [0, 1, 2];
export const nextSeat = (s: Seat, players = 3): Seat => (s + 1) % players;
export const seatsOf = (players: number): Seat[] => Array.from({ length: players }, (_, i) => i);

/** Spielart. Ramsch wird nur gespielt, wenn alle passen (Hausregel) oder in einer Ramschrunde. */
export type GameKind = Suit | 'grand' | 'null' | 'ramsch';

/** Was der Alleinspieler ansagt. */
export interface Declaration {
  kind: Exclude<GameKind, 'ramsch'>;
  /** Ohne Skat gespielt. */
  hand: boolean;
  /** Schneider angesagt (nur Hand, nicht bei Null). */
  schneider: boolean;
  /** Schwarz angesagt (nur Hand, schließt Schneider ein, nicht bei Null). */
  schwarz: boolean;
  /** Offen gespielt. Farbspiel und Grand ouvert nur Hand mit Schwarz angesagt. */
  ouvert: boolean;
  /**
   * Skat zu fünft mit Partner (`RuleSet.partner`): Farbe des gerufenen Asses. Wer es hat, spielt mit dem
   * Alleinspieler zusammen. Fehlt: allein.
   */
  ruf?: Suit;
}

/** Stufen von Kontra/Re: Kontra ×2, Re ×4, Bock (Supra) ×8, Hirsch (Zippe) ×16. */
export type KontraLevel = 'kontra' | 're' | 'bock' | 'hirsch';
export const KONTRA_LEVELS: readonly KontraLevel[] = ['kontra', 're', 'bock', 'hirsch'];

/** Ereignisse, die eine Bockrunde auslösen können. */
export type BockTrigger = 'kontra-verloren' | 're' | 'sechzig' | 'schneider' | 'schwarz' | 'grand-hand' | 'ueberreizt';
export const BOCK_TRIGGERS: readonly BockTrigger[] = ['kontra-verloren', 're', 'sechzig', 'schneider', 'schwarz', 'grand-hand', 'ueberreizt'];

/** Spielregeln. Standard ist die Internationale Skatordnung (ISkO); alles andere sind Hausregeln. */
export interface RuleSet {
  /** Seeger-Fabian (Turnier: ±50 je Spiel, 40 bzw. 30 je Gegenspieler bei verlorenem Spiel) oder nur der Spielwert. */
  scoring: 'seeger-fabian' | 'einfach';

  /** Ramsch, wenn alle passen. Sonst wird neu gegeben (ISkO). */
  ramsch: boolean;
  /** Ramsch: Wer keinen Stich bekommt, verdoppelt die Minuspunkte des Verlierers (je Spieler). */
  ramschJungfrau: boolean;
  /** Ramsch: Wer alle Stiche macht, gewinnt mit 120 Punkten. */
  ramschDurchmarsch: boolean;
  /**
   * Schieberamsch: Reihum ab Vorhand nimmt jeder den Skat auf und schiebt zwei Karten weiter
   * (jedes Schieben verdoppelt) oder gibt ihn ungesehen weiter.
   */
  schieberamsch: boolean;
  /** Schieberamsch: Buben dürfen mitgeschoben werden. */
  schiebenBuben: boolean;

  /**
   * Nur Skat zu fünft, wenn alle spielen: Wer das Spiel macht, darf bei Farbspiel und Grand (nicht Hand) ein
   * Ass rufen, das ihm fehlt. Der Besitzer ist sein heimlicher Partner, bis das Ass fällt. Beide zählen ihre
   * Augen zusammen; der Partner bekommt die halben Punkte des Alleinspielers.
   */
  partner: boolean;
  /**
   * Nur Skat zu fünft, wenn alle spielen: Augen (von 180), mit denen man allein gegen vier gewinnt.
   * Fehlt bei alten Spielständen: dann 91.
   */
  soloWinAt?: number;
  /** Dasselbe für den Alleinspieler mit seinem Partner zusammen. */
  partnerWinAt?: number;

  /** Kontra/Re erlaubt. */
  kontra: boolean;
  /** Wer Kontra sagen darf: jeder Gegenspieler oder nur, wer beim Reizen mindestens 18 gesagt oder gehalten hat. */
  kontraWho: 'alle' | 'gereizt';
  /** Bis wann: bis zum ersten Ausspielen oder bis zur eigenen ersten Karte. */
  kontraUntil: 'erste-karte' | 'eigene-karte';
  /** Höchste Stufe: 're' (Kontra und Re) oder 'hirsch' (mit Bock/Supra und Hirsch/Zippe). */
  kontraMax: 're' | 'hirsch';

  /** Bockrunden: Jeder gibt einmal, alle Spiele zählen doppelt. */
  bock: boolean;
  bockTriggers: Record<BockTrigger, boolean>;
  /** Mehrere Bockrunden nacheinander spielen oder gleichzeitig zählen (dann ×4, ×8 …). */
  bockStacking: 'nacheinander' | 'gleichzeitig';
  /** Nach jeder Bockrunde folgt eine Ramschrunde (nur mit `ramsch`). */
  ramschAfterBock: boolean;
  /** Revanche: Nach dem Spiel darf man dieselben Karten noch einmal verlangen, jeder mit dem Blatt seines rechten Nachbarn (fehlt: aus). */
  rematch?: boolean;
}

const triggers = (on: readonly BockTrigger[]): Record<BockTrigger, boolean> =>
  Object.fromEntries(BOCK_TRIGGERS.map((t) => [t, on.includes(t)])) as Record<BockTrigger, boolean>;

/** Internationale Skatordnung: keine Hausregeln. */
export const ISKO_RULES: RuleSet = {
  scoring: 'seeger-fabian',
  ramsch: false,
  ramschJungfrau: true,
  ramschDurchmarsch: true,
  schieberamsch: false,
  schiebenBuben: false,
  partner: false,
  soloWinAt: 61,
  partnerWinAt: 91,
  kontra: false,
  kontraWho: 'gereizt',
  kontraUntil: 'erste-karte',
  kontraMax: 're',
  bock: false,
  bockTriggers: triggers(['kontra-verloren', 're', 'sechzig']),
  bockStacking: 'nacheinander',
  ramschAfterBock: false,
};

export const DEFAULT_RULES: RuleSet = ISKO_RULES;

/** Kneipenregeln: Ramsch, Kontra/Re und Bockrunden. */
export const KNEIPE_RULES: RuleSet = { ...ISKO_RULES, ramsch: true, kontra: true, bock: true };

/** Einstellungen eines einzelnen Spiels, typischerweise von der Spielrunde vorgegeben. */
export interface GameConfig {
  rules: RuleSet;
  dealer: Seat;
  /**
   * Spieler am Tisch (3 oder 4; bei 4 setzt der Geber aus; Skat zu fünft: 5). Bestimmt die
   * Seeger-Fabian-Prämie je Gegenspieler.
   */
  tableSize: number;
  /** Blatt und Spielerzahl (fehlt: normales Skat zu dritt). */
  variant?: SkatVariant;
  /** Faktor aus Bockrunden (1 = keine). */
  bockFactor: number;
  /** Ramschrunde: Es wird ohne Reizen Ramsch gespielt. */
  forceRamsch: boolean;
}

export type GameAction =
  /** Reizen: der Sagende nennt einen Reizwert (bzw. Vorhand nach zweimal Passe: 18 = "ich spiele"). */
  | { type: 'bid'; seat: Seat; value: number }
  /** Reizen: der Hörende hält ("ja"). */
  | { type: 'hold'; seat: Seat }
  | { type: 'pass'; seat: Seat }
  /** Alleinspieler (bzw. beim Schieberamsch der Spieler am Zug) nimmt den Skat auf. */
  | { type: 'pickup'; seat: Seat }
  /** Schieberamsch: den Skat ungesehen weitergeben. */
  | { type: 'schieben'; seat: Seat }
  /** Alleinspieler drückt so viele Karten, wie im Skat lagen (Schieberamsch: schiebt sie weiter). */
  | { type: 'discard'; seat: Seat; cards: CardId[] }
  | { type: 'declare'; seat: Seat; declaration: Declaration }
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

export type Phase = 'bidding' | 'skat' | 'discard' | 'declare' | 'schieben' | 'playing' | 'finished';

export interface BiddingState {
  /** Wer gerade sagt und wer hört. */
  sayer: Seat | null;
  listener: Seat;
  /** Höchster gehaltener bzw. gesagter Wert (0 = noch keiner). */
  value: number;
  /**
   * 1: Mittelhand sagt Vorhand; 2: Hinterhand (und bei mehr Spielern jeder weitere) sagt dem Gewinner;
   * 3: Vorhand allein, nachdem alle anderen gepasst haben.
   */
  stage: 1 | 2 | 3;
  /** Wie vielter Spieler ab Vorhand gerade sagt (fehlt bei alten Spielständen: aus `stage`). */
  sayerIndex?: number;
  /** Wartet auf die Antwort des Hörenden. */
  awaitingAnswer: boolean;
  passed: Seat[];
  /** Höchster Wert, den jeder Sitz gesagt oder gehalten hat (für "Kontra nur ab 18"). */
  reached: number[];
}

export interface KontraRecord {
  seat: Seat;
  level: KontraLevel;
}

export interface GameResult {
  /** 'eingepasst': alle haben gepasst und es wird neu gegeben. */
  type: 'spiel' | 'ramsch' | 'eingepasst';
  soloist: Seat | null;
  /** Partner durch das gerufene Ass (fehlt, wenn allein gespielt wurde). */
  partner?: Seat;
  declaration: Declaration | null;
  bid: number;
  won: boolean;
  /** Augen des Alleinspielers (inkl. Skat) bzw. je Sitz im Ramsch. */
  eyes: number[];
  tricks: number[];
  /** Spitzen: positiv "mit", negativ "ohne" (0 bei Null und Ramsch). */
  matadors: number;
  /** Gewinnstufen-Faktor (Spitzen + Spiel + Hand + Schneider …), bei Null und Ramsch 0. */
  multiplier: number;
  schneider: boolean;
  schwarz: boolean;
  ueberreizt: boolean;
  /** Spielwert vor Verdopplung bei Verlust, inklusive Kontra/Re und Bock. */
  value: number;
  /** Eintrag in der Spielliste: +Spielwert oder −2 × Spielwert (Ramsch: Minuspunkte des Verlierers). */
  listValue: number;
  /** Punkte je Sitz nach der gewählten Wertung (Seeger-Fabian inklusive ±50 und Gegenspielerprämie). */
  scores: number[];
  /** Faktor aus Kontra/Re (1, 2, 4, 8, 16). */
  kontraFactor: number;
  bockFactor: number;
  /** Ramsch: Verlierer (bei Gleichstand mehrere), Jungfrauen und Durchmarsch. */
  ramsch?: { losers: Seat[]; jungfrau: Seat[]; durchmarsch: Seat | null; geschoben: number };
  /** Ausgelöste Bockrunden-Ereignisse. */
  bockEvents: BockTrigger[];
}

export interface GameState {
  config: GameConfig;
  /** Starthände und Skat, Grundlage für den Spielbericht. */
  initialHands: Card[][];
  initialSkat: Card[];
  hands: Card[][];
  skat: Card[];
  phase: Phase;
  bidding: BiddingState;
  soloist: Seat | null;
  /** Gereizter Wert des Alleinspielers. */
  bid: number;
  pickedUp: boolean;
  /** Gedrückte Karten (bzw. bei Hand der unberührte Skat), zählen für den Alleinspieler. */
  discarded: Card[];
  declaration: Declaration | null;
  kind: GameKind | null;
  kontra: KontraRecord[];
  /** Schieberamsch: wer schon dran war und ob er geschoben (true) oder ungesehen weitergegeben (false) hat. */
  schieben: { seat: Seat; geschoben: boolean }[];
  tricks: Trick[];
  currentTrick: { leader: Seat; plays: Play[] } | null;
  turn: Seat | null;
  result: GameResult | null;
  actions: GameAction[];
}

/** Die Karten aller Stiche der Reihe nach, der laufende zuletzt. */
export const allTricks = (s: Pick<GameState, 'tricks' | 'currentTrick'>): (readonly Play[])[] => [...s.tricks.map((t) => t.plays), ...(s.currentTrick ? [s.currentTrick.plays] : [])];

/** Alle bisher gelegten Karten der Reihe nach. */
export const allPlays = (s: Pick<GameState, 'tricks' | 'currentTrick'>): Play[] => allTricks(s).flat();
