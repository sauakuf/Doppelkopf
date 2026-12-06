import { type QuitChoice } from '@doppelkopf/engine';
import { type Table } from '../useTable';
import { Dialog } from './Dialog';

/** Vor dem Geben: Abstimmung, ob die Runde sofort oder nach vollen Runden endet. */
export function QuitVote({ table, onVote, onWithdraw }: { table: Table; onVote: (c: QuitChoice) => void; onWithdraw: () => void }) {
  const s = table.session;
  const n = s.players.length;
  const who = s.players.flatMap((p, i) => (s.quitRequested?.[i] ? [i === 0 ? 'Du' : p.name] : []));
  const remaining = Math.ceil(s.dealsDone / n) * n - s.dealsDone;
  return (
    <Dialog title="Aufhören?">
      <p>
        {who.join(', ')} {who.length === 1 && who[0] === 'Du' ? 'möchtest' : 'möchte'} aufhören. Wie soll die Runde enden?
      </p>
      <div className="res">
        <button onClick={() => onVote('sofort')}>
          Sofort beenden
          <span className="small">Kein weiteres Spiel</span>
        </button>
        <button onClick={() => onVote('volle-runden')}>
          Nach vollen Runden
          <span className="small">
            {remaining === 0 ? 'Jeder hat gleich oft gegeben: endet jetzt' : `Noch ${remaining} ${remaining === 1 ? 'Spiel' : 'Spiele'}, bis jeder gleich oft gegeben hat`}
          </span>
        </button>
      </div>
      <p className="small">Die Mehrheit entscheidet, bei Gleichstand wird bis zu vollen Runden gespielt. Die Computer schließen sich deiner Wahl an.</p>
      <div className="row end">
        <button onClick={onWithdraw}>Doch weiterspielen</button>
      </div>
    </Dialog>
  );
}
