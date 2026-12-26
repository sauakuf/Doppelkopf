/** Dog gegen den Computer, mit eigener Kopfzeile; „Spiel wechseln“ führt zur Auswahl. */
import { useContext, useEffect, useState } from 'react';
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

export function DogApp({ onSwitch, paused }: { onSwitch: () => void; paused: boolean }) {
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
    <div className="app skat-app" data-cards={prefs.cardSize}>
      <header className="bar">
        <h1>Dog</h1>
        <div className="info">{s && s.phase !== 'finished' && <span>{s.round}. Geben</span>}</div>
        <div className="tools">
          <SwitchGameButton to="doppelkopf" onClick={onSwitch} />
          {pauseButton}
          <MuteButton />
          <GearMenu>
            <button onClick={() => setDialog('settings')}>Einstellungen</button>
            <button onClick={() => setDialog('setup')}>Neue Partie</button>
            <StammtischButton />
            <ErfolgeButton />
            <button onClick={() => setDialog('rules')}>Regeln lernen</button>
          </GearMenu>
        </div>
      </header>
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
    </div>
  );
}
