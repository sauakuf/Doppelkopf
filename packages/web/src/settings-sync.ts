/**
 * Gleiche Einstellungen auf allen Geräten: Mit Spielerkonto gehen die Einstellungen an den Server (`server/settings.ts`).
 * Abgeglichen wird jede einzeln. Dieses Gerät merkt sich, was beim letzten Mal galt (`seen`), und schickt nur, was hier
 * seitdem geändert wurde; alles andere übernimmt es vom Server. Meldet sich ein Gerät neu an, gilt der Stand des Kontos,
 * und was dort noch fehlt und hier vom Standard abweicht, kommt dazu. Eigene Regelsets (`rule-sets.ts`) gehen einzeln mit, unter
 * `regeln.<Spiel>.<Kennung>`. Fehlt dort eines, das dieses Gerät schon abgeglichen hatte, wurde es anderswo gelöscht.
 */
import { useSyncExternalStore } from 'react';
import { liga, onAccountChange } from './account';
import { erfolgeAccount } from './erfolge-store';
import { GAMES, readSkatPrefs, skatPrefsStore } from './games/skat/skat-prefs';
import { LOOK_KEYS, type OwnLooks, lookStore } from './look';
import { prefsStore, readPrefs } from './prefs';
import { RULE_SET_GAMES, type RuleSetEntry, ruleSetStore } from './rule-sets';
import { savedStore } from './storage';

/** Spielerkonto auf dem Server dieser App, sonst null. */
export const settingsAccount = erfolgeAccount;

export interface SyncOptions {
  /** Dieses Gerät macht nicht mit. */
  off: boolean;
  /** Auch abgleichen, was von der Bildschirmgröße abhängt. */
  sizes: boolean;
}
interface SyncSaved extends SyncOptions {
  account: string | null;
  /** Stand nach dem letzten Abgleich, je Einstellung als JSON. */
  seen: Record<string, string>;
}

const saved = savedStore<SyncSaved>('doppelkopf.sync.v1', (raw) => {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<SyncSaved>;
  return { off: r.off === true, sizes: r.sizes === true, account: typeof r.account === 'string' ? r.account : null, seen: r.seen && typeof r.seen === 'object' ? r.seen : {} };
});
export const syncOptions = (): SyncOptions => saved.get();

type Values = Record<string, unknown>;

/** Vorlesestimmen heißen auf jedem Gerät anders. */
const NEVER = new Set(['prefs.speechVoice', 'skat.v']);
const SIZES = /^prefs\.(textScale|handLayout|tableLayout)$|^(skat|own\.\w+)\.cardSize$/;
const takesPart = (key: string) => !NEVER.has(key) && (saved.get().sizes || !SIZES.test(key));

const flat = (prefix: string, o: object): Values => Object.fromEntries(Object.entries(o).map(([k, v]) => [`${prefix}.${k}`, v]));

/** Gehört der Name zu einem eigenen Regelset eines Spiels, das diese Version kennt? */
const isRuleSet = (key: string) => RULE_SET_GAMES.some((g) => key.startsWith(`regeln.${g}.`));

/** Alle Einstellungen dieses Geräts, die mitmachen. Regelsets, die es hier nicht (mehr) gibt, sind `null`; `known` nennt weitere davon. */
function current(known: readonly string[] = []): Values {
  const gone = [...Object.keys(saved.get().seen), ...known].filter(isRuleSet).map((k) => [k, null] as const);
  const sets = RULE_SET_GAMES.flatMap((g) => ruleSetStore(g).get().map(({ id, ...set }) => [`regeln.${g}.${id}`, set] as const));
  const own = lookStore.get();
  const looks = GAMES.flatMap((g) => LOOK_KEYS.map((k) => [`own.${g.id}.${k}`, own[g.id]?.[k] ?? null] as const));
  const all = { ...flat('prefs', prefsStore.get()), ...flat('skat', skatPrefsStore.get()), ...Object.fromEntries(looks), ...Object.fromEntries([...gone, ...sets]) };
  return Object.fromEntries(Object.entries(all).filter(([k]) => takesPart(k)));
}

/** Werte vom Server übernehmen. Die Speicher prüfen sie; was diese Version nicht kennt, wird zum Standard. */
function apply(values: Values): void {
  const part = (prefix: string) => Object.entries(values).flatMap(([k, v]) => (k.startsWith(prefix) ? [[k.slice(prefix.length), v] as const] : []));
  const prefs = part('prefs.');
  if (prefs.length) prefsStore.set({ ...prefsStore.get(), ...Object.fromEntries(prefs) });
  const skat = part('skat.');
  if (skat.length) skatPrefsStore.set({ ...skatPrefsStore.get(), ...Object.fromEntries(skat) });
  const own = part('own.');
  if (own.length) {
    const looks: Record<string, Values> = structuredClone(lookStore.get()) as Record<string, Values>;
    for (const [path, v] of own) {
      const [game, key] = path.split('.') as [string, string];
      looks[game] = { ...looks[game], [key]: v };
    }
    lookStore.set(looks as OwnLooks);
  }
  for (const g of RULE_SET_GAMES) {
    const sets = part(`regeln.${g}.`);
    if (!sets.length) continue;
    const kept = ruleSetStore(g).get().filter((x) => !sets.some(([id]) => id === x.id));
    ruleSetStore(g).set([...kept, ...sets.flatMap(([id, v]) => (v ? [{ ...(v as Omit<RuleSetEntry, 'id'>), id }] : []))]);
  }
}

const json = JSON.stringify;
const pick = (v: Values, want: (key: string) => boolean): Values => Object.fromEntries(Object.entries(v).filter(([k]) => want(k)));

/** Hier geändert seit dem letzten Abgleich. */
function changes(now: Values): Values {
  const { seen } = saved.get();
  return pick(now, (k) => seen[k] !== undefined && seen[k] !== json(now[k]));
}

/** Weicht der Wert vom Standard ab? Das eigene Aussehen eines Spiels fehlt dort immer. */
function isCustom(key: string, value: unknown): boolean {
  if (key.startsWith('own.') || isRuleSet(key)) return value !== null;
  const usual: Values = { ...flat('prefs', readPrefs(null)), ...flat('skat', readSkatPrefs(null)) };
  return json(value) !== json(usual[key]);
}

let error: string | null = null;
const errorListeners = new Set<() => void>();
function setError(e: string | null): void {
  error = e;
  errorListeners.forEach((l) => l());
}

let running: Promise<void> | null = null;
/** Jetzt abgleichen. Läuft schon ein Abgleich, kommt danach noch einer. */
export function syncSettings(): Promise<void> {
  const next = (running ?? Promise.resolve()).then(syncOnce).finally(() => {
    if (running === next) running = null;
  });
  running = next;
  return next;
}

async function syncOnce(): Promise<void> {
  const a = settingsAccount();
  if (!a || saved.get().off) return;
  // Anderes Konto: Es zählt dessen Stand, nicht was hier für das vorige geändert wurde.
  if (saved.get().account !== a.id) saved.set({ ...saved.get(), account: a.id, seen: {} });
  /** Inzwischen kann jemand das Konto gewechselt oder den Abgleich ausgeschaltet haben. */
  const stale = () => settingsAccount()?.id !== a.id || saved.get().off || saved.get().account !== a.id;
  try {
    const sent = current();
    const { data } = await liga<{ data: Values }>(a.server, 'einstellungen', { secret: a.secret, changes: changes(sent) });
    if (stale()) return;
    // Was sich während der Anfrage geändert hat, bleibt und geht beim nächsten Mal mit.
    const now = current(Object.keys(data));
    const before = (k: string) => (isRuleSet(k) ? (sent[k] ?? null) : sent[k]);
    const calm = (k: string) => k in now && json(now[k]) === json(before(k));
    const { seen } = saved.get();
    const removed = pick(now, (k) => isRuleSet(k) && seen[k] !== undefined && !(k in data));
    const news = { ...data, ...Object.fromEntries(Object.keys(removed).map((k) => [k, null])) };
    apply(pick(news, (k) => calm(k) && json(news[k]) !== json(now[k])));
    // Gemerkt wird der geprüfte Wert: Kennt diese Version einen neueren nicht, soll sie ihn nicht überall zurücksetzen.
    const after = current();
    const missing = pick(after, (k) => !(k in data) && isCustom(k, after[k]));
    if (Object.keys(missing).length) await liga(a.server, 'einstellungen', { secret: a.secret, changes: missing });
    if (stale()) return;
    const agreed = Object.keys(after).map((k) => [k, calm(k) ? after[k] : sent[k]] as const);
    saved.set({ ...saved.get(), seen: Object.fromEntries(agreed.filter(([k, v]) => !(isRuleSet(k) && v === null)).map(([k, v]) => [k, json(v)])) });
    setError(null);
    changedHere();
  } catch (e) {
    setError((e as Error).message);
  }
}

const SOON_MS = 2_000;
const AGAIN_MS = 60_000;
let timer: ReturnType<typeof setTimeout> | null = null;
let last = 0;
function syncNow(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  last = Date.now();
  void syncSettings();
}
/** Nach einer Änderung hier: bald abgleichen; mehrere kurz nacheinander ergeben eine Anfrage. */
function changedHere(): void {
  if (timer || saved.get().off || !settingsAccount()) return;
  const now = current();
  const added = Object.keys(now).some((k) => isRuleSet(k) && saved.get().seen[k] === undefined);
  if (!added && !Object.keys(changes(now)).length) return;
  timer = setTimeout(syncNow, SOON_MS);
}

export function setSyncOptions(o: Partial<SyncOptions>): void {
  const next = { ...saved.get(), ...o };
  // Wer wieder mitmacht, übernimmt den Stand des Kontos.
  const seen = next.off ? {} : pick(next.seen, (k) => next.sizes || !SIZES.test(k));
  saved.set({ ...next, seen: seen as Record<string, string> });
  if (!next.off) syncNow();
}

/** Beim Start der App: abgleichen und bei jeder Änderung, Anmeldung und Rückkehr zur App wieder. */
export function setupSettingsSync(): void {
  for (const s of [prefsStore, skatPrefsStore, lookStore, ...RULE_SET_GAMES.map(ruleSetStore)]) s.subscribe(changedHere);
  onAccountChange((now) => now && syncNow());
  document.addEventListener('visibilitychange', () => {
    // Beim Weggehen Offenes gleich schicken, beim Zurückkommen nachsehen, was sich anderswo geändert hat.
    if (document.visibilityState === 'hidden' ? timer : Date.now() - last > AGAIN_MS) syncNow();
  });
  syncNow();
}

const errorNow = () => error;
const onError = (l: () => void) => {
  errorListeners.add(l);
  return () => void errorListeners.delete(l);
};
/** Für die Einstellungen: was eingestellt ist und ob der letzte Abgleich scheiterte. */
export function useSyncState(): SyncOptions & { error: string | null } {
  const { off, sizes } = useSyncExternalStore(saved.subscribe, saved.get, saved.get);
  return { off, sizes, error: useSyncExternalStore(onError, errorNow, errorNow) };
}
