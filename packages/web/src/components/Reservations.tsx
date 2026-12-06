import { SEATS, legalReservations } from '@doppelkopf/engine';
import { type Table } from '../useTable';
import { reservationLabel } from '../labels';
import { nameOf } from '../table-info';

export function Reservations({ table, onPick }: { table: Table; onPick: (r: ReturnType<typeof legalReservations>[number]) => void }) {
  const g = table.game;
  const options = legalReservations(g, table.human);
  const plain = options.filter((r) => r.type !== 'solo');
  const soli = options.filter((r) => r.type === 'solo');
  const before = SEATS.filter((s) => g.reservations[s] !== null);
  const forced = plain.length === 0 && soli.length > 0;
  const owes = g.config.rules.pflichtsolo && g.config.owesPflichtsolo[table.human];
  return (
    <div className="panel" role="dialog" aria-label="Vorbehalt">
      <div>
        <h2>{forced ? 'Vorführung: Wähle dein Pflichtsolo' : 'Gesund oder Vorbehalt?'}</h2>
        {owes && !forced && <p className="small">Du musst in dieser Runde noch ein Pflichtsolo spielen.</p>}
        {before.length > 0 && (
          <p className="small">{before.map((s) => `${nameOf(table, s)}: ${g.reservations[s]!.type === 'gesund' ? 'gesund' : 'Vorbehalt'}`).join(' · ')}</p>
        )}
        <div className="res">
          {plain.map((r) => (
            <button key={r.type} onClick={() => onPick(r)}>
              {reservationLabel(r)}
            </button>
          ))}
        </div>
        {soli.length > 0 && (
          <details open={forced}>
            <summary>{owes ? 'Solo spielen (Pflichtsolo)' : 'Solo spielen'}</summary>
            <div className="row soli">
              {soli.map((r) => (
                <button key={reservationLabel(r)} onClick={() => onPick(r)}>
                  {reservationLabel(r)}
                </button>
              ))}
            </div>
          </details>
        )}
      </div>
    </div>
  );
}
