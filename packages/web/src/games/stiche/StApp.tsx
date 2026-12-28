/** „Stiche ansagen“ gegen den Computer an diesem Gerät. */
import { useEffect, useState } from 'react';
import { canRematch, coursePlan, matchFinished, topCards } from '@doppelkopf/stiche-engine';
import { computerMove } from '../../bot-client';
import { AfterGame } from '../../components/AfterGame';
import { PlayOn } from '../../components/PlayOn';
import { DoneButton } from '../../components/StartPage';
import { lazyNamed } from '../../lazy';
import { LocalFrame, type LocalProps, useLocalGame } from '../LocalGame';
import { usePartyStats } from '../PartyStats';
import { partyRound, stHand } from '../saved/from-table';
import { useBotLoop, useLastCard } from '../skat/useBotLoop';
import { StBoard } from './StBoard';
import { StSetup, StSheet } from './StDialogs';
import { StPractice } from './StPractice';
import { StRules } from './StRules';
import { StStats, stParty } from './StStats';
import { MORE_GAMES, ST_COMPUTER, type StTable, loadOptions, loadStTable, newStTable, queueLevel, rememberLevel, saveStTable, stAct, stDelay, stLastCard, stNextGame, stPlayOn } from './st-table';

const StHands = lazyNamed(() => import('./StHands'), 'StHands');

/** Regeln und Kartenzahlen der nächsten Partie, solange noch keine läuft. */
function nextMatch() {
  const { rules, course, top, seats } = loadOptions();
  return { rules, plan: coursePlan(course, topCards(top, seats)) };
}

export function StApp(props: LocalProps) {
  const [table, setTable] = useState<StTable | null>(loadStTable);
  useEffect(() => saveStTable(table), [table]);
  usePartyStats('stiche', table && stParty(table), false);
  const l = useLocalGame('stiche', props);
  const act = (a: Parameters<typeof stAct>[1]) => table && setTable(stAct(table, a));
  useBotLoop(table, l.botsWait, (t) => computerMove(ST_COMPUTER, t), act, (t) => (t.game.turn === null || !t.players[t.game.turn]!.computer ? -1 : stDelay(t.game) * l.tempo), ST_COMPUTER.slow);
  useLastCard(table, l.botsWait, stLastCard, act);
  return (
    <LocalFrame
      l={l}
      props={props}
      table={table && (matchFinished(table) ? 'beendet' : 'offen')}
      sheet={{ label: 'Punkteblatt', page: table && <StSheet table={table} onClose={l.close} /> }}
      Hands={StHands}
      Practice={StPractice}
      Setup={StSetup}
      onStart={(o) => setTable(newStTable(['Du'], o))}
      rules={(p) => {
        const { rules, plan } = table ?? nextMatch();
        return <StRules {...p} rules={rules} plan={plan} />;
      }}
      Stats={StStats}
    >
      {table && (
        <StBoard
          table={table}
          act={act}
          onNext={() => setTable(stNextGame(table))}
          onSheet={() => l.show('sheet')}
          tips={l.prefs.tips}
          after={<AfterGame hand={stHand(table, 0)} round={partyRound(table)} me={0} name={(p) => table.players[p]!.name} onRematch={canRematch(table) ? () => setTable(stNextGame(table, true)) : undefined} />}
          paused={l.waiting}
          onLevel={
            matchFinished(table)
              ? undefined
              : (p, level) => {
                  const next = queueLevel(table, p, level);
                  setTable(next);
                  rememberLevel(next);
                }
          }
          end={
            <>
              <div className="row">
                <button className="primary" autoFocus onClick={() => l.show('setup')}>
                  Neue Partie
                </button>
                <DoneButton />
              </div>
              <PlayOn compact players={table.players} me={0} games={MORE_GAMES} onMore={(n) => setTable(stPlayOn(table, n))} />
            </>
          }
        />
      )}
    </LocalFrame>
  );
}
