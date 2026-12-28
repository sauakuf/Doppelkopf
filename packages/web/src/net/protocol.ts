import type { Figure } from '../figure';
import type { TableLook } from './table-look';
import type { BotLevel, BotStyle, GameAction, QuitChoice } from '@doppelkopf/engine';
import type { TableView } from './redact';
import type { PushKind } from './push-texts';

/** Wessen Karten ein Zuschauer sieht: alle, oder nur die eines Teilnehmers (Index in `session.players`). */
export type Look = 'all' | number;

export interface Watcher {
  name: string;
  look: Look;
}

/** Wer zuschaut und ob Zuschauer erlaubt sind. Das erfahren alle am Tisch. */
export interface WatchInfo {
  watchers?: Watcher[];
  watchAllowed?: boolean;
}

/** Spiele am Online-Tisch neben Doppelkopf (ohne Angabe läuft Doppelkopf). */
export type CardGame = 'skat' | 'bauernskat' | 'schafkopf' | 'maumau' | 'stiche' | 'schwimmen' | 'romme' | 'dog';
/** Name, Höchstzahl der Menschen und Text beim Eröffnen. Skat: fünf nur bei Skat zu fünft. */
export const CARD_GAMES: Record<CardGame, { name: string; maxPlayers: number; seats: string }> = {
  skat: { name: 'Skat', maxPlayers: 5, seats: 'bis zu vier Spieler' },
  bauernskat: { name: 'Bauernskat', maxPlayers: 2, seats: 'zwei Spieler' },
  schafkopf: { name: 'Schafkopf', maxPlayers: 4, seats: 'bis zu vier Spieler' },
  maumau: { name: 'Mau-Mau', maxPlayers: 6, seats: 'bis zu sechs Spieler' },
  stiche: { name: 'Stiche ansagen', maxPlayers: 6, seats: 'bis zu sechs Spieler' },
  schwimmen: { name: 'Schwimmen', maxPlayers: 9, seats: 'bis zu neun Spieler' },
  romme: { name: 'Rommé', maxPlayers: 6, seats: 'bis zu sechs Spieler' },
  dog: { name: 'Dog', maxPlayers: 6, seats: 'bis zu sechs Spieler' },
};
export const cardGame = (x: unknown): CardGame | undefined => (Object.keys(CARD_GAMES).includes(x as string) ? (x as CardGame) : undefined);

/** Alle Spiele, Doppelkopf eingeschlossen. */
export type TableGame = CardGame | 'doppelkopf';

/** Gespeicherte Einstellungen eines Stammtischs für ein Spiel. Hilfen hängen am Namen, weil die Plätze jedes Mal andere sind. */
export interface TableSetup {
  rounds: number;
  level: string;
  seats?: number;
  style?: string;
  moveTime?: number;
  variant?: string;
  rules?: unknown;
  /** Name des eigenen Regelsets, aus dem die Regeln stammen. */
  rulesName?: string;
  tips: string[];
  winChance: string[];
}

/** Schalter des Stammtischs, die erst nach einer Abstimmung angehen. `free`: Mitglieder ändern Spiel und Hausregeln ohne Abstimmung. */
export type TableSwitch = 'free';

/** Laufende Abstimmung am Stammtisch: anderes Spiel oder andere Hausregeln (`setup` null: die gespeicherten des Spiels). */
export interface StammtischProposal {
  by: string;
  game: TableGame;
  setup: TableSetup | null;
  /** Stattdessen geht es um diesen Schalter; Spiel und Hausregeln bleiben. */
  turnOn?: TableSwitch;
  /** Wer dafür ist und wer zustimmen muss (Teilnehmer-Nummern). */
  yes: number[];
  needed: number[];
}

/** Was alle am Stammtisch im Warteraum sehen. */
export interface StammtischView {
  /** Gruppe, für Anfragen mit dem eigenen Konto. */
  id: string;
  name: string;
  game: TableGame;
  setups: Partial<Record<TableGame, TableSetup>>;
  /** Mitglieder der Gruppe. */
  members: number;
  /** Anwesende Mitglieder (Teilnehmer-Nummern); nur sie stimmen ab. */
  present: number[];
  proposal: StammtischProposal | null;
  /** Geschlossen: Nur Mitglieder kommen herein, auch mit Code oder Link. */
  closed: boolean;
  /** Wappen, Farbe und Hintergrund, falls die Gruppe welche gewählt hat. */
  look?: TableLook;
  /** Schalter, die an sind. */
  switches: TableSwitch[];
}

/** Was alle am Turniertisch im Warteraum sehen. */
export interface TurnierTableView {
  /** Turnier (zugleich sein Code). */
  id: string;
  name: string;
  round: number;
  rounds: number;
  /** Nummer des Tisches in dieser Runde. */
  table: number;
  /** Gesetzt, aber noch nicht da. */
  missing: string[];
  /** So lange muss man noch warten, bis der Tisch ohne die Fehlenden anfangen darf. */
  waitMs: number;
}

/** Turnier während des Spiels: `done`, sobald die Runde an diesem Tisch zu Ende ist. */
export interface TurnierTag {
  id: string;
  name: string;
  round: number;
  rounds: number;
  done: boolean;
}

/** `seat` für jemanden, der auf einem zusätzlichen Platz dazukommt und niemanden ablöst. */
export const EXTRA_SEAT = -1;

/** Jemand steigt am laufenden Tisch ein: Name, und welchen Computer (Teilnehmer-Nummer, sonst `EXTRA_SEAT`) er ablöst. */
export interface Joiner {
  name: string;
  seat: number;
}

/**
 * Laufende Abstimmung: Jemand möchte nicht erst beim nächsten Geben einsteigen, sondern sofort. Oder (`seat` ist
 * `EXTRA_SEAT`) es ist kein Platz frei, und er möchte ab dem nächsten Geben zusätzlich mitspielen.
 */
export interface JoinVote extends Joiner {
  yes: number[];
  /** Wer zustimmen muss (alle verbundenen Menschen am Tisch). */
  needed: number[];
  /** Das Ansagen beginnt ab diesem Platz neu, damit der Neue selbst ansagt. */
  again?: boolean;
  /** Der Platz gehört jemandem ohne Verbindung (kein Computer auf eigene Rechnung). */
  vacant?: boolean;
}

/** Wer einsteigen möchte; das sehen alle am Tisch. */
export interface JoinInfo {
  /** Steigen beim nächsten Geben ein. */
  next: Joiner[];
  vote: JoinVote | null;
}

/** Stand für jemanden, der auf einen Platz wartet und den Tisch nicht sieht. */
export interface WaitingView {
  /** Alle am Tisch. */
  names: string[];
  /** Name des Computers, dessen Platz man bekommt (leer: `extra`). */
  replaces: string;
  /** `replaces` ist ein Mensch ohne Verbindung: Kommt er vorher zurück, behält er seinen Platz. */
  vacant?: boolean;
  /** Es wird gerade abgerechnet; das nächste Geben kommt gleich. */
  over: boolean;
  /** `frei`: kann um den sofortigen Einstieg bitten, `gefragt`: Abstimmung läuft, `nein`: abgelehnt oder nicht möglich. */
  now: 'frei' | 'gefragt' | 'nein';
  /** Wessen Zustimmung noch fehlt. */
  open: string[];
  mayWatch: boolean;
  /** Bitte abgelehnt. */
  refused?: boolean;
  /** Kein Platz frei, man käme zusätzlich dazu: Abstimmung läuft, wartet hinter einer anderen, oder alle sind einverstanden. */
  extra?: 'gefragt' | 'wartet' | 'ja';
}

/** Nachrichten vom Mitspieler an den Gastgeber. */
export type ToHost =
  /**
   * `push`: Nummer des Push-Abos dieses Geräts beim eigenen Server (Benachrichtigungen eingeschaltet).
   * `nudge`: Die App zeigt selbst eine Meldung, solange die Verbindung steht (Android-App, ohne Web Push).
   * `away`: Seite oder App liegt gerade im Hintergrund.
   * `watch`: nur zuschauen (kein Platz am Tisch); `look`: wessen Karten man dabei sehen möchte.
   */
  | { t: 'hello'; name: string; token: string; push?: string; nudge?: boolean; away?: boolean; watch?: boolean; look?: Look; /** Figur aus dem Profil, für das Siegertreppchen. */ figure?: Figure | null; /** Kürzel des eigenen Spielerkontos (siehe `ownAccountTag`), für „Gute Gesellschaft“. */ tag?: string }
  /**
   * Am laufenden Tisch einsteigen: Wer „Beitreten“ wählt, wartet von selbst auf das nächste Geben; `now` bittet darum, sofort
   * mitzuspielen (die anderen stimmen ab). Zuschauer melden sich so fürs nächste Geben an (on) oder wieder ab.
   */
  | { t: 'join'; on: boolean; now?: boolean }
  /** Abstimmung: Darf jemand sofort einsteigen? */
  | { t: 'joinvote'; yes: boolean }
  /** Zuschauer: andere Karten zeigen. Wer auf einen Platz wartet, schaut damit bis dahin zu. */
  | { t: 'look'; look: Look }
  /** Nur am Server-Tisch, von Teilnehmer 0: Zuschauer zulassen oder nicht. */
  | { t: 'watching'; on: boolean }
  /** Den Tisch bewusst verlassen (die Verbindung schließt gleich danach). Ohne das hält der Server-Tisch im Warteraum den Platz kurz frei. */
  | { t: 'leave' }
  /** Stammtisch, im Warteraum: anderes Spiel oder andere Hausregeln vorschlagen (nur Mitglieder). */
  | { t: 'propose'; game: TableGame; setup?: TableSetup }
  /** Stammtisch: über den Vorschlag abstimmen; ein Nein beendet die Abstimmung. */
  | { t: 'proposevote'; yes: boolean }
  /** Stammtisch schließen oder wieder öffnen (nur Mitglieder). */
  | { t: 'close'; on: boolean }
  /** Stammtisch, im Warteraum: Wappen, Farbe und Hintergrund für alle ändern, `null` nimmt sie weg (nur Mitglieder). */
  | { t: 'tablelook'; look: TableLook | null }
  /** Stammtisch: einen Schalter anschalten (stößt eine Abstimmung an) oder ausschalten (sofort), nur Mitglieder. */
  | { t: 'switch'; what: TableSwitch; on: boolean }
  /** Stammtisch, nach dem Rundenende: zurück in den Warteraum. */
  | { t: 'again' }
  /** Seite/App in den Hintergrund (true) oder wieder vorn (false). */
  | { t: 'away'; away: boolean }
  /** Benachrichtigungen ein- oder ausgeschaltet (während man am Tisch sitzt). */
  | { t: 'push'; push?: string; nudge?: boolean }
  /** Andere Figur gewählt (während man am Tisch sitzt). */
  | { t: 'figure'; figure: Figure | null }
  /** „Karten neu laden“ oder Prüfung der Verbindung: Der Gastgeber schickt den letzten Stand (`state` oder `lobby`) noch einmal. */
  | { t: 'sync' }
  | { t: 'act'; action: GameAction }
  | { t: 'ready'; game: number }
  /** Hausregel Revanche: nach dem Spiel dieselben Karten noch einmal (zählt zugleich als „Weiter“) oder doch nicht. */
  | { t: 'rematch'; game: number; on: boolean }
  | { t: 'quit'; wanted: boolean }
  | { t: 'vote'; choice: QuitChoice }
  | { t: 'withdraw' }
  /** Nach dem Rundenende: noch so viele Runden weiterspielen (0 = doch nicht). */
  | { t: 'more'; rounds: number }
  /** Abstimmung: einen Spieler ohne Verbindung durch einen Computer ersetzen (yes) oder ablehnen. */
  | { t: 'botvote'; target: number; yes: boolean }
  /**
   * „Kurz weg“: on true bittet darum, dass ein Computer für einen spielt, bis man zurück ist (die anderen stimmen zu);
   * on false zieht die Bitte zurück bzw. meldet „Ich bin zurück“.
   */
  | { t: 'brb'; on: boolean }
  /**
   * Abstimmung: Spielstärke eines Computers ändern (`target` = Teilnehmer, -1 = alle Computer).
   * Mit `level` und yes: vorschlagen oder zustimmen; yes false: ablehnen (bzw. den eigenen Vorschlag zurückziehen).
   */
  | { t: 'levelvote'; target: number; level?: BotLevel; yes: boolean }
  /** Schnell-Emoji, erscheint kurz neben dem eigenen Namen. */
  | { t: 'emoji'; e: string }
  /** Chatnachricht an den Tisch. `n`: Kennzeichen des Absenders, kommt in der Chatzeile zurück und verhindert doppelte beim Nachschicken. */
  | { t: 'chat'; text: string; n?: string }
  /** Nur am Server-Tisch, von Teilnehmer 0 (am Stammtisch und im Turnier von jedem, dort gelten die gespeicherten Einstellungen). `seats`: Teilnehmer am Tisch (Doppelkopf 4–7), freie Plätze bekommen Computer. */
  | { t: 'start'; seats?: number; rounds: number; level: BotLevel; winChance?: number[]; moveTime?: number; style?: BotStyle; rules?: unknown; tips?: number[]; variant?: string };

/** Nachrichten vom Gastgeber an einen Mitspieler. */
export type ToClient =
  /** `game`: welches Spiel am Tisch läuft (ohne Angabe Doppelkopf). Zuschauer bekommen `player` -1. */
  | { t: 'welcome'; player: number; game?: CardGame }
  /** `secret`: Der Tisch läuft auf dem Server. */
  | ({ t: 'lobby'; names: string[]; game?: CardGame; secret?: boolean; stammtisch?: StammtischView; turnier?: TurnierTableView } & WatchInfo)
  | ({ t: 'state'; table: TableView; ready: number[]; votes: number[]; online: boolean[]; secret?: boolean; /** Am Stammtisch: sein Name und Aussehen, und ob die Runde zu Ende ist (dann geht es mit `again` in den Warteraum). */ stammtisch?: { name: string; done: boolean; look?: TableLook }; turnier?: TurnierTag; botVote?: BotVote | null; levelVote?: LevelVote | null; joins?: JoinInfo; /** Gewählte Figuren je Teilnehmer; fehlt, solange niemand eine hat. */ figures?: (Figure | null)[]; /** Kürzel der Spielerkonten je Teilnehmer; fehlt, solange niemand eins hat. */ tags?: (string | null)[]; /** Nur an Zuschauer: Ein Computerplatz ist frei (false) oder schon für einen vorgemerkt (true). */ joining?: boolean; /** Nur an Zuschauer: Kein Platz ist frei, die anderen müssen zustimmen (`nein`: haben sie diesmal nicht). */ joinExtra?: 'fragen' | 'nein'; /** Nur an Zuschauer: wessen Karten dieser Stand zeigt. */ look?: Look } & WatchInfo)
  /** Das Spiel läuft schon: Man wartet auf einen Platz. */
  | ({ t: 'waiting'; game?: CardGame } & WaitingView)
  | { t: 'emoji'; player: number; e: string }
  /** Chatzeilen (neue einzeln, nach dem Zurückkommen die letzten zusammen); `id` zählt hoch, doppelte werden verworfen. */
  | { t: 'chat'; lines: ChatMsg[] }
  | { t: 'error'; text: string }
  /** Du wirst gebraucht (nur an Geräte ohne Web Push, die im Hintergrund sind): die App zeigt eine Meldung. */
  | { t: 'nudge'; kind: PushKind }
  /** `mayWatch`: abgewiesen, weil das Spiel schon läuft; Zuschauen geht aber. */
  | { t: 'bye'; text: string; mayWatch?: boolean };

/** Spielcode: 6 Zeichen ohne verwechselbare (0/O, 1/I/L). */
export function newRoomCode(rng = Math.random): string {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => abc[Math.floor(rng() * abc.length)]).join('');
}

export const normalizeCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

/** Eine Chatzeile am Online-Tisch. */
export interface ChatMsg {
  id: number;
  player: number;
  text: string;
  /** Kennzeichen des Absenders (fehlt bei älteren Gastgebern). */
  n?: string;
}

/** Höchstlänge einer Chatnachricht. */
export const CHAT_MAX = 200;

/** Chattext bereinigen: Steuerzeichen raus, Leerraum zusammen, gekürzt. Leer heißt: verwerfen. */
export const cleanChat = (x: unknown): string =>
  typeof x === 'string'
    ? x
        .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, CHAT_MAX)
    : '';

/** Neue Chatzeilen anhängen (ohne doppelte, nach Nummer sortiert, höchstens die letzten 100). */
export function mergeChat(old: ChatMsg[] | undefined, add: ChatMsg[]): ChatMsg[] {
  const seen = new Set((old ?? []).map((l) => l.id));
  const fresh = add.filter((l) => l && Number.isInteger(l.id) && !seen.has(l.id));
  if (!fresh.length) return old ?? [];
  return [...(old ?? []), ...fresh].sort((a, b) => a.id - b.id).slice(-100);
}

/** Erlaubte Schnell-Emojis (alles andere wird verworfen). */
export const QUICK_EMOJIS = ['👍', '👏', '😂', '😮', '🤔', '😬', '😡', '🙈', '🍀', '🔥', '😴', '☕'] as const;

/**
 * Laufende Abstimmung, einen Spieler durch einen Computer zu ersetzen: einen ohne Verbindung, oder (`self`)
 * einen, der selbst darum bittet, weil er kurz weg muss.
 */
export interface BotVote {
  target: number;
  /** Der Spieler hat selbst darum gebeten („Kurz weg“). */
  self?: boolean;
  /** Wer schon dafür ist. */
  yes: number[];
  /** Wer zustimmen muss (alle verbundenen Menschen außer dem Betroffenen). */
  needed: number[];
}

/** Laufende Abstimmung, die Spielstärke eines Computers (oder aller) zu ändern. */
export interface LevelVote {
  /** Teilnehmer-Nummer des Computers, -1 für alle Computer. */
  target: number;
  level: BotLevel;
  /** Wer den Vorschlag gemacht hat. */
  by: number;
  /** Wer schon dafür ist. */
  yes: number[];
  /** Wer zustimmen muss (alle verbundenen Menschen). */
  needed: number[];
}
