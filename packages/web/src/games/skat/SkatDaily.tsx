import { useState } from 'react';
import { NORMAL_FORMAT } from '@doppelkopf/skat-engine';
import { dailyStore } from '../../daily-store';
import { DailyTable } from '../DailyTable';
import { ReizHilfe } from './ReizHilfe';
import { SkatScreen } from './SkatScreen';
import { SkatTutorial } from './SkatTutorial';
import type { SkatDeck } from './cards';
import { type DailySkatScore, dailySkatScore, dailySkatTable } from './daily-skat';
import { dailySkatMove } from './daily-skat-bot';
import { declarationLabel } from './labels';
import { useSkatPrefs } from './skat-prefs';
import type { SkatTable } from './skat-table';

export const skatDailyStore = dailyStore<SkatTable, SkatTable, DailySkatScore, 'skat'>({
  game: 'skat',
  save: (t) => t,
  restore: (t) => (t.session && t.game && t.next ? t : null),
  score: dailySkatScore,
});

/** Ein Ergebnis in Worten, z. B. „Grand Hand allein gewonnen, 74 Augen“. */
export function dailySkatText(s: DailySkatScore, deck: SkatDeck): string {
  if (s.role === 'ramsch') return `Ramsch ${s.won ? 'überstanden' : 'verloren'}, ${s.eyes} Augen`;
  const name = declarationLabel({ kind: s.kind as Exclude<DailySkatScore['kind'], 'ramsch'>, hand: s.hand, ouvert: s.ouvert, schneider: false, schwarz: false }, deck);
  return `${s.role === 'allein' ? `${name} allein` : `gegen ${name}`} ${s.won ? 'gewonnen' : 'verloren'}${s.kind === 'null' ? '' : `, ${s.eyes} Augen`}`;
}

/** Blatt des Tages für Skat. */
export function SkatDaily({ paused, onExit }: { paused: boolean; onExit: () => void }) {
  const [{ deck }] = useSkatPrefs();
  const [help, setHelp] = useState(false);
  const openHelp = () => setHelp(true);
  return (
    <>
      <DailyTable
        store={skatDailyStore}
        start={dailySkatTable}
        text={(s) => dailySkatText(s, deck)}
        computers="zwei Computer (Stärke „Könner“)"
        about="Es ist ein einzelnes Spiel nach Turnierregeln mit Seeger-Fabian-Wertung. Passen alle, wird Ramsch gespielt."
        rules={(onClose) => <SkatTutorial deck={deck} start={0} onClose={onClose} />}
        menu={<button onClick={openHelp}>Reizhilfe</button>}
        board={({ single, waiting: _, ...b }) => <SkatScreen {...b} deck={deck} onHelp={openHelp} daily={{ ...single, move: dailySkatMove }} />}
        paused={paused || help}
        onExit={onExit}
      />
      {help && <ReizHilfe format={NORMAL_FORMAT} deck={deck} onClose={() => setHelp(false)} />}
    </>
  );
}
