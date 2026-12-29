import { useEffect, useRef } from 'react';
import { SEATS } from '@doppelkopf/engine';
import { type Table } from '../useTable';
import { announcementLabel, bonnLabel, partyLabel } from '../labels';
import { contractLabel, nameOf } from '../table-info';
import { passedReservation } from './Seats';

/** Oben links: was gespielt wird, wessen Vorbehalt überstimmt ist und wer was an- oder abgesagt hat. */
export function AnnounceLog({ table }: { table: Table }) {
  const g = table.game;
  const list = useRef<HTMLOListElement>(null);
  // Der Kasten ist niedrig und scrollt: Die neueste Ansage soll zu sehen sein.
  useEffect(() => {
    // Je nach Fenstergröße scrollt die Liste oder der ganze Kasten.
    for (const el of [list.current, list.current?.parentElement]) if (el) el.scrollTop = el.scrollHeight;
  }, [g.announcements.length]);
  return (
    <section className="log" aria-label="Ansagen in diesem Spiel">
      <h2>Ansagen</h2>
      {g.config.bock && <p className="kind">Bockspiel: alle Punkte doppelt</p>}
      {g.contract && g.contract.type !== 'normal' && g.contract.type !== 'stille-hochzeit' && (
        <p className="kind">{contractLabel(g.contract, (s) => nameOf(table, s))}</p>
      )}
      {g.bonn && <p className="kind">{bonnLabel(g.bonn, (s) => nameOf(table, s))}</p>}
      {SEATS.filter((s) => passedReservation(g, s) === 'Vorbehalt').map((s) => (
        <p key={s} className="passed">
          <b>{nameOf(table, s)}</b> Vorbehalt <span>(überstimmt)</span>
        </p>
      ))}
      {g.config.rules.armutShowTrumpBack && g.contract?.type === 'armut' && g.contract.returnedTrumps !== undefined && (
        <p className="small">Zurückgegeben: {g.contract.returnedTrumps > 0 ? 'mit Trumpf' : 'ohne Trumpf'}</p>
      )}
      {g.announcements.length === 0 ? (
        <p className="small">Noch keine</p>
      ) : (
        <ol ref={list}>
          {g.announcements.map((a, i) => (
            <li key={i}>
              <span className="nr">{i + 1}.</span>
              <span className={`dot ${a.party}`} />
              <b>{nameOf(table, a.seat)}</b> {announcementLabel(a.level, a.party)}
              {a.saidAs && <span className="small"> ({a.level === 're-kontra' ? 'angesagt als' : 'angesagt für'} {partyLabel(a.saidAs)})</span>}
              <span className="small when">
                Stich {a.trickNumber}
                {a.cardsInTrick !== undefined && (a.cardsInTrick === 0 ? ', vor der 1. Karte' : `, nach der ${a.cardsInTrick}. Karte`)}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
