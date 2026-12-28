/**
 * Gästen ein Spielerkonto vorschlagen, ohne zu nerven: im Warteraum eines Stammtischs oder nach dem Verlassen eines Tisches,
 * an dem eine Online-Partie zu Ende gespielt wurde. Beide Stellen teilen sich eine Antwort: in einem Monat wieder oder nie.
 */
import { loadAccount, onAccountChange } from './account';
import { readJson, writeJson } from './storage';

const KEY = 'doppelkopf.kontofrage.v1';
const MONTH_MS = 30 * 24 * 60 * 60_000;

/** Darf jetzt gefragt werden? Nie mit Konto, auch wenn es auf einem anderen Server liegt. */
export function askAccountDue(now = Date.now()): boolean {
  if (loadAccount()) return false;
  const until = readJson<unknown>(KEY);
  return until !== 'nie' && !(typeof until === 'number' && now < until);
}

export const askAccountLater = (now = Date.now()): void => writeJson(KEY, now + MONTH_MS);
export const askAccountNever = (): void => writeJson(KEY, 'nie');

// Wer sich abmeldet oder sein Konto löscht, kennt Konten schon.
onAccountChange((now) => !now && askAccountNever());

let finished = false;
/** Eine Online-Partie, in der man mitgespielt hat, ist zu Ende. */
export const noteOnlineFinished = (): void => void (finished = true);
/** Gab es seit dem letzten Aufruf eine? */
export function takeOnlineFinished(): boolean {
  const was = finished;
  finished = false;
  return was;
}
