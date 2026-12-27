/** „Stiche ansagen“ gegen den Computer an diesem Gerät, mit eigener Kopfzeile. */
import { DoneButton, StartPage, useStart } from '../../components/StartPage';
import { AfterGame } from '../../components/AfterGame';
import { stHand, partyRound } from '../saved/from-table';
import { useContext, useEffect, useState } from 'react';
import { DailyButton } from '../../components/DailyButton';
import { canRematch, coursePlan, matchFinished, topCards } from '@doppelkopf/stiche-engine';
import { GearMenu, type MenuParts, MuteButton } from '../../components/HeaderTools';
import { usePause } from '../../components/Pause';
import { PlayOn } from '../../components/PlayOn';
import { GameSettingsDialog } from '../GameSettingsDialog';
import { PrefsCtx } from '../../prefs-context';
import { useSpeaking } from '../../speech';
import { seenBefore, writeFlag } from '../../storage';
import { usePartyStats } from '../PartyStats';
import { SwitchGameButton } from '../skat/GamePicker';
import { TEMPO_FACTOR, useSkatPrefs } from '../skat/skat-prefs';
import { computerMove } from '../../bot-client';
import { isSlowTable } from '../computer-move';
import { useBotLoop, useLastCard } from '../skat/useBotLoop';
import { Loading, lazyNamed } from '../../lazy';
import { StBoard } from './StBoard';
import { StSetup, StSheet } from './StDialogs';
import { StPractice } from './StPractice';
import { StRules } from './StRules';
import { StStats, stParty } from './StStats';
import { MORE_GAMES, type StTable, loadOptions, loadStTable, newStTable, queueLevel, rememberLevel, saveStTable, stAct, stDelay, stLastCard, stNextGame, stPlayOn } from './st-table';

const StHands = lazyNamed(() => import('./StHands'), 'StHands');

const RULES_SEEN = 'stiche.rules.v1';

/** Regeln und Kartenzahlen der nächsten Partie, solange noch keine läuft. */
function nextMatch() {
  const { rules, course, top, seats } = loadOptions();
  return { rules, plan: coursePlan(course, topCards(top, seats)) };
}

export function StApp({ onSwitch, paused, onOnline }: { onSwitch: () => void; paused: boolean; onOnline: () => void }) {
  const [table, setTable] = useState<StTable | null>(loadStTable);
  useEffect(() => saveStTable(table), [table]);
  usePartyStats('stiche', table && stParty(table), false);
  // Tempo und Tipps gelten wie bei Skat.
  const [gamePrefs] = useSkatPrefs();
  const [open, setOpen] = useState<'setup' | 'sheet' | 'rules' | 'settings' | 'stats' | null>(() => (seenBefore(RULES_SEEN) ? null : 'rules'));
  const close = () => setOpen(null);
  const [inHands, setInHands] = useState(false);
  const [practice, setPractice] = useState(false);
  const closeRules = () => {
    writeFlag(RULES_SEEN, true);
    close();
  };
  const start = useStart();
  // Ohne laufende Partie gleich die Einstellungen zeigen (nach den Regeln).
  const setup = open === 'setup' || (!table && open === null && !practice && !start.open);
  const { paused: onBreak, pauseButton } = usePause({ open: open === 'settings', show: () => setOpen('settings') });
  const shown = table ?? nextMatch();
  if (inHands)
    return (
      <Loading>
        <StHands onExit={() => setInHands(false)} />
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
        Neue Partie
      </button>
    ),
    onOnline,
    practice: (
      <>
        <button onClick={() => setOpen('rules')}>Regeln lernen</button>
        {!practice && <button onClick={() => setPractice(true)}>Übungsspiel</button>}
        <DailyButton game="stiche" />
        <button onClick={() => setInHands(true)}>Gespeicherte Blätter</button>
      </>
    ),
    onStats: () => setOpen('stats'),
    onSettings: () => setOpen('settings'),
  };
  return (
    <div className="app skat-app" data-cards={gamePrefs.cardSize}>
      <header className="bar">
        <h1>Stiche ansagen</h1>
        <div className="info" />
        <div className="tools">
          <SwitchGameButton to="doppelkopf" onClick={onSwitch} />
          {practice ? <button onClick={() => setPractice(false)}>Übungsspiel beenden</button> : table && <button onClick={() => setOpen('sheet')}>Punkteblatt</button>}
          {!start.open && pauseButton}
          <MuteButton />
          <GearMenu {...menu} />
        </div>
      </header>
      {practice && <StPractice tempo={TEMPO_FACTOR[gamePrefs.tempo]} paused={paused || onBreak || open !== null} onExit={() => setPractice(false)} />}
      {start.open && !practice && <StartPage table={table && (matchFinished(table) ? 'beendet' : 'offen')} menu={menu} />}
      {table && !practice && !start.open && <LocalTable table={table} setTable={setTable} paused={paused || onBreak || setup || open !== null} tempo={TEMPO_FACTOR[gamePrefs.tempo]} tips={gamePrefs.tips} onNew={() => setOpen('setup')} onSheet={() => setOpen('sheet')} />}
      {open === 'rules' && (
        <StRules
          rules={shown.rules}
          plan={shown.plan}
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
        <StSetup
          onCancel={() => {
            close();
            if (!table) start.show();
          }}
          onStart={(o) => {
            setTable(newStTable(['Du'], o));
            start.hide();
            close();
          }}
        />
      )}
      {open === 'sheet' && table && <StSheet table={table} onClose={close} />}
      {open === 'stats' && <StStats onClose={close} />}
      {open === 'settings' && <GameSettingsDialog game="stiche" onClose={close} />}
    </div>
  );
}

function LocalTable({ table, setTable, paused, tempo, tips, onNew, onSheet }: { table: StTable; setTable: (t: StTable) => void; paused: boolean; tempo: number; tips: boolean; onNew: () => void; onSheet: () => void }) {
  const prefs = useContext(PrefsCtx);
  const speaking = useSpeaking();
  // Mit „Vorlesen“ und „Computer warten“: erst weiter, wenn fertig vorgelesen ist.
  const waiting = paused || (prefs.speech && prefs.speechWait && speaking);
  useBotLoop(table, waiting, (t) => computerMove('stiche', t), (a) => setTable(stAct(table, a)), (t) => (t.game.turn === null || !t.players[t.game.turn]!.computer ? -1 : stDelay(t.game) * tempo), (t) => isSlowTable('stiche', t));
  useLastCard(table, waiting, stLastCard, (a) => setTable(stAct(table, a)));
  return (
    <StBoard
      table={table}
      act={(a) => setTable(stAct(table, a))}
      onNext={() => setTable(stNextGame(table))}
      onSheet={onSheet}
      tips={tips}
      after={<AfterGame hand={stHand(table, 0)} round={partyRound(table)} me={0} name={(p) => table.players[p]!.name} onRematch={canRematch(table) ? () => setTable(stNextGame(table, true)) : undefined} />}
      paused={paused}
      onLevel={matchFinished(table) ? undefined : (p, l) => {
        const next = queueLevel(table, p, l);
        setTable(next);
        rememberLevel(next);
      }}
      end={
        <>
          <div className="row">
            <button className="primary" autoFocus onClick={onNew}>
              Neue Partie
            </button>
            <DoneButton />
          </div>
          <PlayOn compact players={table.players} me={0} games={MORE_GAMES} onMore={(n) => setTable(stPlayOn(table, n))} />
        </>
      }
    />
  );
}
