/** Neue Partie Dog: Spieler, Partner und Computer. */
import { useState } from 'react';
import { Dialog } from '../../components/Dialog';
import { Check, Select, labelled } from '../../components/Field';
import { type Level, LEVELS, PLAYER_RANGE, isTeamGame } from './engine';
import { DogRulesText } from './DogRules';
import { type Setup, loadSetup, saveSetup } from './table';

const LEVEL_LABEL: Record<Level, string> = { leicht: 'Einsteiger', mittel: 'Könner', schwer: 'Meister' };
const BOARD: Record<number, string> = { 2: 'Brett mit vier Armen', 3: 'dreiarmiges Brett', 4: 'Brett mit vier Armen', 5: 'fünfarmiges Brett', 6: 'sechsarmiges Brett' };

export function DogSetup({ onStart, onCancel }: { onStart: (o: Setup) => void; onCancel: () => void }) {
  const [o, setO] = useState(loadSetup);
  const teams = o.teams && isTeamGame(o.seats);
  return (
    <Dialog title="Neue Partie Dog" onClose={onCancel}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveSetup(o);
          onStart(o);
        }}
      >
        <label className="field">
          Spieler am Tisch
          <Select value={o.seats} options={Array.from({ length: PLAYER_RANGE.max - PLAYER_RANGE.min + 1 }, (_, i) => [PLAYER_RANGE.min + i, `${PLAYER_RANGE.min + i} (${BOARD[PLAYER_RANGE.min + i]})`])} onChange={(seats) => setO({ ...o, seats })} />
        </label>
        <label className="field">
          Computer
          <Select value={o.level} options={labelled(LEVELS, LEVEL_LABEL)} onChange={(level) => setO({ ...o, level })} />
        </label>
        {isTeamGame(o.seats) ? (
          <Check hint="sonst jeder für sich" checked={o.teams} onChange={(on) => setO({ ...o, teams: on })}>
            Mit Partner gegenüber
          </Check>
        ) : (
          <p className="small">Zu {o.seats === 2 ? 'zweit' : o.seats === 3 ? 'dritt' : 'fünft'} spielt jeder für sich.</p>
        )}
        <details className="rules-help">
          <summary>So geht Dog</summary>
          <DogRulesText teams={teams} />
        </details>
        <div className="row end sticky-foot">
          <button type="button" onClick={onCancel}>
            Abbrechen
          </button>
          <button className="primary" type="submit">
            Austeilen
          </button>
        </div>
      </form>
    </Dialog>
  );
}
