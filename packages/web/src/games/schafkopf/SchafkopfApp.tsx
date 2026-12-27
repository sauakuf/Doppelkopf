import { StartPage, useStart } from '../../components/StartPage';
import { useEffect, useState } from 'react';
import { DailyButton } from '../../components/DailyButton';
import { GearMenu, type MenuParts, MuteButton } from '../../components/HeaderTools';
import { usePause } from '../../components/Pause';
import { GameSettingsDialog } from '../GameSettingsDialog';
import { seenBefore, writeFlag } from '../../storage';
import { usePartyStats } from '../PartyStats';
import { SwitchGameButton } from '../skat/GamePicker';
import { TEMPO_FACTOR, useSkatPrefs } from '../skat/skat-prefs';
import { RulesDialog, SchafkopfSetup, SheetDialog } from './SchafkopfDialogs';
import { SchafkopfPractice } from './SchafkopfPractice';
import { SchafkopfScreen } from './SchafkopfScreen';
import { Loading, lazyNamed } from '../../lazy';
import { SchafkopfStats, schafkopfParty } from './SchafkopfStats';
import { type SchafkopfTable, loadTable, newTable, saveTable } from './table';

const SchafkopfHands = lazyNamed(() => import('./SchafkopfHands'), 'SchafkopfHands');

const RULES_SEEN = 'schafkopf.rules.v1';

/** Schafkopf gegen Computer mit eigener Kopfzeile. */
export function SchafkopfApp({ onSwitch, onOnline, paused }: { onSwitch: () => void; onOnline: () => void; paused: boolean }) {
  const [prefs] = useSkatPrefs();
  const [table, setTable] = useState<SchafkopfTable | null>(loadTable);
  useEffect(() => saveTable(table), [table]);
  usePartyStats('schafkopf', table && schafkopfParty(table), false);
  const [rules, setRules] = useState(() => !seenBefore(RULES_SEEN));
  const [open, setOpen] = useState<'setup' | 'sheet' | 'settings' | 'stats' | null>(null);
  const close = () => setOpen(null);
  const [inHands, setInHands] = useState(false);
  const [practice, setPractice] = useState(false);
  const closeRules = () => {
    setRules(false);
    writeFlag(RULES_SEEN, true);
  };
  const start = useStart();
  // Ohne laufendes Spiel gleich die Einstellungen der Runde zeigen (nach den Regeln).
  const setup = open === 'setup' || (!table && !rules && !practice && !start.open);
  const { deck, tempo, tips } = prefs;
  const { paused: onBreak, pauseButton } = usePause({ open: open === 'settings', show: () => setOpen('settings') });
  if (inHands)
    return (
      <Loading>
        <SchafkopfHands onExit={() => setInHands(false)} />
      </Loading>
    );
  const menu: MenuParts = {
    top: (
      <button
        onClick={() => {
          setPractice(false);
          setOpen('setup');
        }}
      >
        Neue Runde
      </button>
    ),
    onOnline,
    practice: (
      <>
        <button onClick={() => setRules(true)}>Regeln lernen</button>
        {!practice && <button onClick={() => setPractice(true)}>Übungsspiel</button>}
        <DailyButton game="schafkopf" />
        <button onClick={() => setInHands(true)}>Gespeicherte Blätter</button>
      </>
    ),
    onStats: () => setOpen('stats'),
    onSettings: () => setOpen('settings'),
  };
  return (
    <div className="app skat-app" data-cards={prefs.cardSize}>
      <header className="bar">
        <h1>Schafkopf</h1>
        <div className="info" />
        <div className="tools">
          <SwitchGameButton to="doppelkopf" onClick={onSwitch} />
          {practice ? <button onClick={() => setPractice(false)}>Übungsspiel beenden</button> : table && <button onClick={() => setOpen('sheet')}>Spielliste</button>}
          {!start.open && pauseButton}
          <MuteButton />
          <GearMenu {...menu} />
        </div>
      </header>
      {practice && <SchafkopfPractice deck={deck} tempo={TEMPO_FACTOR[tempo]} paused={paused || onBreak || rules || open !== null} onExit={() => setPractice(false)} />}
      {start.open && !practice && <StartPage table={table && (table.session.finished ? 'beendet' : 'offen')} menu={menu} />}
      {table && !practice && !start.open && <SchafkopfScreen table={table} setTable={setTable} deck={deck} tips={tips} tempo={TEMPO_FACTOR[tempo]} paused={paused || onBreak || rules || setup || open !== null} onSheet={() => setOpen('sheet')} onNew={() => setOpen('setup')} />}
      {rules && (
        <RulesDialog
          deck={deck}
          onClose={closeRules}
          onPractice={
            practice
              ? undefined
              : () => {
                  closeRules();
                  setPractice(true);
                }
          }
        />
      )}
      {setup && (
        <SchafkopfSetup
          onCancel={() => {
            close();
            if (!table) start.show();
          }}
          onStart={(o) => {
            setTable(newTable(['Du'], o));
            start.hide();
            close();
          }}
        />
      )}
      {open === 'sheet' && table && <SheetDialog session={table.session} deck={deck} onClose={close} />}
      {open === 'stats' && <SchafkopfStats onClose={close} />}
      {open === 'settings' && <GameSettingsDialog game="schafkopf" onClose={close} />}
    </div>
  );
}
