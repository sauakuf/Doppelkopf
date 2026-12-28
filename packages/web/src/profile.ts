/**
 * Spielerprofil: was darin steht, wie es geprüft und über Geräte addiert wird. Reine Funktionen, die auch der Server
 * nutzt (server/profiles.ts). Gezählt und abgeglichen wird in `profile-store.ts`, beschriftet in `profile-rows.ts`.
 */
import { ERFOLGE, RARITIES } from './erfolge';
import { type Figure, cleanFigure } from './figure';
import { type Tally, addTally } from './games/party-stats';

export const PROFILE_GAMES = ['doppelkopf', 'skat', 'stiche', 'schafkopf', 'maumau', 'schwimmen', 'romme', 'dog'] as const;
export type ProfileGame = (typeof PROFILE_GAMES)[number];

/** Ein Ergebnis im Verlauf: Zeitpunkt und Punkte. */
export type FormPoint = readonly [t: number, points: number];
export interface GameStats {
  tally: Tally;
  /** Die jüngsten Ergebnisse, das neueste zuletzt. Sieht nur das eigene Konto. */
  form: FormPoint[];
}
export type Stats = Partial<Record<ProfileGame, GameStats>>;
export const FORM_MAX = 20;

export const VIEWS = ['pass', 'vitrine', 'zettel'] as const;
export type ProfileViewKind = (typeof VIEWS)[number];
/** Wer das Profil sieht: nur ich, Freunde und Gruppen, oder auch alle, mit denen ich gerade am Tisch sitze. */
export const AUDIENCES = ['ich', 'freunde', 'tisch'] as const;
export type Audience = (typeof AUDIENCES)[number];

export interface ProfileLook {
  view: ProfileViewKind;
  /** Erfolg als Wappen; null: der wertvollste. */
  emblem: string | null;
  /** Top-Erfolge; leer: die wertvollsten. */
  cards: string[];
  /** Eigene Figur für das Siegertreppchen; null: Standard in der Farbe, die einem am Tisch zufällt. */
  figure: Figure | null;
  audience: Audience;
}
export const CARDS_MAX = 3;
export const DEFAULT_LOOK: ProfileLook = { view: 'pass', emblem: null, cards: [], figure: null, audience: 'ich' };

/** Erreichte Karte mit ihrer höchsten Stufe (ab 0). */
export interface OwnedCard {
  id: string;
  tier: number;
}

/** Rangwerte der Online-Rangliste. */
export type Ranks = { doppelkopf?: number; skat?: number };

/** Antwort auf den eigenen Abgleich. */
export interface OwnProfile {
  since: number;
  look: ProfileLook;
  /** Was die anderen Geräte gezählt haben. */
  others: Stats;
  ranks: Ranks;
}
/** Profil eines anderen, wie es der Server herausgibt: ohne Verlauf und ohne Karten, die für mich noch geheim sind. */
export interface PublicProfile {
  id: string;
  name: string;
  since: number;
  look: Omit<ProfileLook, 'audience'>;
  stats: Partial<Record<ProfileGame, { tally: Tally }>>;
  ranks: Ranks;
  cards: OwnedCard[];
  /** So viele seiner Karten sind für mich noch geheim. */
  secret: number;
}
export interface ProfileList {
  friends: { id: string; name: string }[];
  table: { id: string; name: string }[];
}

const isRecord = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const oneOf = <T extends string>(all: readonly T[], x: unknown, or: T): T => ((all as readonly unknown[]).includes(x) ? (x as T) : or);
const isCard = (x: unknown): x is string => ERFOLGE.some((e) => e.id === x);

/** Fremde oder gespeicherte Daten prüfen; was nicht passt, fällt weg. */
export function cleanLook(raw: unknown): ProfileLook {
  const r = isRecord(raw) ? raw : {};
  return {
    view: oneOf(VIEWS, r.view, DEFAULT_LOOK.view),
    emblem: isCard(r.emblem) ? r.emblem : null,
    cards: Array.isArray(r.cards) ? [...new Set(r.cards.filter(isCard))].slice(0, CARDS_MAX) : [],
    figure: cleanFigure(r.figure),
    audience: oneOf(AUDIENCES, r.audience, DEFAULT_LOOK.audience),
  };
}

export function cleanStats(raw: unknown): Stats {
  const r = isRecord(raw) ? raw : {};
  const out: Stats = {};
  for (const g of PROFILE_GAMES) {
    const x = r[g];
    if (!isRecord(x) || !isRecord(x.tally)) continue;
    const tally = Object.fromEntries(Object.entries(x.tally).filter((e): e is [string, number] => /^[a-zA-Z]{1,24}$/.test(e[0]) && Number.isFinite(e[1])).slice(0, 60));
    const form = Array.isArray(x.form) ? x.form.filter((p): p is FormPoint => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)).slice(-FORM_MAX) : [];
    if ((tally.spiele ?? 0) > 0) out[g] = { tally, form };
  }
  return out;
}

/** Stände mehrerer Geräte addieren. */
export function addStats(...all: readonly Stats[]): Stats {
  const out: Stats = {};
  for (const s of all)
    for (const g of PROFILE_GAMES) {
      const x = s[g];
      if (!x) continue;
      const old = out[g];
      out[g] = old ? { tally: addTally(old.tally, x.tally), form: [...old.form, ...x.form].sort((a, b) => a[0] - b[0]).slice(-FORM_MAX) } : x;
    }
  return out;
}

/** Was seit dem Stand `base` dazukam (`since`: dessen Zeitpunkt). */
export function statsSince(now: Stats, base: Stats, since: number): Stats {
  const out: Stats = {};
  for (const g of PROFILE_GAMES) {
    const x = now[g];
    if (!x) continue;
    const old = base[g]?.tally ?? {};
    // Höchstwerte lassen sich nicht abziehen: Sie zählen nur, wenn sie seitdem übertroffen wurden.
    const tally = Object.fromEntries(Object.entries(x.tally).flatMap(([k, n]) => (!k.startsWith('max') ? [[k, n - (old[k] ?? 0)]] : n > (old[k] ?? -Infinity) ? [[k, n]] : [])));
    if ((tally.spiele ?? 0) > 0) out[g] = { tally, form: x.form.filter(([t]) => t > since) };
  }
  return out;
}

const byId = new Map(ERFOLGE.map((e, i) => [e.id, { e, i }]));
export const erfolgOf = (id: string) => byId.get(id)?.e;
export const rarityOf = (c: OwnedCard) => erfolgOf(c.id)!.tiers[c.tier]![1];

/** Wertvollste zuerst, bei gleicher Seltenheit in der Reihenfolge der Sammlung. */
export const bestFirst = (cards: readonly OwnedCard[]): OwnedCard[] =>
  cards.filter((c) => erfolgOf(c.id)?.tiers[c.tier]).sort((a, b) => RARITIES.indexOf(rarityOf(b)) - RARITIES.indexOf(rarityOf(a)) || byId.get(a.id)!.i - byId.get(b.id)!.i);

/** Wappen und Top-Erfolge; fehlt eine gewählte Karte (noch geheim für mich), rückt die wertvollste nach. */
export function showcase(all: readonly OwnedCard[], look: Pick<ProfileLook, 'emblem' | 'cards'>): { emblem: OwnedCard | null; cards: OwnedCard[] } {
  const sorted = bestFirst(all);
  const emblem = sorted.find((c) => c.id === look.emblem) ?? sorted[0] ?? null;
  const chosen = look.cards.flatMap((id) => sorted.find((c) => c.id === id) ?? []);
  return { emblem, cards: chosen.length ? chosen : sorted.filter((c) => c !== emblem).slice(0, CARDS_MAX) };
}

export const gamesTotal = (stats: Partial<Record<ProfileGame, { tally: Tally }>>): number => PROFILE_GAMES.reduce((n, g) => n + (stats[g]?.tally.spiele ?? 0), 0);
