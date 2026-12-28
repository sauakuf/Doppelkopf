/** Rommé gegen Computer an diesem Gerät, mit eigener Kopfzeile und eigenem Spielstand. */
import { DoneButton, StartPage, useStart } from '../../components/StartPage';
import { AfterGame } from '../../components/AfterGame';
import { rommeHand, partyRound } from '../saved/from-table';
import { NeueErfolgeButton } from '../../components/ErfolgeButton';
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
import { useBotLoop } from '../skat/useBotLoop';
import { Loading, lazyNamed } from '../../lazy';
import { RommeBoard } from './RommeBoard';
import { RommePractice } from './RommePractice';
import { RommeRulesHelp } from './RommeRulesHelp';
import { RommeStats, rommeParty } from './RommeStats';
import { RommeSetup, rememberRommeLevel, loadRommeSetup } from './RommeSetup';
import { type RommeTable, ROMME_MORE_GAMES, loadRommeTable, rommeAct, rommeCanRematch, rommeComputerMove, rommeDelay, rommeFinished, rommeNextGame, rommePlayOn, newRommeTable, queueRommeLevel, saveRommeTable } from './romme-table';

const RommeHands = lazyNamed(() => import('./RommeHands'), 'RommeHands');

const RULES_SEEN = 'romme.rules.v1';

export function RommeApp({ onSwitch, paused, onOnline }: { onSwitch: () => void; paused: boolean; onOnline: () => void }) {
  // Tempo und Kartengröße gelten für alle Kartenspiele neben Doppelkopf gemeinsam.
  const [prefs] = useSkatPrefs();
  const appPrefs = useContext(PrefsCtx);
  const speaking = useSpeaking();
  const [table, setTable] = useState<RommeTable | null>(loadRommeTable);
  const [open, setOpen] = useState<null | 'setup' | 'rules' | 'settings' | 'stats'>(() => (table || seenBefore(RULES_SEEN) ? null : 'rules'));
  useEffect(() => saveRommeTable(table), [table]);
  usePartyStats('romme', table && rommeParty(table), false);
  const [inHands, setInHands] = useState(false);
  const [practice, setPractice] = useState(false);
  const closeRules = () => {
    writeFlag(RULES_SEEN, true);
    setOpen(null);
  };
  const { paused: onBreak, pauseButton } = usePause({ open: open === 'settings', show: () => setOpen('settings') });
  const start = useStart();
  const waiting = paused || onBreak || open !== null || inHands || practice || start.open;
  // Mit „Vorlesen“ und „Computer warten“: erst weiter, wenn fertig vorgelesen ist.
  useBotLoop(table, waiting || (appPrefs.speech && appPrefs.speechWait && speaking), rommeComputerMove, (a) => setTable((t) => t && rommeAct(t, a)), (t) => rommeDelay(t) * TEMPO_FACTOR[prefs.tempo]);

  if (inHands)
    return (
      <Loading>
        <RommeHands onExit={() => setInHands(false)} />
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
        <h1>Rommé</h1>
        <div className="info" />
        <div className="tools">
          <SwitchGameButton to="doppelkopf" onClick={onSwitch} />
          {practice && <button onClick={() => setPractice(false)}>Übungsspiel beenden</button>}
          {!start.open && pauseButton}
          <MuteButton />
          <GearMenu {...menu} />
        </div>
      </header>
      {practice && <RommePractice tempo={TEMPO_FACTOR[prefs.tempo]} paused={paused || onBreak || open !== null} onExit={() => setPractice(false)} />}
      {start.open && !practice && <StartPage table={table && (rommeFinished(table) ? 'beendet' : 'offen')} menu={menu} />}
      {table && !practice && !start.open && (
        <RommeBoard
          table={table}
          act={(a) => setTable(rommeAct(table, a))}
          onNext={() => setTable(rommeNextGame(table))}
          tips={prefs.tips}
          paused={waiting}
          onLevel={(p, l) => {
            const next = queueRommeLevel(table, p, l);
            setTable(next);
            rememberRommeLevel(next);
          }}
          after={<AfterGame hand={rommeHand(table, 0)} round={partyRound(table)} me={0} name={(p) => table.players[p]!.name} onRematch={rommeCanRematch(table) ? () => setTable(rommeNextGame(table, true)) : undefined} />}
          end={<PlayOnAlone onNew={() => setOpen('setup')} onMore={(n) => setTable(rommePlayOn(table, n))} />}
        />
      )}
      {(open === 'setup' || (!table && open === null && !practice && !start.open)) && (
        <RommeSetup
          onCancel={() => {
            setOpen(null);
            if (!table) start.show();
          }}
          onStart={(o) => {
            setTable(newRommeTable(['Du'], o));
            start.hide();
            setOpen(null);
          }}
        />
      )}
      {open === 'rules' && (
        <RommeRulesHelp
          rules={table?.rules ?? loadRommeSetup().rules}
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
      {open === 'stats' && <RommeStats onClose={() => setOpen(null)} />}
      {open === 'settings' && <GameSettingsDialog game="romme" onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Nach dem Ende der Partie: neue Partie oder gleich weiterspielen. */
function PlayOnAlone({ onNew, onMore }: { onNew: () => void; onMore: (games: number) => void }) {
  const [more, setMore] = useState<number>(3);
  return (
    <div className="row">
      <NeueErfolgeButton />
      <button className="primary" autoFocus onClick={onNew}>
        Neue Partie
      </button>
      <DoneButton />
      <label>
        Noch <Select aria-label="Weitere Spiele" value={more} options={ROMME_MORE_GAMES.map((n) => [n, n === 1 ? '1 Spiel' : `${n} Spiele`])} onChange={setMore} />
      </label>
      <button onClick={() => onMore(more)}>Doch weiterspielen</button>
    </div>
  );
}
