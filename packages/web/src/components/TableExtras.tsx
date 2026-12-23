/** Zeitlimit und Tipps im Warteraum und die Anzeige des Zeitlimits am Tisch, gemeinsam für alle Spiele. */
import { MOVE_TIMES, type TableExtras, moveLimit } from '../games/table-extras';
import { Check, Select } from './Field';

export function MoveTimeField({ value, onChange }: { value: number; onChange: (sec: number) => void }) {
  return (
    <label className="field">
      Zeitlimit je Zug
      <Select value={value} options={MOVE_TIMES.map((x) => [x, x === 0 ? 'aus' : `${x} s, dann zieht der Computer`])} onChange={onChange} />
    </label>
  );
}

export const TipsCheck = ({ checked, onChange }: { checked: boolean; onChange: (on: boolean) => void }) => <Check checked={checked} onChange={onChange}>Tipps erlaubt (Knopf „💡 Tipp“ für alle)</Check>;

/** Kopfzeile: Alle sehen, wie lange man überlegen darf. */
export function MoveTimeNote({ table, players }: { table: TableExtras; players: readonly { computer: boolean }[] }) {
  const sec = moveLimit(table, players);
  return sec ? <span className="move-time" title="Danach zieht der Computer für dich">⏱ {sec} s je Zug</span> : null;
}
