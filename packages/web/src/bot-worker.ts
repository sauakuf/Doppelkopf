/// <reference lib="webworker" />
import { type BotLevel, type GameState, type Seat, botAction, createRng } from '@doppelkopf/engine';
import { type GameState as SkatState, bidAdvice } from '@doppelkopf/skat-engine';
import { type SkatBotJob, runSkatBotJob } from './games/skat/skat-table';
import { gameReview } from './review';
import { soloChances, type ChoiceKind } from './win-chance';

type Msg =
  | { id: number; skat: SkatBotJob }
  | { id: number; bidding: SkatState; seat: number }
  | { id: number; state: GameState; seat: Seat; level: BotLevel; seed?: number; kinds?: undefined }
  | { id: number; state: GameState; seat: Seat; kinds: ChoiceKind[] }
  | { id: number; state: GameState; seat: Seat; review: true; kinds?: undefined };

/** Rechnet Computerzüge (und Gewinnchancen) abseits der Oberfläche, damit sie auch auf langsamen Handys flüssig bleibt. */
self.onmessage = (e: MessageEvent<Msg>) => {
  const d = e.data;
  if ('skat' in d) {
    let action = null;
    try {
      action = runSkatBotJob(d.skat);
    } catch {
      action = null;
    }
    (self as unknown as Worker).postMessage({ id: d.id, action });
    return;
  }
  if ('bidding' in d) {
    let advice = null;
    try {
      advice = bidAdvice(d.bidding, d.seat);
    } catch {
      advice = null;
    }
    (self as unknown as Worker).postMessage({ id: d.id, action: advice });
    return;
  }
  if ('review' in d && d.review) {
    let review = null;
    try {
      review = gameReview(d.state, d.seat);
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
    const { level, seed } = d as { level: BotLevel; seed?: number };
    action = botAction(d.state, d.seat, level, seed === undefined ? undefined : createRng(seed));
  } catch {
    action = null;
  }
  (self as unknown as Worker).postMessage({ id: d.id, action });
};
