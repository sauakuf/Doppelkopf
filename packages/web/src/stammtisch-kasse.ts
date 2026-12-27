/**
 * Stammtischkasse: rechnet Punkte nach den Regeln des Stammtischs in Cent um. Die App führt nur Buch, Geld fließt hier
 * nicht. Reine Funktionen für Server (server/kasse.ts) und Oberfläche.
 */
import type { TableGame } from './net/protocol';
import { TABLE_GAMES, hasPoints, tableGame, tableGameName } from './net/stammtisch';

export const KASSE_MODES = ['minus', 'abstand'] as const;
export type KasseMode = (typeof KASSE_MODES)[number];

/** Wer wie viel zahlt. */
export interface KasseRules {
  /** `minus`: jeder seine Minuspunkte, `abstand`: jeder seinen Abstand zum Besten. */
  mode: KasseMode;
  /** Cent je Punkt, bei Spielen ohne Punkte Cent je verlorener Partie. Fehlt ein Spiel, zählt es nicht für die Kasse. */
  cents: Partial<Record<TableGame, number>>;
  /** Höchstbetrag je Person und Partie in Cent (0: keiner). */
  max: number;
  /** Zahlen Gäste mit? */
  guests: boolean;
}

/** Was die Gruppe gespeichert hat; ohne `on` wird nichts gebucht. */
export interface KasseSetup {
  on: boolean;
  rules: KasseRules;
}

export const DEFAULT_KASSE: KasseSetup = {
  on: false,
  rules: { mode: 'minus', cents: { doppelkopf: 5, skat: 1, bauernskat: 1, schafkopf: 5, maumau: 1, stiche: 1, romme: 1, schwimmen: 50, dog: 50 }, max: 500, guests: true },
};

/** Höchster Satz je Punkt (bzw. verlorener Partie) und höchster Höchstbetrag, in Cent. */
export const RATE_MAX = 1000;
export const LIMIT_MAX = 100_000;
/** Höchste Zahlung, die man auf einmal eintragen kann, in Cent. */
export const PAYMENT_MAX = 100_000;

/** Zählt bei diesem Spiel der Abstand zum Besten? „Stiche ansagen“ kennt kaum Minuspunkte, dort immer. */
export const byDistance = (mode: KasseMode, game: TableGame): boolean => mode === 'abstand' || game === 'stiche';

/** Regeln aus einer Nachricht oder der Datenbank; null, wenn sie nicht zu gebrauchen sind. */
export function cleanKasse(raw: unknown): KasseSetup | null {
  if (!raw || typeof raw !== 'object') return null;
  const { on, rules } = raw as Record<string, unknown>;
  if (typeof on !== 'boolean' || !rules || typeof rules !== 'object') return null;
  const { mode, cents, max, guests } = rules as Record<string, unknown>;
  if (!KASSE_MODES.includes(mode as KasseMode) || !cents || typeof cents !== 'object' || typeof guests !== 'boolean') return null;
  if (typeof max !== 'number' || !Number.isInteger(max) || max < 0 || max > LIMIT_MAX) return null;
  const out: KasseRules['cents'] = {};
  for (const g of TABLE_GAMES) {
    const c = (cents as Record<string, unknown>)[g];
    if (c === undefined || c === 0) continue;
    if (typeof c !== 'number' || !(c > 0) || c > RATE_MAX) return null;
    // Zehntelcent reichen, zum Beispiel für den halben Cent beim Skat.
    out[g] = Math.round(c * 10) / 10;
  }
  return { on, rules: { mode: mode as KasseMode, cents: out, max, guests } };
}

export const sameKasse = (a: KasseSetup, b: KasseSetup): boolean => JSON.stringify(cleanKasse(a)) === JSON.stringify(cleanKasse(b));

/**
 * Was jeder für eine Partie zahlt, in ganzen Cent. Computer zahlen nie. Mit nur einem Menschen am Tisch zahlt niemand,
 * sonst würde Üben gegen Computer Geld kosten.
 */
export function contributions(game: TableGame, players: readonly { points: number; computer: boolean; guest: boolean }[], rules: KasseRules): number[] {
  const rate = rules.cents[game] ?? 0;
  if (!rate || players.filter((p) => !p.computer).length < 2) return players.map(() => 0);
  const humans = players.filter((p) => !p.computer).map((p) => p.points);
  const best = Math.max(...humans);
  return players.map((p) => {
    if (p.computer || (p.guest && !rules.guests)) return 0;
    // Ohne Punkte hat der Sieger eine 1, alle anderen eine 0.
    const units = !hasPoints(game) ? (p.points > 0 ? 0 : 1) : byDistance(rules.mode, game) ? best - p.points : Math.max(0, -p.points);
    // Erst auf Tausendstel runden, damit Gleitkommareste nicht über halbe Cent entscheiden.
    const cents = Math.round(Math.round(units * rate * 1000) / 1000);
    return rules.max ? Math.min(cents, rules.max) : cents;
  });
}

/** Betrag in Euro, z. B. „1,35 €“. */
export const euro = (cents: number): string => `${(cents / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const centText = (c: number): string => `${c.toLocaleString('de-DE', { maximumFractionDigits: 1 })} Cent`;

/** Eingetippten Eurobetrag in Cent; null, wenn es keiner ist. */
export function parseEuro(text: string): number | null {
  const t = text.trim().replace(/\s*€$/, '');
  if (!/^\d{1,4}([.,]\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t.replace(',', '.')) * 100);
}

/** Die Regeln in Worten, eine Zeile je Regel. */
export function kasseLines({ on, rules }: KasseSetup): string[] {
  if (!on) return ['Kasse aus'];
  const games = TABLE_GAMES.filter((g) => rules.cents[g]);
  const rates = new Map<string, TableGame[]>();
  for (const g of games) {
    const text = `${centText(rules.cents[g]!)} ${hasPoints(g) ? 'je Punkt' : 'je verlorener Partie'}`;
    rates.set(text, [...(rates.get(text) ?? []), g]);
  }
  return [
    rules.mode === 'minus' ? 'Jeder zahlt seine Minuspunkte' : 'Jeder zahlt seinen Abstand zum Besten',
    ...(games.length ? [...rates].map(([text, list]) => `${list.map(tableGameName).join(', ')}: ${text}`) : ['Kein Spiel zählt für die Kasse']),
    rules.max ? `Höchstens ${euro(rules.max)} je Person und Partie` : 'Kein Höchstbetrag',
    rules.guests ? 'Gäste zahlen mit' : 'Gäste zahlen nicht',
  ];
}

/** Stand eines Teilnehmers. */
export interface KassePlayer {
  id: string;
  name: string;
  guest: boolean;
  /** Partien, für die etwas zu zahlen war. */
  rounds: number;
  /** Was bisher zusammenkam, was davon eingezahlt ist (beides in Cent). */
  owed: number;
  paid: number;
}

/** Eine eingetragene Zahlung. */
export interface KassePayment {
  id: number;
  t: string;
  name: string;
  cents: number;
  /** Wer sie eingetragen und wer sie wieder gestrichen hat. */
  by: string;
  void: string | null;
}

/** Was alle Mitglieder sehen. */
export interface KasseView {
  setup: KasseSetup;
  players: KassePlayer[];
  /** Die letzten Partien mit Beiträgen, die jüngste zuerst. */
  recent: { t: string; game: TableGame; players: { name: string; cents: number }[] }[];
  /** Die letzten Zahlungen, die jüngste zuerst. */
  payments: KassePayment[];
}

export const kasseGame = (x: unknown): TableGame => tableGame(x) ?? 'doppelkopf';
