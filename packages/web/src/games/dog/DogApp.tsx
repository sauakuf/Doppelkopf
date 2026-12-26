/** Dog gegen den Computer, mit eigener Kopfzeile; „Spiel wechseln“ führt zur Auswahl. */
import { type ReactNode, useContext, useEffect, useState } from 'react';
import { ErfolgeButton } from '../../components/ErfolgeButton';
import { GearMenu, MuteButton } from '../../components/HeaderTools';
import { usePause } from '../../components/Pause';
import { StammtischButton } from '../../components/StammtischButton';
import { PrefsCtx } from '../../prefs-context';
import { useSpeaking } from '../../speech';
import { seenBefore, writeFlag } from '../../storage';
import { GameSettingsDialog } from '../GameSettingsDialog';
import { SwitchGameButton } from '../skat/GamePicker';
import { TEMPO_FACTOR, useSkatPrefs } from '../skat/skat-prefs';
import { useBotLoop } from '../skat/useBotLoop';
import { DogBoard } from './DogBoard';
import { DogRules } from './DogRules';
import { DogSetup } from './DogSetup';
import { type DogState, applyAction } from './engine';
import { again, botDelay, botMove, loadGame, loadSetup, newGame, saveGame } from './table';
import './dog.css';

const RULES_SEEN = 'dog.rules.v1';

/** Kopfzeile und Rahmen, auch für den Online-Tisch. */
export function Frame({ notes, tools, menu, children }: { /** Links: Stand oder Hinweise. */ notes?: ReactNode; tools: ReactNode; menu: ReactNode; children: ReactNode }) {
  const [{ cardSize }] = useSkatPrefs();
  return (
    <div className="app skat-app" data-cards={cardSize}>
      <header className="bar">
        <h1>Dog</h1>
        <div className="info">{notes}</div>
        <div className="tools">
          {tools}
          <MuteButton />
          <GearMenu>{menu}</GearMenu>
        </div>
      </header>
      {children}
    </div>
  );
}

export function DogApp({ onSwitch, paused, onOnline }: { onSwitch: () => void; paused: boolean; onOnline: () => void }) {
  const [prefs] = useSkatPrefs();
  const appPrefs = useContext(PrefsCtx);
  const speaking = useSpeaking();
  const [s, setS] = useState<DogState | null>(loadGame);
  useEffect(() => saveGame(s), [s]);
  const [dialog, setDialog] = useState<null | 'setup' | 'settings' | 'rules'>(() => (seenBefore(RULES_SEEN) ? null : 'rules'));
  const setup = dialog === 'setup' || (!s && dialog === null);
  const { paused: onBreak, pauseButton } = usePause();
  const wait = paused || onBreak || dialog !== null;
  // Mit „Vorlesen“ und „Computer warten“: erst weiter, wenn fertig vorgelesen ist.
  useBotLoop(s, wait || (appPrefs.speech && appPrefs.speechWait && speaking), botMove, (a) => s && setS(applyAction(s, a)), (x) => botDelay(x) * TEMPO_FACTOR[prefs.tempo]);
  return (
    <Frame
      notes={s && s.phase !== 'finished' && <span>{s.round}. Geben</span>}
      tools={
        <>
          <SwitchGameButton to="doppelkopf" onClick={onSwitch} />
          {pauseButton}
        </>
      }
      menu={
        <>
          <button onClick={() => setDialog('settings')}>Einstellungen</button>
          <button onClick={() => setDialog('setup')}>Neue Partie</button>
          <button onClick={onOnline}>Online spielen</button>
          <StammtischButton />
          <ErfolgeButton />
          <button onClick={() => setDialog('rules')}>Regeln lernen</button>
        </>
      }
    >
      {s && (
        <DogBoard
          s={s}
          me={0}
          tips={prefs.tips}
          paused={wait || setup}
          act={(a) => setS(applyAction(s, a))}
          end={
            <>
              <button className="primary" autoFocus onClick={() => setS(again(s))}>
                Revanche
              </button>
              <button onClick={() => setDialog('setup')}>Neue Partie</button>
            </>
          }
        />
      )}
      {setup && (
        <DogSetup
          onCancel={() => (s ? setDialog(null) : onSwitch())}
          onStart={(o) => {
            setS(newGame('Du', o));
            setDialog(null);
          }}
        />
      )}
      {dialog === 'rules' && (
        <DogRules
          teams={s?.teams ?? loadSetup().teams}
          onClose={() => {
            writeFlag(RULES_SEEN, true);
            setDialog(null);
          }}
        />
      )}
      {dialog === 'settings' && <GameSettingsDialog game="dog" onClose={() => setDialog(null)} />}
    </Frame>
  );
}
