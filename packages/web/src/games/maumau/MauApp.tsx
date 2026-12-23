/** Mau-Mau gegen Computer an diesem Gerät, mit eigener Kopfzeile und eigenem Spielstand. */
import { useContext, useEffect, useState } from 'react';
import { ErfolgeButton } from '../../components/ErfolgeButton';
import { StammtischButton } from '../../components/StammtischButton';
import { Select } from '../../components/Field';
import { GearMenu } from '../../components/HeaderTools';
import { Settings } from '../../components/Settings';
import { PrefsCtx, usePrefsUpdate } from '../../prefs-context';
import { usePartyStats } from '../PartyStats';
import { seenBefore, writeFlag } from '../../storage';
import { SKAT_DECKS } from '../skat/cards';
import { SwitchGameButton } from '../skat/GamePicker';
import { TEMPO_FACTOR, useSkatPrefs } from '../skat/skat-prefs';
import { useBotLoop } from '../skat/useBotLoop';
import { MauBoard } from './MauBoard';
import { MauRulesHelp } from './MauRulesHelp';
import { MauStats, mauParty } from './MauStats';
import { MauSetup, loadMauSetup } from './MauSetup';
import { type MauTable, MAU_MORE_GAMES, loadMauTable, mauAct, mauComputerMove, mauDelay, mauNextGame, mauPlayOn, newMauTable, queueMauLevel, saveMauTable } from './mau-table';

const RULES_SEEN = 'maumau.rules.v1';

/** Einstellungen der App, die bei Mau-Mau wirken. */
const MAU_SETTINGS = ['theme', 'fourColor', 'animate', 'confirmPlay', 'colorProfile', 'textScale', 'stats', 'errors'] as const;

export function MauApp({ onSwitch, paused, onOnline }: { onSwitch: () => void; paused: boolean; onOnline: () => void }) {
  // Blatt und Tempo gelten für alle Kartenspiele neben Doppelkopf gemeinsam.
  const [prefs, updatePrefs] = useSkatPrefs();
  const appPrefs = useContext(PrefsCtx);
  const updateApp = usePrefsUpdate();
  const [table, setTable] = useState<MauTable | null>(loadMauTable);
  const [open, setOpen] = useState<null | 'setup' | 'rules' | 'settings' | 'stats'>(() => (table || seenBefore(RULES_SEEN) ? null : 'rules'));
  useEffect(() => saveMauTable(table), [table]);
  usePartyStats('maumau', table && mauParty(table), false);
  const waiting = paused || open !== null;
  // Schon beim Ziehen neu lesen: Der Zug gilt immer für den Stand, für den er gerechnet wurde.
  useBotLoop(table, waiting, mauComputerMove, (a) => setTable((t) => t && mauAct(t, a)), (t) => mauDelay(t) * (mauDelay(t) === 3000 ? 1 : TEMPO_FACTOR[prefs.tempo]));

  return (
    <div className="app skat-app">
      <header className="bar">
        <h1>Mau-Mau</h1>
        <div className="info" />
        <div className="tools">
          <SwitchGameButton to="doppelkopf" onClick={onSwitch} />
          <GearMenu>
            <button onClick={() => setOpen('settings')}>Einstellungen</button>
            <button onClick={() => setOpen('setup')}>Neue Partie</button>
            <button onClick={onOnline}>Online spielen</button>
            <StammtischButton />
            <ErfolgeButton />
            <button onClick={() => setOpen('stats')}>Statistik</button>
            <button onClick={() => setOpen('rules')}>Regeln lernen</button>
          </GearMenu>
        </div>
      </header>
      {table && (
        <MauBoard
          table={table}
          act={(a) => setTable(mauAct(table, a))}
          onNext={() => setTable(mauNextGame(table))}
          deck={prefs.deck}
          onLevel={(p, l) => setTable(queueMauLevel(table, p, l))}
          end={<PlayOnAlone onNew={() => setOpen('setup')} onMore={(n) => setTable(mauPlayOn(table, n))} />}
        />
      )}
      {(open === 'setup' || (!table && open === null)) && (
        <MauSetup
          onCancel={() => (table ? setOpen(null) : onSwitch())}
          onStart={(o) => {
            setTable(newMauTable(['Du'], o));
            setOpen(null);
          }}
        />
      )}
      {open === 'rules' && (
        <MauRulesHelp
          rules={table?.rules ?? loadMauSetup().rules}
          deck={prefs.deck}
          onClose={() => {
            writeFlag(RULES_SEEN, true);
            setOpen(null);
          }}
        />
      )}
      {open === 'stats' && <MauStats onClose={() => setOpen(null)} />}
      {open === 'settings' && (
        <Settings
          prefs={appPrefs}
          update={updateApp}
          only={MAU_SETTINGS}
          onClose={() => setOpen(null)}
          game={
            <>
              <div className="gear-row" role="group" aria-label="Blatt">
                <span className="small">Blatt:</span>
                {SKAT_DECKS.map((d) => (
                  <button key={d.id} aria-pressed={prefs.deck === d.id} onClick={() => updatePrefs({ deck: d.id })}>
                    {d.name}
                  </button>
                ))}
              </div>
              <div className="gear-row" role="group" aria-label="Tempo der Computer">
                <span className="small">Tempo:</span>
                {(['ruhig', 'normal', 'schnell'] as const).map((x) => (
                  <button key={x} aria-pressed={prefs.tempo === x} onClick={() => updatePrefs({ tempo: x })}>
                    {x[0]!.toUpperCase() + x.slice(1)}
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

/** Nach dem Ende der Partie: neue Partie oder gleich weiterspielen. */
function PlayOnAlone({ onNew, onMore }: { onNew: () => void; onMore: (games: number) => void }) {
  const [more, setMore] = useState<number>(5);
  return (
    <div className="row">
      <button className="primary" autoFocus onClick={onNew}>
        Neue Partie
      </button>
      <label>
        Noch <Select aria-label="Weitere Spiele" value={more} options={MAU_MORE_GAMES.map((n) => [n, `${n} Spiele`])} onChange={setMore} />
      </label>
      <button onClick={() => onMore(more)}>Doch weiterspielen</button>
    </div>
  );
}
