/// <reference lib="webworker" />
import { type BotLevel, type GameState, type Seat, botAction } from '@doppelkopf/engine';

/** Rechnet Computerzüge abseits der Oberfläche, damit sie auch auf langsamen Handys flüssig bleibt. */
self.onmessage = (e: MessageEvent<{ id: number; state: GameState; seat: Seat; level: BotLevel }>) => {
  const { id, state, seat, level } = e.data;
  let action = null;
  try {
    action = botAction(state, seat, level);
  } catch {
    action = null;
  }
  (self as unknown as Worker).postMessage({ id, action });
};
