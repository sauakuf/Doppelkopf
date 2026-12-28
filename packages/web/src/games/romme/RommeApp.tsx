/** Rommé gegen Computer an diesem Gerät, mit eigenem Spielstand. */
import { useEffect, useState } from 'react';
import { AfterGame } from '../../components/AfterGame';
import { lazyNamed } from '../../lazy';
import { LocalFrame, type LocalProps, PlayOnAlone, useLocalGame } from '../LocalGame';
import { usePartyStats } from '../PartyStats';
import { partyRound, rommeHand } from '../saved/from-table';
import { useBotLoop } from '../skat/useBotLoop';
import { RommeBoard } from './RommeBoard';
import { RommePractice } from './RommePractice';
import { RommeRulesHelp } from './RommeRulesHelp';
import { RommeSetup, loadRommeSetup, rememberRommeLevel } from './RommeSetup';
import { RommeStats, rommeParty } from './RommeStats';
import { type RommeTable, ROMME_MORE_GAMES, loadRommeTable, newRommeTable, queueRommeLevel, rommeAct, rommeCanRematch, rommeComputerMove, rommeDelay, rommeFinished, rommeNextGame, rommePlayOn, saveRommeTable } from './romme-table';

const RommeHands = lazyNamed(() => import('./RommeHands'), 'RommeHands');

export function RommeApp(props: LocalProps) {
  const [table, setTable] = useState<RommeTable | null>(loadRommeTable);
  useEffect(() => saveRommeTable(table), [table]);
  usePartyStats('romme', table && rommeParty(table), false);
  const l = useLocalGame('romme', props, !!table);
  useBotLoop(table, l.botsWait, rommeComputerMove, (a) => setTable((t) => t && rommeAct(t, a)), (t) => rommeDelay(t) * l.tempo);
  return (
    <LocalFrame
      l={l}
      props={props}
      table={table && (rommeFinished(table) ? 'beendet' : 'offen')}
      Hands={RommeHands}
      Practice={RommePractice}
      Setup={RommeSetup}
      onStart={(o) => setTable(newRommeTable(['Du'], o))}
      rules={(p) => <RommeRulesHelp {...p} rules={table?.rules ?? loadRommeSetup().rules} />}
      Stats={RommeStats}
    >
      {table && (
        <RommeBoard
          table={table}
          act={(a) => setTable(rommeAct(table, a))}
          onNext={() => setTable(rommeNextGame(table))}
          tips={l.prefs.tips}
          paused={l.waiting}
          onLevel={(p, level) => {
            const next = queueRommeLevel(table, p, level);
            setTable(next);
            rememberRommeLevel(next);
          }}
          after={<AfterGame hand={rommeHand(table, 0)} round={partyRound(table)} me={0} name={(p) => table.players[p]!.name} onRematch={rommeCanRematch(table) ? () => setTable(rommeNextGame(table, true)) : undefined} />}
          end={<PlayOnAlone choices={ROMME_MORE_GAMES} first={3} onNew={() => l.show('setup')} onMore={(n) => setTable(rommePlayOn(table, n))} />}
        />
      )}
    </LocalFrame>
  );
}
