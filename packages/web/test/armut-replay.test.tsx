import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { type GameState, type Seat, applyAction, armutCardCount, cardId, createGame, dealHands, defaultConfig, isTrump, simpleBotAction } from '@doppelkopf/engine';
import { Replay, armutSwap } from '../src/components/Replay';

/** Zu Ende gespieltes Spiel, in dem Platz 0 die Armut von Platz 1 nimmt (oder alle ablehnen) und einen der Trümpfe zurückgibt. */
function armutGame(accept = true): GameState {
  const config = defaultConfig();
  let seed = 1;
  while (armutCardCount(dealHands(seed, config.rules)[1]!, config.rules) !== 3) seed++;
  let g = createGame(config, dealHands(seed, config.rules));
  while (g.phase === 'reservations') g = applyAction(g, { type: 'declare', seat: g.turn!, reservation: { type: g.turn === 1 ? 'armut' : 'gesund' } });
  const given = g.hands[1]!.filter((c) => isTrump(c, 'karo')).map(cardId);
  g = applyAction(g, { type: 'armut-give', seat: 1, cards: given });
  while (g.phase === 'armut-angebot') g = applyAction(g, { type: 'armut-answer', seat: g.turn!, accept: accept && g.turn === 0 });
  if (!accept) return g;
  const own = g.hands[0]!.map(cardId).filter((id) => !given.includes(id));
  g = applyAction(g, { type: 'armut-return', seat: 0, cards: [given[0]!, own[0]!, own[1]!] });
  while (g.phase !== 'finished') g = applyAction(g, simpleBotAction(g, g.turn as Seat)!);
  return g;
}
const view = (game: GameState) => renderToStaticMarkup(<Replay game={game} name={(s) => `P${s}`} human={0} onClose={() => {}} />);
const count = (html: string, s: string) => html.split(s).length - 1;

describe('Replay einer Armut', () => {
  it('umrandet vor dem ersten Stich die abgegebenen und die zurückgegebenen Karten', () => {
    const g = armutGame();
    const swap = armutSwap(g)!;
    // Ein Trumpf kam gleich wieder zurück: Er liegt beim Armen und zählt nur dort.
    expect(swap.given).toHaveLength(2);
    expect(swap.returned).toHaveLength(3);
    const html = view(g);
    expect(count(html, 'class="swap"')).toBe(5);
    const hand = (seat: number) => html.split(`Karten von P${seat}"`)[1]!.split('</div>')[0]!;
    expect(count(hand(0), 'abgegeben)" title')).toBe(2);
    expect(count(hand(1), 'zurückgegeben)" title')).toBe(3);
    expect(html).toContain('bei der Armut getauscht');
  });

  it('ohne mitgenommene Armut keine Rahmen', () => {
    const g = armutGame(false);
    expect(armutSwap(g)).toBeNull();
    expect(view(g)).not.toContain('swap');
  });
});
