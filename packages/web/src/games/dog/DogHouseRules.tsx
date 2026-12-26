/** Hausregeln für Dog vor der Partie und im Warteraum. */
import { Check, Select } from '../../components/Field';
import { GOAL_CHOICES, type Rules } from './engine';
import { count } from './DogRules';

const LENGTH: Record<number, string> = { 4: 'normale Partie', 3: 'kürzer', 2: 'am kürzesten' };

export function DogHouseRules({ rules, teams, onChange }: { rules: Rules; teams: boolean; onChange: (r: Partial<Rules>) => void }) {
  return (
    <>
      <label className="field">
        Figuren ins Ziel
        <Select value={rules.goals} options={GOAL_CHOICES.map((n) => [n, `${n}, ${LENGTH[n]}`])} onChange={(goals) => onChange({ goals })} />
      </label>
      {!teams && <p className="small">Ohne Partner hat jeder {count(rules.goals + 1)} Figuren, eine davon steht schon auf dem Start.</p>}
      {teams && (
        <Check hint="so kann jeder gleich loslaufen" checked={rules.out} onChange={(out) => onChange({ out })}>
          Eine Figur steht schon auf dem Start
        </Check>
      )}
      <Check hint={teams ? 'verdeckt an den Partner' : 'verdeckt nach links'} checked={rules.pass} onChange={(pass) => onChange({ pass })}>
        Vor dem ersten Zug eine Karte weitergeben
      </Check>
    </>
  );
}
