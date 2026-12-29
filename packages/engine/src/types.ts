import type { Card, CardId, Rank } from './cards.js';
import { SOLO_KINDS, type Face, type SoloKind } from './rules.js';

/** Sitzplatz 0–3, im Uhrzeigersinn. Der linke Nachbar von Sitz s ist (s + 1) % 4. */
export type Seat = 0 | 1 | 2 | 3;
export const SEATS: readonly Seat[] = [0, 1, 2, 3];
export const nextSeat = (s: Seat): Seat => ((s + 1) % 4) as Seat;

export type Party = 're' | 'kontra';
export const otherParty = (p: Party): Party => (p === 're' ? 'kontra' : 're');

/**
 * Wie der Hochzeiter seinen Partner findet: wer den ersten fremden Stich macht (TSR 4.4.3), den
 * ersten Fehlstich (Fehlfarbe ausgespielt) oder den ersten Trumpfstich. Jeweils in den ersten drei Stichen.
 */
export type HochzeitFinding = 'erster' | 'fehl' | 'trumpf';
export const HOCHZEIT_FINDINGS: readonly HochzeitFinding[] = ['erster', 'fehl', 'trumpf'];

/** Was ein Spieler bei der Vorbehaltsabfrage meldet (TSR 4.1). */
export type Reservation =
  | { type: 'gesund' }
  /** `ask`: Der Findungsstich wird erst gewählt, wenn die Hochzeit gespielt wird. Ohne beides gilt der erste fremde Stich. */
  | { type: 'hochzeit'; finding?: HochzeitFinding; ask?: boolean }
  | { type: 'armut' }
  | { type: 'schmeissen' }
  | { type: 'solo'; kind: SoloKind };

/**
 * Stufen der An- und Absagen. Index 0 ist die Erstansage ("Re" bzw. "Kontra"),
 * 1–4 sind die Absagen "keine 90", "keine 60", "keine 30", "schwarz".
 */
export type AnnouncementLevel = 're-kontra' | 'keine90' | 'keine60' | 'keine30' | 'schwarz';
export const ANNOUNCEMENT_LEVELS: readonly AnnouncementLevel[] = ['re-kontra', 'keine90', 'keine60', 'keine30', 'schwarz'];
export const levelIndex = (l: AnnouncementLevel): number => ANNOUNCEMENT_LEVELS.indexOf(l);

export type Contract =
  | { type: 'normal' }
  /** Hochzeit (TSR 4.4). `clarifiedAtTrick` ist 1–3, sobald geklärt; `partner` fehlt, wenn der Hochzeiter allein spielt. */
  | { type: 'hochzeit'; hochzeiter: Seat; clarifiedAtTrick: number | null; partner: Seat | null; /** null: noch nicht gewählt (Phase „hochzeit-stich“). */ finding?: HochzeitFinding | null; /** „Bonn spezial“: Ein anderer spielt seit dem Klärungsstich allein, die Hochzeit ist damit aufgelöst. */ dissolved?: boolean }
  /** Stille Hochzeit: beide Kreuz Damen, aber kein Vorbehalt (TSR 4.4.5). Gewertet wie ein Solo. */
  | { type: 'stille-hochzeit'; soloist: Seat }
  /** Solo. `pflicht` ist true für ein Pflichtsolo, `vorgefuehrt` für eine Vorführung. */
  | { type: 'solo'; soloist: Seat; kind: SoloKind; pflicht: boolean; vorgefuehrt: boolean }
  /** Armut: `poor` gibt seine Trümpfe ab, `partner` nimmt sie und gibt gleich viele Karten zurück. */
  | { type: 'armut'; poor: Seat; partner: Seat | null; cardCount: number; /** Wie viele Trümpfe zurückgegeben wurden. */ returnedTrumps?: number }
  /** Kein Spiel: geschmissen oder Armut von niemandem mitgenommen. Derselbe Geber gibt neu. */
  | { type: 'geschmissen'; seat: Seat; reason: 'schmeissen' | 'armut-abgelehnt' };

export type SchweinLevel = 'schwein' | 'superschwein' | 'hyperschwein' | 'wildsau';
/** Von niedrig nach hoch. */
export const SCHWEIN_LEVELS: readonly SchweinLevel[] = ['schwein', 'superschwein', 'hyperschwein', 'wildsau'];

export type PflichtsoloMode =
  /** Wer am Ende kein Pflichtsolo gespielt hat, bekommt Strafpunkte. */
  | 'strafpunkte'
  /** Offene Pflichtsoli werden nach der letzten Runde reihum angehängt. */
  | 'angehaengt'
  /** In den letzten Runden wird reihum zum Pflichtsolo verpflichtet (Vorführung). */
  | 'vorfuehrung';

/** Wo ein Sonderpunkt gilt. */
export type SpecialScope = 'aus' | 'ohne-soli' | 'alle';

export type SpecialKey = 'doppelkopf' | 'karlchen' | 'karlchenGefangen' | 'fuchsGefangen' | 'fuchsAmSchwanz';

/** Spielregeln, die sich beim Anlegen eines Tisches wählen lassen. */
export interface RuleSet {
  /** Re/Kontra verdoppeln den Spielwert, statt Punkte zu addieren. */
  announcementsDouble: boolean;
  /** Re/Kontra zählen je 1 Punkt statt 2 (DDV). Ohne Wirkung, wenn sie verdoppeln. */
  onePointPerAnnouncement: boolean;
  /**
   * Sonderpunkte und wo sie gelten. "Soli" umfasst alles, was wie ein Solo gewertet wird
   * (auch stille und alleingespielte Hochzeit).
   * - doppelkopf: Stich mit mindestens 40 Augen
   * - karlchen: Kreuz Bube gewinnt den letzten Stich
   * - karlchenGefangen: Kreuz Bube der Gegenpartei im letzten Stich gefangen
   * - fuchsGefangen: Karo Ass der Gegenpartei gefangen
   * - fuchsAmSchwanz: Karo Ass der Gegenpartei im letzten Stich gefangen, zählt 2 Punkte statt 1 (Hausregel)
   */
  specials: Record<SpecialKey, SpecialScope>;
  /** Mit Neunen (48 Karten, 12 je Spieler) oder ohne (40 Karten, 10 je Spieler). */
  withNines: boolean;
  /** Die zweite Herz 10 sticht die erste. */
  secondDulleBeatsFirst: boolean;
  /** Nur wirksam mit `secondDulleBeatsFirst`: im letzten Stich gewinnt doch die erste Dulle. */
  dulleExceptLastTrick: boolean;
  /** Höchstes erlaubtes Schwein (null = ohne Schweine). Alle niedrigeren Stufen gelten mit. */
  maxSchwein: SchweinLevel | null;
  /** Welcher Karo-Wert je Stufe das Schwein ist. Wer beide Exemplare hat, hat das Schwein. */
  schweinRanks: Record<SchweinLevel, Rank>;
  /**
   * Stufen bauen aufeinander auf: Eine höhere Stufe gilt nur, wenn alle niedrigeren
   * im Spiel sind (z. B. keine Wildsau ohne Schwein, Super- und Hyperschwein).
   * Wer die Stufen hält, ist egal.
   */
  schweineStacked: boolean;
  /** Erlaubte Soli. */
  soli: Record<SoloKind, boolean>;
  /** Hochzeit erlaubt. */
  hochzeit: boolean;
  /** Armut mit höchstens 3 Trümpfen. */
  armut3: boolean;
  /** Armut mit weniger als 3 Trümpfen: mit Fehlkarten auf 3 auffüllen. Sonst gehen nur die Trümpfe weiter (till). */
  armutFill: boolean;
  /** Am Tisch anzeigen, ob bei der Armut mit oder ohne Trumpf zurückgegeben wurde. */
  armutShowTrumpBack: boolean;
  /** Gegen Computer: die eigene letzte Karte zurücknehmen, solange der Stich nicht voll ist. */
  undoAllowed: boolean;
  /** Bockrunden nach verlorenem Solo, 120:120 oder Re und Kontra im selben Spiel. */
  bock: boolean;
  /** Online: Sekunden je Zug, danach zieht ein Computer für den Spieler (0 = kein Limit). */
  moveTimeSec: number;
  /** Armut mit genau 4 Trümpfen, mindestens einer davon Karo Ass oder niedriger; Schweine zählen dabei nicht als Karo. Alle 4 gehen an den Partner, mindestens ein Trumpf kommt zurück. */
  armut4: boolean;
  /** Schmeißen bei mindestens 7 Vollen (Asse und Zehnen). */
  schmeissenVolle: boolean;
  /** Schmeißen bei mindestens 5 Neunen (nur mit Neunen). */
  schmeissenNeunen: boolean;
  /** Schmeißen, wenn keine Karte höher als Herz Bube ist. */
  schmeissenNichtsUeberHerzBube: boolean;
  /** Jeder Spieler muss ein Pflichtsolo spielen. */
  pflichtsolo: boolean;
  pflichtsoloMode: PflichtsoloMode;
  /**
   * Strafpunkte für ein fehlendes Pflichtsolo je Runde, die der Spieler mitgespielt hat
   * (bei Modus "strafpunkte"). Die anderen bekommen die Punkte anteilig gutgeschrieben.
   */
  pflichtsoloPenaltyPerRound: number;
  /** Anzeige am Tisch: bereits gesammelte Kartenpunkte im laufenden Spiel. */
  showLiveEyes: boolean;
  /** Anzeige am Tisch: Anzahl der gewonnenen Stiche je Spieler. */
  showTrickCount: boolean;
  /** Spieler (Nummer in der Runde, 0 = Gastgeber), denen bei der Solowahl die geschätzte Gewinnchance je Solo gezeigt wird. */
  winChancePlayers: number[];
  /** Online: Spieler (Nummer in der Runde), die den Tipp-Knopf bekommen. Gegen Computer gilt die eigene Einstellung. */
  tipsPlayers?: number[];
  /**
   * Falsch bedienen erlaubt (Hausregel): Die Bedienpflicht wird nicht erzwungen. Wer es bemerkt, ruft
   * „Falsch bedient!“ (Aktion `accuse`) und nennt Spieler und Stich. Fehlt = aus.
   */
  revoke?: boolean;
  /** Strafe beim Falschbedienen (fehlt = „verloren“), siehe `RevokePenalty`. */
  revokePenalty?: RevokePenalty;
  /**
   * Revanche erlaubt (Hausregel): Nach dem Spiel können alle, die mitgespielt haben, dieselben Karten mit getauschten
   * Plätzen verlangen; das ist dann das nächste Spiel der Runde. Fehlt = aus.
   */
  rematch?: boolean;
  /**
   * „Bonn spezial“ (Hausregel, till): Macht die zweite gespielte Pik Dame ihren Stich, spielt ihr Spieler ab da allein
   * als Re gegen die anderen drei, auch in einem fremden Solo. Ansagen wandern mit ihrem Spieler in die neue Partei;
   * für jede Partei zählt die höchste. Abgerechnet wird wie ein Solo. Fehlt = aus.
   */
  bonnSpezial?: boolean;
  /**
   * Hochzeit (Hausregel, till): Jeder Findungsstich verschiebt die Ansagefristen um eine Karte, auch der erste. Nach den
   * Turnierregeln (TSR 6.4.2) verschieben erst der zweite und der dritte. Fehlt = aus.
   */
  hochzeitShiftsFromFirst?: boolean;
  /** Online: Nummer des eigenen Regelsets des Gastgebers, aus dem diese Regeln stammen (für „Peters Hausregeln 5“). */
  customSet?: number;
}

/**
 * Strafe beim Falschbedienen. Der Schuldige zahlt dreimal den Wert W, die drei anderen bekommen je W.
 * - fest: W = 1 (−3 und je +1), das Spiel endet.
 * - fest-weiter: W = 1, das Spiel geht weiter und wird normal gewertet (wie ein geringfügiger Verstoß, DDV 9.3).
 * - verloren: W = Spielwert, als hätte die Partei des Schuldigen jetzt verloren (gewonnen, alle An- und Absagen,
 *   Sonderpunkte bis hierher), plus 1.
 * - ddv: W = 4 plus 1 je Absage der Gegenpartei (DDV-Turnierspielregeln 9.4.3: −12 und −3 je Absage, die anderen je +4).
 */
export type RevokePenalty = 'fest' | 'fest-weiter' | 'verloren' | 'ddv';

const soli = (on: readonly SoloKind[]): Record<SoloKind, boolean> =>
  Object.fromEntries(SOLO_KINDS.map((k) => [k, on.includes(k)])) as Record<SoloKind, boolean>;

export const STANDARD_SOLI: readonly SoloKind[] = [
  'normal',
  'karo', 'herz', 'pik', 'kreuz', 'rein-karo', 'rein-herz', 'rein-pik', 'rein-kreuz', 'damen', 'buben', 'fleischlos',
];

export const DEFAULT_RULES: RuleSet = {
  announcementsDouble: false,
  onePointPerAnnouncement: true,
  specials: {
    doppelkopf: 'alle',
    karlchen: 'ohne-soli',
    karlchenGefangen: 'ohne-soli',
    fuchsGefangen: 'ohne-soli',
    fuchsAmSchwanz: 'ohne-soli',
  },
  withNines: true,
  secondDulleBeatsFirst: true,
  dulleExceptLastTrick: true,
  maxSchwein: 'wildsau',
  schweinRanks: { schwein: 'A', superschwein: '10', hyperschwein: 'K', wildsau: '9' },
  schweineStacked: true,
  soli: soli(STANDARD_SOLI),
  hochzeit: true,
  armut3: true,
  armutFill: false,
  armutShowTrumpBack: true,
  undoAllowed: true,
  bock: false,
  moveTimeSec: 0,
  armut4: true,
  schmeissenVolle: true,
  schmeissenNeunen: true,
  schmeissenNichtsUeberHerzBube: false,
  pflichtsolo: true,
  pflichtsoloMode: 'strafpunkte',
  pflichtsoloPenaltyPerRound: 1,
  showLiveEyes: false,
  showTrickCount: true,
  winChancePlayers: [],
};

/** Reine DDV-Turnierregeln. */
export const DDV_RULES: RuleSet = {
  ...DEFAULT_RULES,
  onePointPerAnnouncement: false,
  specials: {
    doppelkopf: 'ohne-soli',
    karlchen: 'ohne-soli',
    karlchenGefangen: 'aus',
    fuchsGefangen: 'ohne-soli',
    fuchsAmSchwanz: 'aus',
  },
  secondDulleBeatsFirst: false,
  dulleExceptLastTrick: false,
  maxSchwein: null,
  soli: soli(['karo', 'herz', 'pik', 'kreuz', 'damen', 'buben', 'fleischlos']),
  armut3: false,
  armut4: false,
  schmeissenVolle: false,
  schmeissenNeunen: false,
  pflichtsoloMode: 'vorfuehrung',
};

/** Ein aktives Schwein in einem Spiel. */
export interface Schwein extends Face {
  level: SchweinLevel;
  holder: Seat;
}

/** Einstellungen eines einzelnen Spiels, typischerweise von der Spielrunde (Session) vorgegeben. */
export interface GameConfig {
  rules: RuleSet;
  dealer: Seat;
  /** Welche Spieler ihr Pflichtsolo noch schulden. Ein Solo dieser Spieler ist ein Pflichtsolo. */
  owesPflichtsolo: [boolean, boolean, boolean, boolean];
  /** Gesetzt, wenn dieser Spieler vorgeführt wird (TSR 4.2.3): keine Vorbehaltsabfrage, er muss ein Solo wählen. */
  forcedSoloist: Seat | null;
  /** Sitze, die nicht bedienen müssen (Computerstufe „random+“). Fehlt = alle müssen bedienen. */
  revokeAllowed?: [boolean, boolean, boolean, boolean];
  /** Wie viele Spiele der Runde nach diesem noch regulär folgen, ab 5 am Tisch ohne die ausgesetzten (für die Computergegner; fehlt = unbekannt). */
  dealsLeft?: number;
  /** Spiele der ganzen Runde (ohne Zusatzspiele, ab 5 am Tisch ohne die ausgesetzten), falls in einer Spielrunde gespielt wird. */
  totalDeals?: number;
  /** Bockspiel (Hausregel): alle Punkte zählen doppelt. */
  bock?: boolean;
  /** Sitze der Stufe „gott“, die alle Karten kennen (nur gesetzt, wenn einer am Tisch sitzt). Sie rechnen damit, dass die übrigen sie nicht kennen. */
  seesCards?: [boolean, boolean, boolean, boolean];
  /** Stil der Computergegner je Sitz (fehlt = alle normal). */
  botStyles?: [BotStyle, BotStyle, BotStyle, BotStyle];
}

/** Spielstärke der Computergegner. */
export type BotLevel = 'random' | 'random+' | 'leicht' | 'mittel' | 'schwer' | 'profi' | 'gott';
export const BOT_LEVELS: readonly BotLevel[] = ['random', 'random+', 'leicht', 'mittel', 'schwer', 'profi', 'gott'];

/** Persönlichkeit eines Computergegners: „ansager“ sagt mutiger an, „vorsichtig“ seltener. */
export type BotStyle = 'normal' | 'ansager' | 'vorsichtig';
export const BOT_STYLES: readonly BotStyle[] = ['normal', 'ansager', 'vorsichtig'];

export type GameAction =
  | { type: 'declare'; seat: Seat; reservation: Reservation }
  /** Hochzeit: der Hochzeiter wählt den Findungsstich, nachdem alle gemeldet haben (`ask`). */
  | { type: 'hochzeit-finding'; seat: Seat; finding: HochzeitFinding }
  /** Armut: der Arme gibt seine Trümpfe (aufgefüllt auf 3 bzw. 4 Karten) ab. */
  | { type: 'armut-give'; seat: Seat; cards: CardId[] }
  /** Armut: ein Mitspieler nimmt mit oder lehnt ab. */
  | { type: 'armut-answer'; seat: Seat; accept: boolean }
  /** Armut: der Partner gibt gleich viele Karten zurück. */
  | { type: 'armut-return'; seat: Seat; cards: CardId[] }
  | { type: 'announce'; seat: Seat; level: AnnouncementLevel }
  | { type: 'play'; seat: Seat; card: CardId }
  /**
   * „Falsch bedient!“: `seat` beschuldigt `accused`, in der Farbe `suit` falsch bedient zu haben. Die Farbe stimmt,
   * wenn sie zur falsch gelegten Karte oder zum Stich (der ausgespielten Farbe) passt.
   */
  | { type: 'accuse'; seat: Seat; accused: Seat; suit: AccuseSuit };

/** Farbe beim Ruf „Falsch bedient!“: eine der vier Farben oder Trumpf. */
export type AccuseSuit = 'kreuz' | 'pik' | 'herz' | 'karo' | 'trumpf';
export const ACCUSE_SUITS: readonly AccuseSuit[] = ['kreuz', 'pik', 'herz', 'karo', 'trumpf'];

/** Ein Ruf „Falsch bedient!“ und sein Ausgang. */
export interface Accusation {
  seat: Seat;
  accused: Seat;
  suit: AccuseSuit;
  /** true: Der Beschuldigte hat in dieser Farbe falsch bedient. false: Der Rufer lag falsch und zahlt selbst. */
  correct: boolean;
  /** Bei berechtigtem Ruf: der Stich (ab 1), in dem falsch bedient wurde. */
  trick?: number;
  /** Wer zahlt (der Beschuldigte oder der Rufer). */
  culprit: Seat;
  /** Strafwert W: Der Schuldige zahlt 3×W, die drei anderen bekommen je W. Ein falscher Ruf kostet W = 1. */
  value: number;
}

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

export interface AnnouncementRecord {
  seat: Seat;
  /** Partei, für die die Ansage zählt. */
  party: Party;
  /** „Bonn spezial“: Partei, für die ursprünglich angesagt wurde, wenn sie sich geändert hat. */
  saidAs?: Party;
  level: AnnouncementLevel;
  /** Kartenzahl des Ansagenden zum Zeitpunkt der Ansage. */
  handSize: number;
  /** Nummer des Stichs (ab 1), während dessen angesagt wurde. */
  trickNumber: number;
  /** Wie viele Karten im laufenden Stich schon lagen (0 = vor der ersten Karte). */
  cardsInTrick?: number;
  /** true, wenn die Erstansage nur als Erwiderung zulässig war (TSR 6.4.4). */
  reply: boolean;
}

/** „Bonn spezial“: Wer mit der zweiten Pik Dame einen Stich gemacht hat und seitdem allein spielt, und in welchem Stich (ab 1). */
export interface BonnSpezial {
  seat: Seat;
  trick: number;
}

export interface ScoreItem {
  /** z. B. "gewonnen", "unter90", "re-angesagt", "re-keine90", "kontra-gegen-keine90", "doppelkopf" */
  key: string;
  /** Partei, der der Punkt gutgeschrieben wird. */
  party: Party;
  points: number;
  special: boolean;
  /** Bei Sonderpunkten: Nummer des Stichs (ab 1). */
  trickNumber?: number;
}

export interface GameResult {
  /** "solo" bei Solo, stiller und gescheiterter Hochzeit (Verdreifachung, keine Sonderpunkte). */
  scoring: 'normal' | 'solo' | 'kein-spiel';
  parties: [Party, Party, Party, Party];
  eyes: { re: number; kontra: number };
  tricks: { re: number; kontra: number };
  winner: Party | null;
  items: ScoreItem[];
  /** Saldo aus Sicht der Re-Partei (vor Verdreifachung beim Solo). */
  reValue: number;
  /** „Bonn spezial“: Wer durch die zweite Pik Dame allein gespielt hat. */
  bonn?: BonnSpezial;
  /** Spiel nach einem berechtigten Ruf „Falsch bedient!“ abgebrochen: Es zählen nur die Strafen. */
  aborted?: boolean;
  /** Rufe „Falsch bedient!“ in diesem Spiel; ihre Strafen sind in `scores` schon enthalten. */
  accusations?: Accusation[];
  /** Punkte je Sitzplatz. Summe ist immer 0. */
  scores: [number, number, number, number];
}

export type Phase = 'reservations' | 'hochzeit-stich' | 'armut-geben' | 'armut-angebot' | 'armut-rueckgabe' | 'playing' | 'finished';

export interface GameState {
  config: GameConfig;
  initialHands: Card[][];
  hands: Card[][];
  phase: Phase;
  /** Meldungen der Vorbehaltsabfrage je Sitz (null = noch nicht gemeldet). */
  reservations: (Reservation | null)[];
  contract: Contract | null;
  /** Abgegebene Karten der Armut, solange sie unterwegs sind. */
  armutCards: Card[] | null;
  /** Aktive Schweine, von hoch nach niedrig. */
  schweine: Schwein[];
  /**
   * Höhere Stufen (z. B. Superschwein), die erst gelten, wenn ihr Besitzer mit der ersten seiner beiden
   * Karten das erste Schwein der Stufe darunter absticht (till). Bis dahin normale Karo-Karten. Von hoch nach niedrig.
   */
  pendingSchweine?: Schwein[];
  /** Parteizugehörigkeit je Sitz; null, solange unklar (Hochzeit vor dem Klärungsstich). */
  parties: (Party | null)[];
  /** „Bonn spezial“: gesetzt, sobald die zweite Pik Dame ihren Stich gemacht hat. */
  bonn?: BonnSpezial;
  tricks: Trick[];
  currentTrick: { leader: Seat; plays: Play[] } | null;
  /** Wer als Nächstes handeln muss (Vorbehalt melden oder Karte spielen). */
  turn: Seat | null;
  announcements: AnnouncementRecord[];
  result: GameResult | null;
  /** Wer wo falsch bedient hat (Stichnummer ab 1). Geheim, bis jemand es aufdeckt oder das Spiel endet. */
  revokes?: { seat: Seat; trick: number }[];
  /** Rufe „Falsch bedient!“ bisher. */
  accusations?: Accusation[];
  /** Alle angewendeten Aktionen in Reihenfolge, Grundlage für den Spielbericht. */
  actions: GameAction[];
}

/** Karten aller Stiche, der laufende zuletzt (auch wenn darin noch keine liegt). */
export const allTricks = (s: Pick<GameState, 'tricks' | 'currentTrick'>): (readonly Play[])[] => [...s.tricks.map((t) => t.plays), ...(s.currentTrick ? [s.currentTrick.plays] : [])];

/** Alle bisher gelegten Karten der Reihe nach. */
export const allPlays = (s: Pick<GameState, 'tricks' | 'currentTrick'>): Play[] => allTricks(s).flat();
