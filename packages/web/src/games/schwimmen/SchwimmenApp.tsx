/** Schwimmen gegen den Computer, mit eigener Kopfzeile; „Spiel wechseln“ führt zur Auswahl. */
import { StartPage, useStart } from '../../components/StartPage';
import { AfterGame } from '../../components/AfterGame';
import { schwimmenHand } from '../saved/from-table';
import { type ReactNode, useContext, useEffect, useState } from 'react';
import { GearMenu, type MenuParts, MuteButton } from '../../components/HeaderTools';
import { usePause } from '../../components/Pause';
import { GameSettingsDialog } from '../GameSettingsDialog';
import { PrefsCtx } from '../../prefs-context';
import { useSpeaking } from '../../speech';
import { seenBefore, writeFlag } from '../../storage';
import { randomSeed } from '../../table-logic';
import { usePartyStats } from '../PartyStats';
import { SwitchGameButton } from '../skat/GamePicker';
import { TEMPO_FACTOR, useSkatPrefs } from '../skat/skat-prefs';
import { computerMove } from '../../bot-client';
import { isSlowTable } from '../computer-move';
import { useBotLoop } from '../skat/useBotLoop';
import { type Match, applyAction, canRematch, isAlive, nextRound, rematchRound } from './engine';
import { Loading, lazyNamed } from '../../lazy';
import { SchwimmenBoard } from './SchwimmenBoard';
import { SchwimmenPractice } from './SchwimmenPractice';
import { SchwimmenRules } from './SchwimmenRules';
import { SchwimmenSetup } from './SchwimmenSetup';
import { SchwimmenStats, schwimmenParty } from './SchwimmenStats';
import { botDelay, fastForward, loadMatch, loadSetup, newMatch, saveMatch } from './table';
import './schwimmen.css';

const SchwimmenHands = lazyNamed(() => import('./SchwimmenHands'), 'SchwimmenHands');

const RULES_SEEN = 'schwimmen.rules.v1';

/** Kopfzeile und Rahmen, gleich für lokal und online. */
export function Frame({ notes, tools, menu, children }: { /** Hinweise in der Kopfzeile, z. B. wer zuschaut. */ notes?: ReactNode; tools: ReactNode; menu: MenuParts; children: ReactNode }) {
  const [{ cardSize }] = useSkatPrefs();
  return (
    <div className="app skat-app" data-cards={cardSize}>
      <header className="bar">
        <h1>Schwimmen</h1>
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

export function SchwimmenApp({ onSwitch, paused, onOnline }: { onSwitch: () => void; paused: boolean; onOnline: () => void }) {
  const [prefs] = useSkatPrefs();
  const appPrefs = useContext(PrefsCtx);
  const speaking = useSpeaking();
  const [m, setM] = useState<Match | null>(loadMatch);
  useEffect(() => saveMatch(m), [m]);
  usePartyStats('schwimmen', m && schwimmenParty(m), false);
  const [dialog, setDialog] = useState<null | 'setup' | 'settings' | 'rules' | 'stats'>(() => (seenBefore(RULES_SEEN) ? null : 'rules'));
  const [practice, setPractice] = useState(false);
  const start = useStart();
  const setup = dialog === 'setup' || (!m && dialog === null && !practice && !start.open);
  const [inHands, setInHands] = useState(false);
  const closeRules = () => {
    writeFlag(RULES_SEEN, true);
    setDialog(null);
  };
  const { paused: onBreak, pauseButton } = usePause({ open: dialog === 'settings', show: () => setDialog('settings') });
  // Mit „Vorlesen“ und „Computer warten“: erst weiter, wenn fertig vorgelesen ist.
  useBotLoop(m, paused || onBreak || inHands || practice || start.open || dialog !== null || (appPrefs.speech && appPrefs.speechWait && speaking), (s) => computerMove('schwimmen', s), (a) => m && setM(applyAction(m, a)), (s) => botDelay(s) * TEMPO_FACTOR[prefs.tempo], (s) => isSlowTable('schwimmen', s));
  const out = !!m && m.winner === null && !isAlive(m.players[0]!);
  if (inHands)
    return (
      <Loading>
        <SchwimmenHands onExit={() => setInHands(false)} />
      </Loading>
    );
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
        {!practice && <button onClick={() => setPractice(true)}>Übungsspiel</button>}
        <button onClick={() => setInHands(true)}>Gespeicherte Blätter</button>
      </>
    ),
    onStats: () => setDialog('stats'),
    onSettings: () => setDialog('settings'),
  };
  return (
    <Frame
      tools={
        <>
          <SwitchGameButton to="doppelkopf" onClick={onSwitch} />
          {practice && <button onClick={() => setPractice(false)}>Übungsspiel beenden</button>}
          {!start.open && pauseButton}
        </>
      }
      menu={menu}
    >
      {practice && <SchwimmenPractice deck={prefs.deck} tempo={TEMPO_FACTOR[prefs.tempo]} paused={paused || onBreak || dialog !== null} onExit={() => setPractice(false)} />}
      {start.open && !practice && <StartPage table={m && (m.winner !== null ? 'beendet' : 'offen')} menu={menu} />}
      {m && !practice && !start.open && (
        <SchwimmenBoard
          m={m}
          me={0}
          deck={prefs.deck}
          tips={prefs.tips}
          paused={paused || onBreak || dialog !== null || setup}
          act={(a) => setM(applyAction(m, a))}
          onNext={() => setM(nextRound(m, randomSeed()))}
          after={<AfterGame hand={schwimmenHand(m, 0, prefs.deck)} round={{ party: m.id, no: m.no }} over={m.winner !== null} me={0} name={(p) => m.players[p]!.name} onRematch={canRematch(m) ? () => setM(rematchRound(m, randomSeed())) : undefined} />}
          extra={out ? <button onClick={() => setM(fastForward(m))}>Bis zum Ende vorspulen</button> : m.winner !== null ? <button onClick={() => setDialog('setup')}>Neue Partie</button> : null}
        />
      )}
      {setup && (
        <SchwimmenSetup
          onCancel={() => {
            setDialog(null);
            if (!m) start.show();
          }}
          onStart={(o) => {
            setM(newMatch(['Du'], o));
            start.hide();
            setDialog(null);
          }}
        />
      )}
      {dialog === 'rules' && (
        <SchwimmenRules
          rules={m?.rules ?? loadSetup().rules}
          deck={prefs.deck}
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
      {dialog === 'stats' && <SchwimmenStats onClose={() => setDialog(null)} />}
      {dialog === 'settings' && <GameSettingsDialog game="schwimmen" onClose={() => setDialog(null)} />}
    </Frame>
  );
}
