/** Dog gegen den Computer an diesem Gerät. */
import { useEffect, useState } from 'react';
import { NeueErfolgeButton } from '../../components/ErfolgeButton';
import { DoneButton } from '../../components/StartPage';
import { LocalFrame, type LocalProps, useLocalGame } from '../LocalGame';
import { usePartyStats } from '../PartyStats';
import { useBotLoop } from '../skat/useBotLoop';
import { DogBoard } from './DogBoard';
import { DogPractice } from './DogPractice';
import { DogRules } from './DogRules';
import { DogSetup } from './DogSetup';
import { DogStats, dogParty } from './DogStats';
import { type DogState, applyAction } from './engine';
import { again, botDelay, botMove, loadGame, loadSetup, newGame, saveGame } from './table';
import './dog.css';

export function DogApp(props: LocalProps) {
  const [s, setS] = useState<DogState | null>(loadGame);
  useEffect(() => saveGame(s), [s]);
  usePartyStats('dog', s && dogParty(s), false);
  const l = useLocalGame('dog', props);
  useBotLoop(s, l.botsWait, botMove, (a) => s && setS(applyAction(s, a)), (x) => botDelay(x) * l.tempo);
  const over = s?.phase === 'finished';
  return (
    <LocalFrame
      l={l}
      props={props}
      table={s && (over ? 'beendet' : 'offen')}
      notes={s && !over && <span>{s.round}. Geben</span>}
      practiceLabel="Tutorial"
      Practice={DogPractice}
      Setup={DogSetup}
      onStart={(o) => setS(newGame('Du', o))}
      rules={(p) => <DogRules {...p} teams={s?.teams ?? loadSetup().teams} rules={s ? s.rules : loadSetup()} />}
      Stats={DogStats}
    >
      {s && (
        <DogBoard
          s={s}
          me={0}
          tips={l.prefs.tips}
          paused={l.waiting}
          act={(a) => setS(applyAction(s, a))}
          end={
            <>
              <NeueErfolgeButton />
              <button className="primary" autoFocus onClick={() => setS(again(s))}>
                Revanche
              </button>
              <button onClick={() => l.show('setup')}>Neue Partie</button>
              <DoneButton />
            </>
          }
        />
      )}
    </LocalFrame>
  );
}
