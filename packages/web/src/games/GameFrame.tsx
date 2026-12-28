/** Kopfzeile und Rahmen der Spiele neben Doppelkopf, gleich am eigenen Tisch und online. */
import type { ReactNode } from 'react';
import { GearMenu, type MenuParts, MuteButton } from '../components/HeaderTools';
import { CARD_GAMES, type CardGame } from '../net/protocol';
import { useSkatPrefs } from './skat/skat-prefs';

export function GameFrame({ game, notes, tools, menu, children }: { game: CardGame; /** Links: Stand oder Hinweise, z. B. wer zuschaut. */ notes?: ReactNode; tools: ReactNode; menu: MenuParts; children: ReactNode }) {
  const [{ cardSize }] = useSkatPrefs();
  return (
    <div className="app skat-app" data-cards={cardSize}>
      <header className="bar">
        <h1>{CARD_GAMES[game].name}</h1>
        <div className="info">{notes}</div>
        <div className="tools">
          {tools}
          <MuteButton />
          <GearMenu {...menu} />
        </div>
      </header>
      {children}
    </div>
  );
}
