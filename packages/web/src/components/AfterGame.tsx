/** Knöpfe nach einem Spiel, für alle Spiele außer Doppelkopf: Blatt speichern, Spiel ansehen und Revanche. */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { GameHand } from '../games/saved/types';
import { Loading, lazyNamed } from '../lazy';
import { type PlayedRound, keepRecent } from '../recent-games';
import { RematchButton, type RematchProps } from './Rematch';
import { SaveHandButton } from './SaveHand';
import { DoneButton } from './StartPage';

const GameReplay = lazyNamed(() => import('../games/saved/GameReplay'), 'GameReplay');

async function checked(hand: GameHand): Promise<GameHand> {
  const { checkHand } = await import('../games/saved/hand');
  return checkHand(hand).catch(() => {
    throw new Error('Dieses Spiel lässt sich nicht nachspielen und deshalb nicht speichern.');
  });
}

/** `hand`: das eben beendete Spiel; null, wenn es sich nicht speichern und ansehen lässt (nicht mitgespielt, eingepasst). `round`: welche Runde der Partie es war. `over`: Die Partie ist damit zu Ende, sie lässt sich nicht später weiterspielen. */
export function AfterGame({ hand, round, over, ...rematch }: { hand: GameHand | null; round: PlayedRound; over?: boolean } & RematchProps) {
  // Festgehalten beim Öffnen: Am Online-Tisch kann inzwischen schon das nächste Spiel laufen.
  const [shown, setShown] = useState<GameHand | null>(null);
  // Für „Letzte Spiele“ im Profil. Online kommt derselbe Stand öfter als neues Objekt an.
  const key = hand && JSON.stringify([hand.start, hand.actions.length]);
  useEffect(() => {
    if (hand) keepRecent(hand, round);
  }, [key]);
  return (
    <>
      {!over && <DoneButton later />}
      <RematchButton {...rematch} />
      {hand && <button onClick={() => setShown(hand)}>Spiel ansehen</button>}
      {hand && <SaveHandButton game={() => checked(hand)} />}
      {shown &&
        createPortal(
          <Loading>
            <GameReplay hand={shown} onClose={() => setShown(null)} />
          </Loading>,
          document.body,
        )}
    </>
  );
}
