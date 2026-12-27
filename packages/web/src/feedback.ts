/**
 * Fehler melden und Wünsche einreichen (Zahnrad → „Hilfe und mehr“ → „Fehler oder Wunsch melden“): geht an den eigenen Server,
 * der alles unter /feedback für den Betreiber sammelt (server/feedback.ts).
 */
import { loadAccount } from './account';
import { betaFetchInit, withKey } from './beta';
import { errorContext } from './error-report';
import { readText, writeText } from './storage';

export type FeedbackKind = 'fehler' | 'wunsch';

/** So viele Meldungen und Wünsche zusammen darf ein Spieler nach der Beta schicken (Kalendertag und Woche ab Montag, deutsche Zeit). */
export const FEEDBACK_PER_DAY = 5;
export const FEEDBACK_PER_WEEK = 15;
export const FEEDBACK_MIN = 5;
export const FEEDBACK_MAX = 2000;

/** Was die App schickt. */
export interface FeedbackInput {
  /** Zufällige Kennung dieser Meldung: Ein zweiter Versuch nach einem Abbruch legt sie nicht doppelt an. */
  ref: string;
  /** Zufällige Kennung des Geräts, nur für die Grenze. */
  device: string;
  kind: FeedbackKind;
  text: string;
  name?: string;
  /** Anmeldecode des Spielerkontos; der Server macht daraus Kennung und Name und speichert ihn nicht. */
  konto?: string;
  /** Welches Spiel, ob online. */
  place?: string;
  agent?: string;
  screen?: string;
  /** Spielcode zum Nachspielen. */
  game?: string;
}

export interface FeedbackAnswer {
  /** So viele gehen heute noch; null: unbegrenzt (Beta). */
  left: number | null;
}

const DEVICE_KEY = 'doppelkopf.feedback.device';

export const newRef = (): string => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');

function deviceId(): string {
  const known = readText(DEVICE_KEY);
  if (known) return known;
  const id = newRef();
  writeText(DEVICE_KEY, id);
  return id;
}

/** Schickt die Meldung ab. Wirft mit einem Text für den Spieler. */
export async function sendFeedback(server: string, m: Pick<FeedbackInput, 'ref' | 'kind' | 'text' | 'name' | 'place' | 'game'>): Promise<FeedbackAnswer> {
  const body: FeedbackInput = {
    ...m,
    device: deviceId(),
    konto: loadAccount(server)?.secret,
    place: [m.place, errorContext()].filter(Boolean).join(' · '),
    agent: navigator.userAgent,
    screen: `${window.innerWidth}×${window.innerHeight}`,
  };
  let r: Response;
  try {
    // text/plain: so braucht der Browser aus der App heraus keine Vorabanfrage.
    r = await fetch(withKey(`${server}/feedback`), { ...betaFetchInit(), method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify(body) });
  } catch {
    throw new Error('Keine Verbindung zum Server. Dein Text bleibt stehen, versuch es gleich noch einmal.');
  }
  const j = (await r.json().catch(() => null)) as (FeedbackAnswer & { error?: string }) | null;
  if (r.ok && j) return { left: j.left ?? null };
  throw new Error(j?.error ?? (r.status === 401 ? 'Der Server möchte das Beta-Passwort.' : r.status === 429 ? 'Zu viele Anfragen, bitte kurz warten.' : 'Der Server konnte die Meldung nicht annehmen.'));
}
