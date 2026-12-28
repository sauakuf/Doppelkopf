/** Schwimmen gegen den Computer an diesem Gerät. */
import { useEffect, useState } from 'react';
import { computerMove } from '../../bot-client';
import { AfterGame } from '../../components/AfterGame';
import { lazyNamed } from '../../lazy';
import { randomSeed } from '../../table-logic';
import { LocalFrame, type LocalProps, useLocalGame } from '../LocalGame';
import { usePartyStats } from '../PartyStats';
import { schwimmenHand } from '../saved/from-table';
import { useBotLoop } from '../skat/useBotLoop';
import { SchwimmenBoard } from './SchwimmenBoard';
import { SchwimmenPractice } from './SchwimmenPractice';
import { SchwimmenRules } from './SchwimmenRules';
import { SchwimmenSetup } from './SchwimmenSetup';
import { SchwimmenStats, schwimmenParty } from './SchwimmenStats';
import { type Match, applyAction, canRematch, isAlive, nextRound, rematchRound } from './engine';
import { SCHWIMMEN_COMPUTER, botDelay, fastForward, loadMatch, loadSetup, newMatch, saveMatch } from './table';
import './schwimmen.css';

const SchwimmenHands = lazyNamed(() => import('./SchwimmenHands'), 'SchwimmenHands');

export function SchwimmenApp(props: LocalProps) {
  const [m, setM] = useState<Match | null>(loadMatch);
  useEffect(() => saveMatch(m), [m]);
  usePartyStats('schwimmen', m && schwimmenParty(m), false);
  const l = useLocalGame('schwimmen', props);
  const { deck, tips } = l.prefs;
  useBotLoop(m, l.botsWait, (s) => computerMove(SCHWIMMEN_COMPUTER, s), (a) => m && setM(applyAction(m, a)), (s) => botDelay(s) * l.tempo, SCHWIMMEN_COMPUTER.slow);
  const over = !!m && m.winner !== null;
  return (
    <LocalFrame
      l={l}
      props={props}
      table={m && (over ? 'beendet' : 'offen')}
      Hands={SchwimmenHands}
      Practice={SchwimmenPractice}
      Setup={SchwimmenSetup}
      onStart={(o) => setM(newMatch(['Du'], o))}
      rules={(p) => <SchwimmenRules {...p} rules={m?.rules ?? loadSetup().rules} deck={deck} />}
      Stats={SchwimmenStats}
    >
      {m && (
        <SchwimmenBoard
          m={m}
          me={0}
          deck={deck}
          tips={tips}
          paused={l.waiting}
          act={(a) => setM(applyAction(m, a))}
          onNext={() => setM(nextRound(m, randomSeed()))}
          after={<AfterGame hand={schwimmenHand(m, 0, deck)} round={{ party: m.id, no: m.no }} over={over} me={0} name={(p) => m.players[p]!.name} onRematch={canRematch(m) ? () => setM(rematchRound(m, randomSeed())) : undefined} />}
          extra={over ? <button onClick={() => l.show('setup')}>Neue Partie</button> : !isAlive(m.players[0]!) && <button onClick={() => setM(fastForward(m))}>Bis zum Ende vorspulen</button>}
        />
      )}
    </LocalFrame>
  );
}
