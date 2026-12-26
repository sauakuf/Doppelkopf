/** „Doch weiterspielen“ nach dem Rundenende: Auswahl und Abstimmung, gleich für Doppelkopf und Skat. */

/** Auswahl beim Weiterspielen (Anzahl weiterer Runden). */
export const MORE_ROUNDS = [1, 2, 4, 8, 16] as const;

/**
 * Doppelkopf: höchstens so oft reihum geben, je Spiel und beim Weiterspielen. Am Bildschirm ist eine Runde einmal Geben; gerechnet
 * und gespeichert wird in Umläufen (`rounds`: jeder gibt einmal), zu viert also in Viererschritten.
 */
export const CIRCLES: readonly number[] = Array.from({ length: 16 }, (_, i) => i + 1);

export const isMoreRounds = (n: number): boolean => (MORE_ROUNDS as readonly number[]).includes(n);

/** Vorschlag, noch so viele Runden zu spielen, und welche Teilnehmer dafür sind. */
export interface MoreVote {
  rounds: number;
  yes: number[];
}

interface MoreSession {
  finished: boolean;
  players: readonly { computer: boolean }[];
  more?: MoreVote;
}

/**
 * Teilnehmer `p` möchte noch `rounds` Runden weiterspielen (0 = doch nicht). Eine andere Anzahl ist ein
 * neuer Vorschlag, dem die anderen neu zustimmen müssen. Ungültiges lässt die Runde unverändert.
 * `allowed`: erlaubte Anzahlen (Bauernskat zählt Spiele statt Runden).
 */
export function voteMoreIn<S extends MoreSession>(s: S, p: number, rounds: number, allowed: readonly number[] = MORE_ROUNDS): S {
  if (!s.finished || !s.players[p] || s.players[p]!.computer) return s;
  const { more } = s;
  if (rounds === 0) {
    const yes = (more?.yes ?? []).filter((x) => x !== p);
    return { ...s, more: more && yes.length ? { ...more, yes } : undefined };
  }
  if (!allowed.includes(rounds)) return s;
  return { ...s, more: { rounds, yes: more?.rounds === rounds ? [...new Set([...more.yes, p])] : [p] } };
}

/** Sind alle verbundenen Menschen fürs Weiterspielen? */
export function moreAgreedIn(s: MoreSession, humans: readonly number[]): boolean {
  const more = s.finished ? s.more : undefined;
  return !!more && humans.length > 0 && humans.every((h) => more.yes.includes(h));
}
