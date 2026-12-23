/** „Stiche ansagen“ gegen den Computer an diesem Gerät, mit eigener Kopfzeile. */
import { useContext, useEffect, useState } from 'react';
import { ErfolgeButton } from '../../components/ErfolgeButton';
import { StammtischButton } from '../../components/StammtischButton';
import { coursePlan, matchFinished, topCards } from '@doppelkopf/stiche-engine';
import { Check } from '../../components/Field';
import { GearMenu } from '../../components/HeaderTools';
import { PlayOn } from '../../components/PlayOn';
import { Settings } from '../../components/Settings';
import { PrefsCtx, usePrefsUpdate } from '../../prefs-context';
import { useSpeaking } from '../../speech';
import { seenBefore, writeFlag } from '../../storage';
import { usePartyStats } from '../PartyStats';
import { SwitchGameButton } from '../skat/GamePicker';
import { TEMPO_FACTOR, useSkatPrefs } from '../skat/skat-prefs';
import { useBotLoop, useLastCard } from '../skat/useBotLoop';
import { StBoard } from './StBoard';
import { StSetup, StSheet } from './StDialogs';
import { StRules } from './StRules';
import { StStats, stParty } from './StStats';
import { MORE_GAMES, type StTable, loadOptions, loadStTable, newStTable, queueLevel, saveStTable, stAct, stBotMove, stDelay, stLastCard, stNextGame, stPlayOn } from './st-table';

const RULES_SEEN = 'stiche.rules.v1';

/** Einstellungen aus Doppelkopf, die hier wirken. */
const SETTINGS = ['theme', 'fourColor', 'animate', 'confirmPlay', 'colorProfile', 'textScale', 'speech', 'stats', 'errors'] as const;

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
  const [gamePrefs, updateGame] = useSkatPrefs();
  const appPrefs = useContext(PrefsCtx);
  const updateApp = usePrefsUpdate();
  const [open, setOpen] = useState<'setup' | 'sheet' | 'rules' | 'settings' | 'stats' | null>(() => (seenBefore(RULES_SEEN) ? null : 'rules'));
  const close = () => setOpen(null);
  // Ohne laufende Partie gleich die Einstellungen zeigen (nach den Regeln).
  const setup = open === 'setup' || (!table && open === null);
  const shown = table ?? nextMatch();
  return (
    <div className="app skat-app">
      <header className="bar">
        <h1>Stiche ansagen</h1>
        <div className="info" />
        <div className="tools">
          <SwitchGameButton to="doppelkopf" onClick={onSwitch} />
          {table && <button onClick={() => setOpen('sheet')}>Punkteblatt</button>}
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
      {table && <LocalTable table={table} setTable={setTable} paused={paused || setup || open !== null} tempo={TEMPO_FACTOR[gamePrefs.tempo]} tips={gamePrefs.tips} onNew={() => setOpen('setup')} onSheet={() => setOpen('sheet')} />}
      {open === 'rules' && (
        <StRules
          rules={shown.rules}
          plan={shown.plan}
          onClose={() => {
            writeFlag(RULES_SEEN, true);
            close();
          }}
        />
      )}
      {setup && (
        <StSetup
          onCancel={() => (table ? close() : onSwitch())}
          onStart={(o) => {
            setTable(newStTable(['Du'], o));
            close();
          }}
        />
      )}
      {open === 'sheet' && table && <StSheet table={table} onClose={close} />}
      {open === 'stats' && <StStats onClose={close} />}
      {open === 'settings' && (
        <Settings
          prefs={appPrefs}
          update={updateApp}
          only={SETTINGS}
          onClose={close}
          game={
            <>
              <Check checked={gamePrefs.tips} onChange={(tips) => updateGame({ tips })}>
                Knopf „💡 Tipp“ zeigen
              </Check>
              <div className="gear-row" role="group" aria-label="Tempo der Computer">
                <span className="small">Tempo:</span>
                {(['ruhig', 'normal', 'schnell'] as const).map((t) => (
                  <button key={t} aria-pressed={gamePrefs.tempo === t} onClick={() => updateGame({ tempo: t })}>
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

function LocalTable({ table, setTable, paused, tempo, tips, onNew, onSheet }: { table: StTable; setTable: (t: StTable) => void; paused: boolean; tempo: number; tips: boolean; onNew: () => void; onSheet: () => void }) {
  const prefs = useContext(PrefsCtx);
  const speaking = useSpeaking();
  // Mit „Vorlesen“ und „Computer warten“: erst weiter, wenn fertig vorgelesen ist.
  const waiting = paused || (prefs.speech && prefs.speechWait && speaking);
  useBotLoop(table, waiting, stBotMove, (a) => setTable(stAct(table, a)), (t) => (t.game.turn === null || !t.players[t.game.turn]!.computer ? -1 : stDelay(t.game) * tempo));
  useLastCard(table, waiting, stLastCard, (a) => setTable(stAct(table, a)));
  return (
    <StBoard
      table={table}
      act={(a) => setTable(stAct(table, a))}
      onNext={() => setTable(stNextGame(table))}
      onSheet={onSheet}
      tips={tips}
      onLevel={matchFinished(table) ? undefined : (p, l) => setTable(queueLevel(table, p, l))}
      end={
        <>
          <div className="row">
            <button className="primary" autoFocus onClick={onNew}>
              Neue Partie
            </button>
          </div>
          <PlayOn compact players={table.players} me={0} games={MORE_GAMES} onMore={(n) => setTable(stPlayOn(table, n))} />
        </>
      }
    />
  );
}
