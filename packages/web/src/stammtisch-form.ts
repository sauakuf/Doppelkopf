/**
 * Wie es für alle am Stammtisch sonst läuft: frühere Doppelkopf-Partien vor der gerade beendeten, für die Schlagzeile
 * des Abends. Reine Funktionen, dazu die Anfrage an den Server (nur für Mitglieder).
 */
import { type SessionState, roundPoints } from '@doppelkopf/engine';
import { liga, loadAccount } from './account';
import type { DayRound } from './stammtisch-day';

/** So viele Partien muss der Stammtisch vorher gespielt haben, damit verglichen wird. */
export const TABLE_MIN = 10;
/** Und so viele davon jemand selbst, damit „sonst“ etwas aussagt. */
export const OWN_MIN = 5;
/** So lange wartet die Schlagzeile höchstens auf den Server. */
const WAIT_MS = 4000;

/** Frühere Partien eines Teilnehmers, die älteste zuerst. */
export type Past = readonly { deals: number; points: number; won: boolean }[];

/**
 * Je Teilnehmer der Partie seine früheren (null: Computer oder zu wenige). Null, wenn der Stammtisch noch zu wenig
 * gespielt hat oder die Partie dort nicht zu finden ist. Erkannt wird sie am Endstand; was danach kam, zählt nicht,
 * die Schlagzeile bleibt also auch später dieselbe.
 */
export function pastOf(rounds: readonly DayRound[], s: SessionState): (Past | null)[] | null {
  // Nach „Weiterspielen“ stehen vom selben Abend schon Teile in der Liste: kein Vergleich mit sich selbst.
  if (s.booked) return null;
  const doko = rounds.filter((r) => r.game === 'doppelkopf');
  const at = doko.map((r) => r.players.length === s.players.length && r.players.every((p, i) => roundPoints(p.points) === roundPoints(s.totals[i]!))).lastIndexOf(true);
  if (at < 0) return null;
  const before = doko.slice(0, at).filter((r) => r.deals > 0 && r.players.filter((p) => !p.computer).length > 1);
  if (before.length < TABLE_MIN) return null;
  return doko[at]!.players.map((me) => {
    if (me.computer) return null;
    const own = before.flatMap((r) => r.players.filter((p) => p.id === me.id).map((p) => ({ deals: r.deals, points: p.points, won: p.won })));
    return own.length < OWN_MIN ? null : own;
  });
}

/** Fragt den Server. Ohne Konto, als Gast oder ohne Verbindung gibt es keinen Vergleich. */
export async function loadPast(group: string, s: SessionState): Promise<(Past | null)[] | null> {
  const a = loadAccount();
  if (!a) return null;
  try {
    const { rounds } = await liga<{ rounds: DayRound[] }>(a.server, 'stammtisch-runden', { secret: a.secret, group }, AbortSignal.timeout(WAIT_MS));
    return pastOf(rounds, s);
  } catch {
    return null;
  }
}
