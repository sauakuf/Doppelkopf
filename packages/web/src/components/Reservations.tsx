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
  return (
    <div className="panel" role="dialog" aria-label="Vorbehalt">
      <div>
        <h2>Gesund oder Vorbehalt?</h2>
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
          <details>
            <summary>Solo spielen</summary>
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
