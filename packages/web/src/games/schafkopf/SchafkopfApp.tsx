import { useContext, useEffect, useState } from 'react';
import { ErfolgeButton } from '../../components/ErfolgeButton';
import { StammtischButton } from '../../components/StammtischButton';
import { Check } from '../../components/Field';
import { GearMenu } from '../../components/HeaderTools';
import { Settings } from '../../components/Settings';
import { PrefsCtx, usePrefsUpdate } from '../../prefs-context';
import { seenBefore, writeFlag } from '../../storage';
import { usePartyStats } from '../PartyStats';
import { SwitchGameButton } from '../skat/GamePicker';
import { SKAT_DECKS } from '../skat/cards';
import { TEMPO_FACTOR, useSkatPrefs } from '../skat/skat-prefs';
import { RulesDialog, SchafkopfSetup, SheetDialog } from './SchafkopfDialogs';
import { SchafkopfPractice } from './SchafkopfPractice';
import { SchafkopfScreen } from './SchafkopfScreen';
import { SchafkopfStats, schafkopfParty } from './SchafkopfStats';
import { type SchafkopfTable, loadTable, newTable, saveTable } from './table';

const RULES_SEEN = 'schafkopf.rules.v1';

/** Einstellungen aus Doppelkopf, die auch hier wirken. Blatt, Tempo und Tipp-Knopf teilt sich Schafkopf mit Skat. */
const SETTINGS = ['theme', 'fourColor', 'animate', 'confirmPlay', 'colorProfile', 'textScale', 'speech', 'stats', 'errors'] as const;

/** Schafkopf gegen Computer mit eigener Kopfzeile. */
export function SchafkopfApp({ onSwitch, onOnline, paused }: { onSwitch: () => void; onOnline: () => void; paused: boolean }) {
  const [prefs, updatePrefs] = useSkatPrefs();
  const appPrefs = useContext(PrefsCtx);
  const updateApp = usePrefsUpdate();
  const [table, setTable] = useState<SchafkopfTable | null>(loadTable);
  useEffect(() => saveTable(table), [table]);
  usePartyStats('schafkopf', table && schafkopfParty(table), false);
  const [rules, setRules] = useState(() => !seenBefore(RULES_SEEN));
  const [open, setOpen] = useState<'setup' | 'sheet' | 'settings' | 'stats' | null>(null);
  const close = () => setOpen(null);
  const [practice, setPractice] = useState(false);
  const closeRules = () => {
    setRules(false);
    writeFlag(RULES_SEEN, true);
  };
  // Ohne laufendes Spiel gleich die Einstellungen der Runde zeigen (nach den Regeln).
  const setup = open === 'setup' || (!table && !rules && !practice);
  const { deck, tempo, tips } = prefs;
  return (
    <div className="app skat-app">
      <header className="bar">
        <h1>Schafkopf</h1>
        <div className="info" />
        <div className="tools">
          <SwitchGameButton to="doppelkopf" onClick={onSwitch} />
          {practice ? <button onClick={() => setPractice(false)}>Übungsspiel beenden</button> : table && <button onClick={() => setOpen('sheet')}>Spielliste</button>}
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
            <button onClick={() => setOpen('stats')}>Statistik</button>
            <button onClick={() => setRules(true)}>Regeln lernen</button>
            {!practice && <button onClick={() => setPractice(true)}>Übungsspiel</button>}
          </GearMenu>
        </div>
      </header>
      {practice && <SchafkopfPractice deck={deck} tempo={TEMPO_FACTOR[tempo]} paused={paused || rules || open !== null} onExit={() => setPractice(false)} />}
      {table && !practice && <SchafkopfScreen table={table} setTable={setTable} deck={deck} tips={tips} tempo={TEMPO_FACTOR[tempo]} paused={paused || rules || setup || open !== null} onSheet={() => setOpen('sheet')} onNew={() => setOpen('setup')} />}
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
      {open === 'settings' && (
        <Settings
          prefs={appPrefs}
          update={updateApp}
          only={SETTINGS}
          onClose={close}
          game={
            <>
              <div className="gear-row" role="group" aria-label="Blatt">
                <span className="small">Blatt:</span>
                {SKAT_DECKS.map((d) => (
                  <button key={d.id} aria-pressed={deck === d.id} onClick={() => updatePrefs({ deck: d.id })}>
                    {d.name}
                  </button>
                ))}
              </div>
              <Check checked={tips} onChange={(on) => updatePrefs({ tips: on })}>Knopf „💡 Tipp“ zeigen</Check>
              <div className="gear-row" role="group" aria-label="Tempo der Computer">
                <span className="small">Tempo:</span>
                {(['ruhig', 'normal', 'schnell'] as const).map((t) => (
                  <button key={t} aria-pressed={tempo === t} onClick={() => updatePrefs({ tempo: t })}>
                    {t[0]!.toUpperCase() + t.slice(1)}
                  </button>
                ))}
              </div>
            </>
          }
        />
      )}
    </div>
  );
}
