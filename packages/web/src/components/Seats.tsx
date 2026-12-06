import { useContext } from 'react';
import { type GameState, type Seat, knownParty } from '@doppelkopf/engine';
import { type Table } from '../useTable';
import { PrefsCtx } from '../prefs-context';
import { announcementLabel, partyLabel } from '../labels';
import { BACK, POS, leadSeatOf, nameOf, posOf } from '../table-info';

export function Badges({ g, seat, viewer }: { g: GameState; seat: Seat; viewer: Seat }) {
  const party = knownParty(g, viewer, seat);
  const anns = g.announcements.filter((a) => a.seat === seat);
  const res = g.phase === 'reservations' ? g.reservations[seat] : null;
  const leadSeat = leadSeatOf(g);
  const beforeFirstCard = g.tricks.length === 0 && (g.currentTrick?.plays.length ?? 0) === 0 && g.phase !== 'finished';
  return (
    <span className="badges">
      {party && g.phase !== 'reservations' && !anns.some((a) => a.level === 're-kontra') && <span className={`badge ${party}`}>{partyLabel(party)}</span>}
      {anns.map((a, i) => (
        <span key={i} className="badge said">
          {announcementLabel(a.level, a.party)}!
        </span>
      ))}
      {beforeFirstCard && seat === leadSeat && <span className="badge lead">kommt raus</span>}
      {res && <span className="badge quiet">{res.type === 'gesund' ? 'gesund' : 'Vorbehalt'}</span>}
    </span>
  );
}

export function SeatInfo({ table, seat, active }: { table: Table; seat: Seat; active: boolean }) {
  const g = table.game;
  const won = g.tricks.filter((t) => t.winner === seat);
  const prefs = useContext(PrefsCtx);
  return (
    <div className={`seatinfo ${active ? 'active' : ''}`}>
      <strong>{nameOf(table, seat)}</strong>
      {g.config.dealer === seat && <span className="dealer" title="Geber">G</span>}
      {(prefs.showTricks || (prefs.showEyes && seat === table.human && won.length > 0)) && (
        <span className="tricks">
          {prefs.showTricks && `${won.length} ${won.length === 1 ? 'Stich' : 'Stiche'}`}
          {prefs.showTricks && prefs.showEyes && seat === table.human && won.length > 0 && ' · '}
          {prefs.showEyes && seat === table.human && won.length > 0 && `${won.reduce((s, t) => s + t.eyes, 0)} Augen`}
        </span>
      )}
      <Badges g={g} seat={seat} viewer={table.human} />
    </div>
  );
}

export function Opponent({ table, seat, active }: { table: Table; seat: Seat; active: boolean }) {
  const n = table.game.hands[seat]!.length;
  return (
    <div className={`opp ${POS[posOf(seat, table.human)]}`}>
      <SeatInfo table={table} seat={seat} active={active} />
      <div className="backs" aria-label={`${n} Karten`}>
        {Array.from({ length: n }, (_, i) => (
          <img key={i} src={BACK} alt="" />
        ))}
      </div>
    </div>
  );
}
