/** Dog gegen den Computer, mit eigener Kopfzeile; „Spiel wechseln“ führt zur Auswahl. */
import { DoneButton, StartPage, useStart } from '../../components/StartPage';
import { type ReactNode, useContext, useEffect, useState } from 'react';
import { NeueErfolgeButton } from '../../components/ErfolgeButton';
import { GearMenu, type MenuParts, MuteButton } from '../../components/HeaderTools';
import { usePause } from '../../components/Pause';
import { PrefsCtx } from '../../prefs-context';
import { useSpeaking } from '../../speech';
import { seenBefore, writeFlag } from '../../storage';
import { GameSettingsDialog } from '../GameSettingsDialog';
import { usePartyStats } from '../PartyStats';
import { SwitchGameButton } from '../skat/GamePicker';
import { TEMPO_FACTOR, useSkatPrefs } from '../skat/skat-prefs';
import { useBotLoop } from '../skat/useBotLoop';
import { DogBoard } from './DogBoard';
import { DogPractice } from './DogPractice';
import { DogRules } from './DogRules';
import { DogSetup } from './DogSetup';
import { DogStats, dogParty } from './DogStats';
import { type DogState, applyAction } from './engine';
import { again, botDelay, botMove, loadGame, loadSetup, newGame, saveGame } from './table';
import './dog.css';

const RULES_SEEN = 'dog.rules.v1';

/** Kopfzeile und Rahmen, auch für den Online-Tisch. */
export function Frame({ notes, tools, menu, children }: { /** Links: Stand oder Hinweise. */ notes?: ReactNode; tools: ReactNode; menu: MenuParts; children: ReactNode }) {
  const [{ cardSize }] = useSkatPrefs();
  return (
    <div className="app skat-app" data-cards={cardSize}>
      <header className="bar">
        <h1>Dog</h1>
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

export function DogApp({ onSwitch, paused, onOnline }: { onSwitch: () => void; paused: boolean; onOnline: () => void }) {
  const [prefs] = useSkatPrefs();
  const appPrefs = useContext(PrefsCtx);
  const speaking = useSpeaking();
  const [s, setS] = useState<DogState | null>(loadGame);
  useEffect(() => saveGame(s), [s]);
  usePartyStats('dog', s && dogParty(s), false);
  const [dialog, setDialog] = useState<null | 'setup' | 'settings' | 'rules' | 'stats'>(() => (seenBefore(RULES_SEEN) ? null : 'rules'));
  const [practice, setPractice] = useState(false);
  const closeRules = () => {
    writeFlag(RULES_SEEN, true);
    setDialog(null);
  };
  const start = useStart();
  const setup = dialog === 'setup' || (!s && dialog === null && !practice && !start.open);
  const { paused: onBreak, pauseButton } = usePause({ open: dialog === 'settings', show: () => setDialog('settings') });
  const wait = paused || onBreak || dialog !== null || practice || start.open;
  // Mit „Vorlesen“ und „Computer warten“: erst weiter, wenn fertig vorgelesen ist.
  useBotLoop(s, wait || (appPrefs.speech && appPrefs.speechWait && speaking), botMove, (a) => s && setS(applyAction(s, a)), (x) => botDelay(x) * TEMPO_FACTOR[prefs.tempo]);
  const menu: MenuParts = {
    top: (
      <button
        onClick={() => {
          setPractice(false);
          setDialog('setup');
        }}
      >
        Neue Partie
      </button>
    ),
    onOnline,
    practice: (
      <>
        <button onClick={() => setDialog('rules')}>Regeln lernen</button>
        {!practice && <button onClick={() => setPractice(true)}>Tutorial</button>}
      </>
    ),
    onStats: () => setDialog('stats'),
    onSettings: () => setDialog('settings'),
  };
  return (
    <Frame
      notes={s && !practice && !start.open && s.phase !== 'finished' && <span>{s.round}. Geben</span>}
      tools={
        <>
          <SwitchGameButton to="doppelkopf" onClick={onSwitch} />
          {practice ? <button onClick={() => setPractice(false)}>Tutorial beenden</button> : !start.open && pauseButton}
        </>
      }
      menu={menu}
    >
      {practice && <DogPractice onExit={() => setPractice(false)} />}
      {start.open && !practice && <StartPage table={s && (s.phase === 'finished' ? 'beendet' : 'offen')} menu={menu} />}
      {s && !practice && !start.open && (
        <DogBoard
          s={s}
          me={0}
          tips={prefs.tips}
          paused={wait || setup}
          act={(a) => setS(applyAction(s, a))}
          end={
            <>
              <NeueErfolgeButton />
              <button className="primary" autoFocus onClick={() => setS(again(s))}>
                Revanche
              </button>
              <button onClick={() => setDialog('setup')}>Neue Partie</button>
              <DoneButton />
            </>
          }
        />
      )}
      {setup && (
        <DogSetup
          onCancel={() => {
            setDialog(null);
            if (!s) start.show();
          }}
          onStart={(o) => {
            setS(newGame('Du', o));
            start.hide();
            setDialog(null);
          }}
        />
      )}
      {dialog === 'rules' && (
        <DogRules
          teams={s?.teams ?? loadSetup().teams}
          rules={s ? s.rules : loadSetup()}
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
      {dialog === 'stats' && <DogStats onClose={() => setDialog(null)} />}
      {dialog === 'settings' && <GameSettingsDialog game="dog" onClose={() => setDialog(null)} />}
    </Frame>
  );
}
