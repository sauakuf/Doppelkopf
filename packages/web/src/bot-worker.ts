/// <reference lib="webworker" />
import { type BotLevel, type GameState, type Seat, botAction } from '@doppelkopf/engine';
import { soloChances, type ChoiceKind } from './win-chance';

type Msg =
  | { id: number; state: GameState; seat: Seat; level: BotLevel; kinds?: undefined }
  | { id: number; state: GameState; seat: Seat; kinds: ChoiceKind[] };

/** Rechnet Computerzüge (und Gewinnchancen) abseits der Oberfläche, damit sie auch auf langsamen Handys flüssig bleibt. */
self.onmessage = (e: MessageEvent<Msg>) => {
  const d = e.data;
  if (d.kinds) {
    let chances = null;
    try {
      chances = soloChances(d.state, d.seat, d.kinds);
    } catch {
      chances = null;
    }
    (self as unknown as Worker).postMessage({ id: d.id, chances });
    return;
  }
  let action = null;
  try {
    action = botAction(d.state, d.seat, d.level);
  } catch {
    action = null;
  }
  (self as unknown as Worker).postMessage({ id: d.id, action });
};
