/// <reference lib="webworker" />
import { type BotLevel, type GameState, type Seat, botAction, reviewPlays } from '@doppelkopf/engine';
import { soloChances, type ChoiceKind } from './win-chance';

type Msg =
  | { id: number; state: GameState; seat: Seat; level: BotLevel; kinds?: undefined }
  | { id: number; state: GameState; seat: Seat; kinds: ChoiceKind[] }
  | { id: number; state: GameState; seat: Seat; review: true; kinds?: undefined };

/** Rechnet Computerzüge (und Gewinnchancen) abseits der Oberfläche, damit sie auch auf langsamen Handys flüssig bleibt. */
self.onmessage = (e: MessageEvent<Msg>) => {
  const d = e.data;
  if ('review' in d && d.review) {
    let review = null;
    try {
      review = reviewPlays(d.state, d.seat, 150);
    } catch {
      review = null;
    }
    (self as unknown as Worker).postMessage({ id: d.id, review });
    return;
  }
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
    action = botAction(d.state, d.seat, (d as { level: BotLevel }).level);
  } catch {
    action = null;
  }
  (self as unknown as Worker).postMessage({ id: d.id, action });
};
