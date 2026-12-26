/** Neue Partie Dog: Spieler, Partner und Computer. */
import { type ReactNode, useState } from 'react';
import { Dialog } from '../../components/Dialog';
import { RuleSetBar } from '../../components/RuleSetBar';
import { Check, Select, labelled } from '../../components/Field';
import { type Level, LEVELS, PLAYER_RANGE, isTeamGame } from './engine';
import { DogHouseRules } from './DogHouseRules';
import { DogRulesText } from './DogRules';
import { type Setup, houseRules, loadSetup, saveSetup } from './table';

export const LEVEL_LABEL: Record<Level, string> = { leicht: 'Einsteiger', mittel: 'Könner', schwer: 'Meister' };
const BOARD: Record<number, string> = { 2: 'Brett mit vier Armen', 3: 'dreiarmiges Brett', 4: 'Brett mit vier Armen', 5: 'fünfarmiges Brett', 6: 'sechsarmiges Brett' };

/** Die Felder einer Partie; `humans` Plätze sind online schon besetzt. */
export function SetupFields({ o, onChange, humans = 1, mate }: { o: Setup; onChange: (o: Setup) => void; humans?: number; /** Online: Wahl des Partners. */ mate?: ReactNode }) {
  const min = Math.max(PLAYER_RANGE.min, humans);
  const seats = Math.max(min, o.seats);
  const teams = o.teams && isTeamGame(seats);
  return (
    <>
      <label className="field">
        Spieler am Tisch
        <Select value={seats} options={Array.from({ length: PLAYER_RANGE.max - min + 1 }, (_, i) => [min + i, `${min + i} (${BOARD[min + i]})`])} onChange={(n) => onChange({ ...o, seats: n })} />
      </label>
      {seats > humans && (
        <label className="field">
          Computer
          <Select value={o.level} options={labelled(LEVELS, LEVEL_LABEL)} onChange={(level) => onChange({ ...o, level })} />
        </label>
      )}
      <h3 className="sub">Regeln</h3>
      <RuleSetBar game="dog" rules={o} clean={houseRules} onApply={(r) => onChange({ ...o, ...r })} />
      {isTeamGame(seats) ? (
        <Check hint="sonst jeder für sich" checked={o.teams} onChange={(on) => onChange({ ...o, teams: on })}>
          Mit Partner gegenüber
        </Check>
      ) : (
        <p className="small">Zu {seats === 2 ? 'zweit' : seats === 3 ? 'dritt' : 'fünft'} spielt jeder für sich.</p>
      )}
      {teams && mate}
      <DogHouseRules rules={o} teams={teams} onChange={(r) => onChange({ ...o, ...r })} />
      <details className="rules-help">
        <summary>So geht Dog</summary>
        <DogRulesText teams={teams} rules={o} />
      </details>
    </>
  );
}

export function DogSetup({ onStart, onCancel }: { onStart: (o: Setup) => void; onCancel: () => void }) {
  const [o, setO] = useState(loadSetup);
  return (
    <Dialog title="Neue Partie Dog" onClose={onCancel}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveSetup(o);
          onStart(o);
        }}
      >
        <SetupFields o={o} onChange={setO} />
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
