/** Schafkopf gegen Computer an diesem Gerät. */
import { useEffect, useState } from 'react';
import { lazyNamed } from '../../lazy';
import { LocalFrame, type LocalProps, useLocalGame } from '../LocalGame';
import { usePartyStats } from '../PartyStats';
import { RulesDialog, SchafkopfSetup, SheetDialog } from './SchafkopfDialogs';
import { SchafkopfPractice } from './SchafkopfPractice';
import { SchafkopfScreen } from './SchafkopfScreen';
import { SchafkopfStats, schafkopfParty } from './SchafkopfStats';
import { type SchafkopfTable, loadTable, newTable, saveTable } from './table';

const SchafkopfHands = lazyNamed(() => import('./SchafkopfHands'), 'SchafkopfHands');

export function SchafkopfApp(props: LocalProps) {
  const [table, setTable] = useState<SchafkopfTable | null>(loadTable);
  useEffect(() => saveTable(table), [table]);
  usePartyStats('schafkopf', table && schafkopfParty(table), false);
  const l = useLocalGame('schafkopf', props);
  const { deck, tips } = l.prefs;
  return (
    <LocalFrame
      l={l}
      props={props}
      table={table && (table.session.finished ? 'beendet' : 'offen')}
      sheet={{ label: 'Spielliste', page: table && <SheetDialog session={table.session} deck={deck} onClose={l.close} /> }}
      newLabel="Neue Runde"
      Hands={SchafkopfHands}
      Practice={SchafkopfPractice}
      Setup={SchafkopfSetup}
      onStart={(o) => setTable(newTable(['Du'], o))}
      rules={(p) => <RulesDialog {...p} deck={deck} />}
      Stats={SchafkopfStats}
    >
      {table && <SchafkopfScreen table={table} setTable={setTable} deck={deck} tips={tips} tempo={l.tempo} paused={l.waiting} onSheet={() => l.show('sheet')} onNew={() => l.show('setup')} />}
    </LocalFrame>
  );
}
