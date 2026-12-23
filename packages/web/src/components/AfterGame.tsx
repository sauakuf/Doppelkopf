/** Knöpfe nach einem Spiel, für alle Spiele außer Doppelkopf: Blatt speichern und Revanche. */
import type { GameHand } from '../games/saved/types';
import { RematchButton, type RematchProps } from './Rematch';
import { SaveHandButton } from './SaveHand';

async function checked(hand: GameHand): Promise<GameHand> {
  const { checkHand } = await import('../games/saved/hand');
  return checkHand(hand).catch(() => {
    throw new Error('Dieses Spiel lässt sich nicht nachspielen und deshalb nicht speichern.');
  });
}

/** `hand`: das eben beendete Spiel; null, wenn es sich nicht speichern lässt (nicht mitgespielt, eingepasst). */
export function AfterGame({ hand, ...rematch }: { hand: GameHand | null } & RematchProps) {
  return (
    <>
      <RematchButton {...rematch} />
      {hand && <SaveHandButton game={() => checked(hand)} />}
    </>
  );
}
