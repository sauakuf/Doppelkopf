/** Online: Welche Spiele einer Partie hat (auch) ein Computer für einen Teilnehmer gespielt? Diese zählen nicht für seine Erfolge. */
export interface Away {
  /** Teilnehmer und Nummer des Spiels in der Partie, ab 0. */
  away?: readonly (readonly [player: number, game: number])[];
}

export const awayGames = (t: Away, player: number): number[] => (t.away ?? []).flatMap(([p, g]) => (p === player ? [g] : []));

/** `t`, in dem die Teilnehmer `players` Spiel `game` nicht (ganz) selbst gespielt haben. */
export function markAway<T extends Away>(t: T, players: readonly number[], game: number): T {
  const fresh = players.filter((p) => !awayGames(t, p).includes(game));
  return fresh.length ? { ...t, away: [...(t.away ?? []), ...fresh.map((p) => [p, game] as const)] } : t;
}
