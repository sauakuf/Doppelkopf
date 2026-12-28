/** Wie die Computer in Bauernskat, Mau-Mau, Schwimmen und „Stiche ansagen“ ziehen. Jedes Spiel beschreibt sie bei seinem Tisch. */
export type ComputerGame = 'bauernskat' | 'maumau' | 'schwimmen' | 'stiche';

export interface Computer<T, A> {
  game: ComputerGame;
  /** Zug des Computers, der dran ist; null, wenn keiner dran ist. */
  move: (table: T) => A | null;
  /** Rechnet hier die stärkste Stufe? Dann gehört der Zug in den Hintergrund. */
  slow: (table: T) => boolean;
}
