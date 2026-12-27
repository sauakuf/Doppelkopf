/** Mau-Mau gegen Computer an diesem Gerät, mit eigener Kopfzeile und eigenem Spielstand. */
import { DoneButton, StartPage, useStart } from '../../components/StartPage';
import { AfterGame } from '../../components/AfterGame';
import { mauHand, partyRound } from '../saved/from-table';
import { NeueErfolgeButton } from '../../components/NeueErfolge';
import { useContext, useEffect, useState } from 'react';
import { Select } from '../../components/Field';
import { GearMenu, type MenuParts, MuteButton } from '../../components/HeaderTools';
import { usePause } from '../../components/Pause';
import { GameSettingsDialog } from '../GameSettingsDialog';
import { PrefsCtx } from '../../prefs-context';
import { useSpeaking } from '../../speech';
import { usePartyStats } from '../PartyStats';
import { seenBefore, writeFlag } from '../../storage';
import { SwitchGameButton } from '../skat/GamePicker';
import { TEMPO_FACTOR, useSkatPrefs } from '../skat/skat-prefs';
import { computerMove } from '../../bot-client';
import { isSlowTable } from '../computer-move';
import { useBotLoop } from '../skat/useBotLoop';
import { Loading, lazyNamed } from '../../lazy';
import { MauBoard } from './MauBoard';
import { MauPractice } from './MauPractice';
import { MauRulesHelp } from './MauRulesHelp';
import { MauStats, mauParty } from './MauStats';
import { MauSetup, loadMauSetup, rememberMauLevel } from './MauSetup';
import { type MauTable, MAU_MORE_GAMES, loadMauTable, mauAct, mauCanRematch, mauDelay, mauFinished, mauNextGame, mauPlayOn, newMauTable, queueMauLevel, saveMauTable } from './mau-table';

const MauHands = lazyNamed(() => import('./MauHands'), 'MauHands');

const RULES_SEEN = 'maumau.rules.v1';

export function MauApp({ onSwitch, paused, onOnline }: { onSwitch: () => void; paused: boolean; onOnline: () => void }) {
  // Blatt und Tempo gelten für alle Kartenspiele neben Doppelkopf gemeinsam.
  const [prefs] = useSkatPrefs();
  const appPrefs = useContext(PrefsCtx);
  const speaking = useSpeaking();
  const [table, setTable] = useState<MauTable | null>(loadMauTable);
  const [open, setOpen] = useState<null | 'setup' | 'rules' | 'settings' | 'stats'>(() => (table || seenBefore(RULES_SEEN) ? null : 'rules'));
  useEffect(() => saveMauTable(table), [table]);
  usePartyStats('maumau', table && mauParty(table), false);
  const [inHands, setInHands] = useState(false);
  const [practice, setPractice] = useState(false);
  const closeRules = () => {
    writeFlag(RULES_SEEN, true);
    setOpen(null);
  };
  const { paused: onBreak, pauseButton } = usePause({ open: open === 'settings', show: () => setOpen('settings') });
  const start = useStart();
  const waiting = paused || onBreak || open !== null || inHands || practice || start.open;
  // Schon beim Ziehen neu lesen: Der Zug gilt immer für den Stand, für den er gerechnet wurde.
  // Mit „Vorlesen“ und „Computer warten“: erst weiter, wenn fertig vorgelesen ist.
  useBotLoop(table, waiting || (appPrefs.speech && appPrefs.speechWait && speaking), (t) => computerMove('maumau', t), (a) => setTable((t) => t && mauAct(t, a)), (t) => mauDelay(t) * (mauDelay(t) === 3000 ? 1 : TEMPO_FACTOR[prefs.tempo]), (t) => isSlowTable('maumau', t));

  if (inHands)
    return (
      <Loading>
        <MauHands onExit={() => setInHands(false)} />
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
        <button onClick={() => setInHands(true)}>Gespeicherte Blätter</button>
      </>
    ),
    onStats: () => setOpen('stats'),
    onSettings: () => setOpen('settings'),
  };
  return (
    <div className="app skat-app" data-cards={prefs.cardSize}>
      <header className="bar">
        <h1>Mau-Mau</h1>
        <div className="info" />
        <div className="tools">
          <SwitchGameButton to="doppelkopf" onClick={onSwitch} />
          {practice && <button onClick={() => setPractice(false)}>Übungsspiel beenden</button>}
          {!start.open && pauseButton}
          <MuteButton />
          <GearMenu {...menu} />
        </div>
      </header>
      {practice && <MauPractice deck={prefs.deck} tempo={TEMPO_FACTOR[prefs.tempo]} paused={paused || onBreak || open !== null} onExit={() => setPractice(false)} />}
      {start.open && !practice && <StartPage table={table && (mauFinished(table) ? 'beendet' : 'offen')} menu={menu} />}
      {table && !practice && !start.open && (
        <MauBoard
          table={table}
          act={(a) => setTable(mauAct(table, a))}
          onNext={() => setTable(mauNextGame(table))}
          deck={prefs.deck}
          tips={prefs.tips}
          paused={waiting}
          onLevel={(p, l) => {
            const next = queueMauLevel(table, p, l);
            setTable(next);
            rememberMauLevel(next);
          }}
          after={<AfterGame hand={mauHand(table, 0, prefs.deck)} round={partyRound(table)} me={0} name={(p) => table.players[p]!.name} onRematch={mauCanRematch(table) ? () => setTable(mauNextGame(table, true)) : undefined} />}
          end={<PlayOnAlone onNew={() => setOpen('setup')} onMore={(n) => setTable(mauPlayOn(table, n))} />}
        />
      )}
      {(open === 'setup' || (!table && open === null && !practice && !start.open)) && (
        <MauSetup
          onCancel={() => {
            setOpen(null);
            if (!table) start.show();
          }}
          onStart={(o) => {
            setTable(newMauTable(['Du'], o));
            start.hide();
            setOpen(null);
          }}
        />
      )}
      {open === 'rules' && (
        <MauRulesHelp
          rules={table?.rules ?? loadMauSetup().rules}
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
      {open === 'stats' && <MauStats onClose={() => setOpen(null)} />}
      {open === 'settings' && <GameSettingsDialog game="maumau" onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Nach dem Ende der Partie: neue Partie oder gleich weiterspielen. */
function PlayOnAlone({ onNew, onMore }: { onNew: () => void; onMore: (games: number) => void }) {
  const [more, setMore] = useState<number>(5);
  return (
    <div className="row">
      <NeueErfolgeButton />
      <button className="primary" autoFocus onClick={onNew}>
        Neue Partie
      </button>
      <DoneButton />
      <label>
        Noch <Select aria-label="Weitere Spiele" value={more} options={MAU_MORE_GAMES.map((n) => [n, `${n} Spiele`])} onChange={setMore} />
      </label>
      <button onClick={() => onMore(more)}>Doch weiterspielen</button>
    </div>
  );
}
