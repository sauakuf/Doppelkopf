/**
 * Erfolge auf diesem Gerät. Mit Spielerkonto gleicht `syncErfolge` sie mit dem Server ab, dann sind sie auf allen
 * Geräten gleich. Meldet sich hier ein anderes Konto an, bekommt es seinen eigenen Stand.
 */
import { type Account, liga, loadAccount, onAccountChange } from './account';
import { ACCOUNT_CARD, type ErfolgeData, addTo, award, cleanData, emptyData, merge, withAccount } from './erfolge';
import { serverBase } from './error-report';
import { readJson, writeJson } from './storage';

const KEY = 'doppelkopf.erfolge.v1';
/** So viele Partien merkt sich das Gerät, um kein Spiel doppelt zu zählen. */
const PARTIES_MAX = 80;

/** Was von einer Partie schon gezählt ist. */
export interface PartyMark {
  /** So viele Spiele sind gezählt. */
  n: number;
  /** Doppelkopf: davon vom Computer für mich gespielt. In den Partien von `party-stats`: davon von mir gespielt. */
  stood?: number;
  /** Doppelkopf: gefangene Füchse, geholte Karlchen und gewonnene Soli in jeder der letzten selbst gespielten Runden. */
  recent?: number[][];
  /** Größter Rückstand auf den Führenden bisher. */
  behind?: number;
  /** Der schwächste Gegner bisher (siehe `foeOf`); fehlt, wenn die Partie nicht von Anfang an mitgezählt ist. */
  foe?: number;
  /** Einen Tipp geholt oder eine Karte zurückgenommen. */
  helped?: true;
  /** Doppelkopf: selbst falsch bedient. */
  revoked?: boolean;
  /** Je gezähltem Spiel: war ich danach Letzter? („1“ ja, „0“ nein, „?“ unbekannt) */
  last?: string;
  /** Ende der Partie ist gezählt (zählt nach „Doch weiterspielen“ nicht noch einmal). */
  done?: boolean;
}

export interface ErfolgeState {
  /** Konto, zu dem der Stand gehört (null: noch keins). */
  owner: string | null;
  /** Zufälliges Kennzeichen dieses Geräts für die Zähler. */
  dev: string;
  data: ErfolgeData;
  parties: Record<string, PartyMark>;
  /** Zuletzt in Folge gewonnene Runden (Doppelkopf). */
  run?: number;
  /** Karten mit neuer Stufe, die in der Sammlung noch niemand angesehen hat. */
  unseen: string[];
}

const read = (key: string): ErfolgeState | null => {
  const s = readJson<ErfolgeState>(key);
  if (!s || typeof s.dev !== 'string') return null;
  return { owner: typeof s.owner === 'string' ? s.owner : null, dev: s.dev, data: cleanData(s.data), run: typeof s.run === 'number' ? s.run : 0, parties: s.parties && typeof s.parties === 'object' ? s.parties : {}, unseen: Array.isArray(s.unseen) ? s.unseen : [] };
};

/** Stand dieses Geräts, null beim allerersten Mal. */
export function readErfolge(): ErfolgeState | null {
  const s = read(KEY);
  const now = loadAccount()?.id ?? null;
  if (!s || !now || s.owner === now) return s;
  if (s.owner === null) return { ...s, owner: now };
  // Anderes Konto: Der bisherige Stand wartet, bis sein Konto sich hier wieder anmeldet.
  writeJson(`${KEY}.${s.owner}`, s);
  const own = read(`${KEY}.${now}`) ?? { ...freshState(), owner: now };
  writeJson(KEY, own);
  return own;
}

export const freshState = (): ErfolgeState => ({ owner: loadAccount()?.id ?? null, dev: Math.random().toString(36).slice(2, 10), data: emptyData(), parties: {}, unseen: [] });

export const loadErfolge = (): ErfolgeState => readErfolge() ?? freshState();

export interface Unlock {
  id: string;
  tier: number;
}
/** `past`: aus Spielen von vor der Einführung oder von einem anderen Gerät, nicht gerade eben erreicht. */
type Listener = (unlocks: Unlock[], past: boolean) => void;
const listeners = new Set<Listener>();
export function onUnlock(f: Listener): () => void {
  listeners.add(f);
  return () => void listeners.delete(f);
}

/** Neue Stufen vergeben, speichern und melden. */
export function saveErfolge(s: ErfolgeState, past = false, now = Date.now()): void {
  const { data, fresh } = award(s.data, now);
  const parties = Object.fromEntries(Object.entries(s.parties).slice(-PARTIES_MAX));
  writeJson(KEY, { ...s, data, parties, unseen: [...new Set([...s.unseen, ...fresh.map((f) => f.id)])] });
  if (!fresh.length) return;
  // Die Karte fürs Konto kommt nicht aus früheren Spielen, auch wenn der Abgleich sie bringt.
  const onlyAccount = fresh.every((f) => f.id === ACCOUNT_CARD);
  listeners.forEach((f) => f(fresh, past && !onlyAccount));
  seen.forEach((f) => f());
}

const seen = new Set<() => void>();
/** Meldet, sobald sich ändert, welche Karten noch niemand angesehen hat. */
export function onUnseen(f: () => void): () => void {
  seen.add(f);
  return () => void seen.delete(f);
}

/** Karten gelten als angesehen: eine bestimmte oder alle. */
export function markSeen(id?: string): void {
  const s = readErfolge();
  if (!s?.unseen.length || (id && !s.unseen.includes(id))) return;
  writeJson(KEY, { ...s, unseen: id ? s.unseen.filter((x) => x !== id) : [] });
  seen.forEach((f) => f());
}

/** Zähler dieses Geräts erhöhen. */
export function bump(s: ErfolgeState, key: string, by = 1): void {
  if (!by) return;
  const own = s.data.counts[s.dev] ?? {};
  s.data = { ...s.data, counts: { ...s.data.counts, [s.dev]: { ...own, [key]: (own[key] ?? 0) + by } } };
}
export function raise(s: ErfolgeState, key: string, to: number): void {
  if (to > (s.data.best[key] ?? 0)) s.data = { ...s.data, best: { ...s.data.best, [key]: to } };
}
export function put(s: ErfolgeState, key: string, values: readonly string[]): void {
  if (values.some((v) => !s.data.sets[key]?.includes(v))) s.data = addTo(s.data, key, values);
}
/** Eben ein Konto angelegt: Die Karte dafür gibt es sofort, nicht erst mit dem nächsten Abgleich. */
export function accountCreated(): void {
  const s = loadErfolge();
  saveErfolge({ ...s, data: withAccount(s.data) });
}
/** Partie merken; die zuletzt gespielten stehen hinten und bleiben am längsten. */
export function mark(s: ErfolgeState, id: string, m: PartyMark): void {
  const { [id]: _, ...rest } = s.parties;
  s.parties = { ...rest, [id]: m };
}

// ---------------------------------------------------------------------------
// Abgleich mit dem Server
// ---------------------------------------------------------------------------

export function erfolgeAccount(): Account | null {
  const server = serverBase();
  return server ? loadAccount(server) : null;
}

const synced = new Set<() => void>();
/** Meldet jeden gelungenen Abgleich; der kommt auch bald nach jedem beendeten Spiel. */
export const onErfolgeSynced = (f: () => void): void => void synced.add(f);

/** Mit dem Server abgleichen. Liefert eine Fehlermeldung oder null. */
export async function syncErfolge(): Promise<string | null> {
  const a = erfolgeAccount();
  if (!a) return null;
  try {
    const r = await liga<{ data: unknown }>(a.server, 'erfolge', { secret: a.secret, data: loadErfolge().data });
    // Inzwischen kann hier weitergespielt oder das Konto gewechselt worden sein.
    const s = loadErfolge();
    if (s.owner === a.id) saveErfolge({ ...s, data: merge(s.data, cleanData(r.data)) }, true);
    synced.forEach((f) => f());
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

const SYNC_MS = 15_000;
let timer: ReturnType<typeof setTimeout> | null = null;
/** Bald abgleichen; mehrere Spiele kurz nacheinander ergeben nur eine Anfrage. */
export function syncSoon(): void {
  if (timer || !erfolgeAccount()) return;
  timer = setTimeout(() => {
    timer = null;
    void syncErfolge();
  }, SYNC_MS);
}
onAccountChange((now) => now && syncSoon());

/** Konto gelöscht: Der Stand auf diesem Gerät gehört wieder niemandem und geht in ein später angelegtes Konto über. */
export function releaseErfolge(account: string): void {
  const s = read(KEY);
  if (s?.owner === account) writeJson(KEY, { ...s, owner: null });
}
