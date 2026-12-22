import { useEffect, useState } from 'react';
import { type Account, liga, loadAccount, onAccountChange } from './account';
import { betaFetchInit, isNativeApp, loadBeta, normServer, withKey } from './beta';
import { fromB64u, toB64u } from './base64url';
import { savedServerUrl } from './online-choice';
import { type PushKind, pushMessage } from './net/push-texts';
import { readJson, writeJson } from './storage';

/**
 * Benachrichtigungen, wenn man online gebraucht wird (am Zug, „Weiter“, Abstimmung, Spielbeginn), während
 * die Seite oder App im Hintergrund liegt oder geschlossen ist. Standardmäßig aus.
 *
 * - Browser: Web Push. Das Gerät meldet sich beim eigenen Server an (server/push.ts) und gibt am Tisch nur
 *   eine Abo-Nummer weiter. Klappt auch bei geschlossenem Tab, solange der Browser läuft.
 * - Android-App: Die App zeigt die Meldung selbst, solange die Verbindung zum Tisch steht
 *   (@capacitor/local-notifications). Für Meldungen bei ganz geschlossener App bräuchte es Firebase.
 */

const KEY = 'doppelkopf.push.v1';

interface Saved {
  on: boolean;
  /** Web Push: Server, bei dem das Abo angemeldet ist, und die Nummer dort. */
  server?: string;
  id?: string;
}

function load(): Saved {
  const r = readJson<Partial<Saved>>(KEY);
  return { on: r?.on === true, ...(typeof r?.server === 'string' ? { server: r.server } : {}), ...(typeof r?.id === 'string' ? { id: r.id } : {}) };
}

function save(s: Saved) {
  writeJson(KEY, s);
  listeners.forEach((f) => f());
}

const listeners = new Set<() => void>();
/** Bei jeder Änderung (ein/aus, neu angemeldet). Liefert die Abmeldung. */
export function onPushChange(f: () => void): () => void {
  listeners.add(f);
  return () => void listeners.delete(f);
}

const norm = (u: string) => normServer(u).replace(/^ws/, 'http');

export type PushMode = 'web' | 'app' | null;

/** Was dieses Gerät kann: Web Push (Browser), Meldungen der App selbst (Android) oder nichts. */
function pushMode(): PushMode {
  if (isNativeApp()) return 'app';
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return null;
  const secure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  return secure && import.meta.env.PROD ? 'web' : null;
}

/** Angaben für `hello` und `{t:'push'}` am Tisch auf diesem Server. */
export function pushHello(serverUrl: string): { push?: string; nudge?: boolean } {
  const s = load();
  if (!s.on) return {};
  if (pushMode() === 'web' && s.id && s.server === norm(serverUrl)) return { push: s.id };
  // Ohne passendes Abo zeigt die Seite/App die Meldung selbst, solange die Verbindung steht.
  return { nudge: true };
}

async function post<T>(server: string, op: string, body: unknown): Promise<T> {
  const r = await fetch(withKey(`${norm(server)}/push/${op}`), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), ...betaFetchInit() });
  if (!r.ok) throw new Error(r.status === 404 ? 'Der Server kennt noch keine Benachrichtigungen.' : `Server antwortet mit ${r.status}.`);
  return (await r.json()) as T;
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register('./sw.js'));
  await navigator.serviceWorker.ready;
  return reg;
}

/** Abo beim Server anmelden (oder auffrischen). */
async function subscribe(server: string): Promise<string> {
  const reg = await registration();
  const { key } = await post<{ key: string }>(server, 'key', {});
  let sub = await reg.pushManager.getSubscription();
  // Ein Abo für einen anderen Serverschlüssel taugt nicht: neu abonnieren.
  const old = sub?.options.applicationServerKey;
  if (sub && (!old || toB64u(new Uint8Array(old)) !== key)) {
    await sub.unsubscribe().catch(() => false);
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64u(key) as BufferSource });
  const { id } = await post<{ id: string }>(server, 'register', { sub: sub.toJSON() });
  return id;
}

/**
 * Einschalten: fragt nach der Erlaubnis und meldet das Gerät an. `server`: Adresse des eigenen Servers
 * (für Web Push nötig). Liefert einen Fehlertext oder null.
 */
async function enablePush(server: string): Promise<string | null> {
  const mode = pushMode();
  if (!mode) return 'Dieses Gerät oder dieser Browser kann keine Benachrichtigungen.';
  try {
    if (mode === 'app') {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      const p = await LocalNotifications.requestPermissions();
      if (p.display !== 'granted') return 'Benachrichtigungen sind für die App nicht erlaubt (Android-Einstellungen → Apps → Doppelkopf).';
      save({ on: true });
      return null;
    }
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return 'Der Browser hat Benachrichtigungen nicht erlaubt. Das lässt sich in den Website-Einstellungen ändern.';
    if (!/^https?:\/\//.test(norm(server))) {
      save({ on: true });
      return 'Eingeschaltet. Ohne Serveradresse (Online spielen → Über eigenen Server) kommen Meldungen nur, solange die Seite offen ist.';
    }
    const id = await subscribe(server);
    save({ on: true, server: norm(server), id });
    return null;
  } catch (e) {
    save({ on: true });
    return `Eingeschaltet, aber die Anmeldung beim Server klappte nicht (${e instanceof Error ? e.message : String(e)}). Meldungen kommen dann nur, solange die Seite offen ist.`;
  }
}

/**
 * Einladungen von Freunden: Das Spielerkonto muss wissen, auf welchen Geräten es Meldungen bekommt. Dafür geht das
 * vollständige Abo an den Server (server/friends.ts, `addDevice`), nicht nur die Nummer, die auch ein Gastgeber kennt.
 */
async function tellAccount(op: 'geraet' | 'geraet-weg', a: Account | null): Promise<void> {
  if (!a || pushMode() !== 'web') return;
  const s = load();
  if (op === 'geraet' && (!s.on || !s.id || s.server !== norm(a.server))) return;
  try {
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    if (sub) await liga(a.server, op, { secret: a.secret, sub: sub.toJSON() });
  } catch {
    // Beim nächsten Start noch einmal.
  }
}

/** Beim Start der App: Gerät und Konto verbinden und bei Änderungen nachziehen. */
export function setupInvites(): void {
  void tellAccount('geraet', loadAccount());
  onPushChange(() => void tellAccount('geraet', loadAccount()));
  onAccountChange((now, before) => void (before && before.id !== now?.id ? tellAccount('geraet-weg', before) : Promise.resolve()).then(() => tellAccount('geraet', now)));
}

/** Ausschalten: Abo beim Server und im Browser löschen. */
async function disablePush(): Promise<void> {
  const s = load();
  save({ on: false });
  if (pushMode() !== 'web') return;
  await tellAccount('geraet-weg', loadAccount());
  try {
    if (s.server && s.id) await post(s.server, 'unregister', { id: s.id }).catch(() => null);
    const reg = await navigator.serviceWorker.getRegistration();
    await (await reg?.pushManager.getSubscription())?.unsubscribe();
  } catch {
    // egal
  }
}

/** Beim Platznehmen am Tisch: Ist das Abo für einen anderen Server angemeldet, hier neu anmelden. */
export async function ensurePushFor(server: string): Promise<void> {
  const s = load();
  if (!s.on || pushMode() !== 'web' || !/^https?:\/\//.test(norm(server)) || s.server === norm(server)) return;
  if (Notification.permission !== 'granted') return;
  try {
    const id = await subscribe(server);
    save({ on: true, server: norm(server), id });
  } catch {
    // Dann eben nur Meldungen, solange die Seite offen ist.
  }
}

let nextId = 1;

/** Meldung der Seite/App selbst (ohne Server), nur wenn sie gerade im Hintergrund liegt. */
export async function showLocalNotice(kind: PushKind, code: string): Promise<void> {
  if (!load().on || (typeof document !== 'undefined' && document.visibilityState === 'visible')) return;
  const m = pushMessage(kind, code);
  try {
    if (pushMode() === 'app') {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      await LocalNotifications.schedule({ notifications: [{ id: nextId++, title: m.title, body: m.body }] });
      return;
    }
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    if (reg) await reg.showNotification(m.title, { body: m.body, tag: m.tag, icon: './icons/icon-192.png', badge: './icons/favicon-32.png' });
    else new Notification(m.title, { body: m.body, tag: m.tag, icon: './icons/icon-192.png' });
  } catch {
    // Keine Meldung möglich.
  }
}

/** Für die Einstellungen: Zustand und Schalter. */
export function usePush(server: string) {
  const [s, setS] = useState(load);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => onPushChange(() => setS(load())), []);
  return {
    mode: pushMode(),
    on: s.on,
    busy,
    note,
    toggle: async (want: boolean) => {
      setBusy(true);
      setNote(null);
      if (want) setNote(await enablePush(server));
      else await disablePush();
      setBusy(false);
    },
  };
}

/** Gastgeber am eigenen Gerät: Web Push an einen Mitspieler über den eigenen Server auslösen. */
export function sendPush(server: string, id: string, kind: PushKind, code: string): void {
  if (!/^https?:\/\//.test(norm(server))) return;
  void post(server, 'notify', { id, kind, code }).catch(() => null);
}

/** Der eigene Server für das Abo: wie unter „Online spielen“ eingetragen, sonst der Beta-Server, sonst diese Seite. */
export function pushServerGuess(): string {
  const own = savedServerUrl();
  if (/^(https?|wss?):\/\//.test(own)) return norm(own);
  const beta = loadBeta();
  if (beta && /^https?:\/\//.test(beta.server)) return norm(beta.server);
  return typeof location !== 'undefined' && /^https?:$/.test(location.protocol) ? location.origin : '';
}
