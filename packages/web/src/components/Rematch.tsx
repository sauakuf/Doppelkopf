/** Revanche mit gleichem Blatt: Häkchen in den Regeln und Knopf nach dem Spiel, für alle Spiele außer Doppelkopf. */
import { Check } from './Field';

/** `who`: wer welche Karten bekommt; `more`: was in diesem Spiel noch dazu gilt. */
export function RematchCheck({ checked, onChange, who = 'jeder mit dem Blatt seines rechten Nachbarn', more }: { checked?: boolean; onChange: (on: boolean) => void; who?: string; more?: string }) {
  return (
    <Check checked={!!checked} onChange={onChange} hint={`nach dem Spiel noch einmal dieselben Karten, ${who}. ${more ? `${more}. ` : ''}Online müssen alle Mitspieler zustimmen`}>
      Revanche mit gleichem Blatt erlauben
    </Check>
  );
}

export interface RematchProps {
  me: number;
  name: (player: number) => string;
  /** Online: wer die Revanche schon möchte. */
  wishes?: readonly number[];
  /** Fehlt, wenn es gerade keine Revanche geben kann. */
  onRematch?: (on: boolean) => void;
}

export function RematchButton({ wishes = [], onRematch, me, name }: RematchProps) {
  if (!onRematch || me < 0) return null;
  const wants = wishes.includes(me);
  const asking = wishes.filter((p) => p !== me).map(name);
  return (
    <>
      <button aria-pressed={wants} onClick={() => onRematch(!wants)} title="Dieselben Karten noch einmal, jeder mit dem Blatt seines rechten Nachbarn">
        {wants ? 'Revanche gewünscht ✓' : 'Revanche, gleiches Blatt'}
      </button>
      {asking.length > 0 && (
        <span className="small rematch-ask" role="status">
          {asking.join(' und ')} {asking.length === 1 ? 'möchte' : 'möchten'} eine Revanche mit denselben Karten.
        </span>
      )}
    </>
  );
}
