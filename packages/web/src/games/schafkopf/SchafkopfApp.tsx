import { useEffect, useState } from 'react';
import { DailyButton } from '../../components/DailyButton';
import { ErfolgeButton } from '../../components/ErfolgeButton';
import { StammtischButton } from '../../components/StammtischButton';
import { GearMenu, MuteButton } from '../../components/HeaderTools';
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
  // Ohne laufendes Spiel gleich die Einstellungen der Runde zeigen (nach den Regeln).
  const setup = open === 'setup' || (!table && !rules && !practice);
  const { deck, tempo, tips } = prefs;
  const { paused: onBreak, pauseButton } = usePause();
  if (inHands)
    return (
      <Loading>
        <SchafkopfHands onExit={() => setInHands(false)} />
      </Loading>
    );
  return (
    <div className="app skat-app" data-cards={prefs.cardSize}>
      <header className="bar">
        <h1>Schafkopf</h1>
        <div className="info" />
        <div className="tools">
          <SwitchGameButton to="doppelkopf" onClick={onSwitch} />
          {practice ? <button onClick={() => setPractice(false)}>Übungsspiel beenden</button> : table && <button onClick={() => setOpen('sheet')}>Spielliste</button>}
          {pauseButton}
          <MuteButton />
          <GearMenu>
            <button onClick={() => setOpen('settings')}>Einstellungen</button>
            <button
              onClick={() => {
                setPractice(false);
                setOpen('setup');
              }}
            >
              Neue Runde
            </button>
            <button onClick={onOnline}>Online spielen</button>
            <StammtischButton />
            <ErfolgeButton />
            <DailyButton game="schafkopf" />
            <button onClick={() => setOpen('stats')}>Statistik</button>
            <button onClick={() => setInHands(true)}>Gespeicherte Blätter</button>
            <button onClick={() => setRules(true)}>Regeln lernen</button>
            {!practice && <button onClick={() => setPractice(true)}>Übungsspiel</button>}
          </GearMenu>
        </div>
      </header>
      {practice && <SchafkopfPractice deck={deck} tempo={TEMPO_FACTOR[tempo]} paused={paused || onBreak || rules || open !== null} onExit={() => setPractice(false)} />}
      {table && !practice && <SchafkopfScreen table={table} setTable={setTable} deck={deck} tips={tips} tempo={TEMPO_FACTOR[tempo]} paused={paused || onBreak || rules || setup || open !== null} onSheet={() => setOpen('sheet')} onNew={() => setOpen('setup')} />}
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
          onCancel={() => (table ? close() : onSwitch())}
          onStart={(o) => {
            setTable(newTable(['Du'], o));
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
