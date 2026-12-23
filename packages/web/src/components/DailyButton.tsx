import { createContext, useContext } from 'react';
import type { DailyGameId } from '../daily-store';

/** Öffnet das Blatt des Tages eines Spiels, auch aus einem anderen Spiel heraus (setzt App.tsx). */
export const OpenDaily = createContext<((game: DailyGameId) => void) | null>(null);

/** Menüpunkt „Blatt des Tages“. */
export function DailyButton({ game }: { game: DailyGameId }) {
  const open = useContext(OpenDaily);
  return open && <button onClick={() => open(game)}>Blatt des Tages</button>;
}
