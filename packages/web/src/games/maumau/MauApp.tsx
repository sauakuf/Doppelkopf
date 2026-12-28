/** Mau-Mau gegen Computer an diesem Gerät, mit eigenem Spielstand. */
import { useEffect, useState } from 'react';
import { computerMove } from '../../bot-client';
import { AfterGame } from '../../components/AfterGame';
import { lazyNamed } from '../../lazy';
import { LocalFrame, type LocalProps, PlayOnAlone, useLocalGame } from '../LocalGame';
import { usePartyStats } from '../PartyStats';
import { mauHand, partyRound } from '../saved/from-table';
import { useBotLoop } from '../skat/useBotLoop';
import { MauBoard } from './MauBoard';
import { MauPractice } from './MauPractice';
import { MauRulesHelp } from './MauRulesHelp';
import { MauSetup, loadMauSetup, rememberMauLevel } from './MauSetup';
import { MauStats, mauParty } from './MauStats';
import { MAU_COMPUTER, type MauTable, MAU_MORE_GAMES, loadMauTable, mauAct, mauCanRematch, mauDelay, mauFinished, mauNextGame, mauPlayOn, newMauTable, queueMauLevel, saveMauTable } from './mau-table';

const MauHands = lazyNamed(() => import('./MauHands'), 'MauHands');

export function MauApp(props: LocalProps) {
  const [table, setTable] = useState<MauTable | null>(loadMauTable);
  useEffect(() => saveMauTable(table), [table]);
  usePartyStats('maumau', table && mauParty(table), false);
  const l = useLocalGame('maumau', props, !!table);
  const { deck, tips } = l.prefs;
  // Schon beim Ziehen neu lesen: Der Zug gilt immer für den Stand, für den er gerechnet wurde.
  useBotLoop(table, l.botsWait, (t) => computerMove(MAU_COMPUTER, t), (a) => setTable((t) => t && mauAct(t, a)), (t) => mauDelay(t) * (mauDelay(t) === 3000 ? 1 : l.tempo), MAU_COMPUTER.slow);
  return (
    <LocalFrame
      l={l}
      props={props}
      table={table && (mauFinished(table) ? 'beendet' : 'offen')}
      Hands={MauHands}
      Practice={MauPractice}
      Setup={MauSetup}
      onStart={(o) => setTable(newMauTable(['Du'], o))}
      rules={(p) => <MauRulesHelp {...p} rules={table?.rules ?? loadMauSetup().rules} deck={deck} />}
      Stats={MauStats}
    >
      {table && (
        <MauBoard
          table={table}
          act={(a) => setTable(mauAct(table, a))}
          onNext={() => setTable(mauNextGame(table))}
          deck={deck}
          tips={tips}
          paused={l.waiting}
          onLevel={(p, level) => {
            const next = queueMauLevel(table, p, level);
            setTable(next);
            rememberMauLevel(next);
          }}
          after={<AfterGame hand={mauHand(table, 0, deck)} round={partyRound(table)} me={0} name={(p) => table.players[p]!.name} onRematch={mauCanRematch(table) ? () => setTable(mauNextGame(table, true)) : undefined} />}
          end={<PlayOnAlone choices={MAU_MORE_GAMES} first={5} onNew={() => l.show('setup')} onMore={(n) => setTable(mauPlayOn(table, n))} />}
        />
      )}
    </LocalFrame>
  );
}
