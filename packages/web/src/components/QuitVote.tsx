import { type QuitChoice, humanCount } from '@doppelkopf/engine';
import { type Table } from '../useTable';
import { myPlayer } from '../table-info';
import { Dialog } from './Dialog';

/** Mit Vorführung gibt nach einem Pflichtsolo derselbe noch einmal: Eine volle Runde heißt dann nicht, dass jeder gleich oft gegeben hat. */
const fullRound = (t: Table) => (t.session.settings.rules.pflichtsolo && t.session.settings.rules.pflichtsoloMode === 'vorfuehrung' ? 'die Runde voll ist' : 'jeder gleich oft gegeben hat');

/** Vor dem Geben: Abstimmung, ob die Runde sofort oder nach vollen Runden endet. */
export function QuitVote({ table, onVote, onWithdraw, waiting }: { table: Table; onVote: (c: QuitChoice) => void; onWithdraw: () => void; waiting?: string }) {
  const s = table.session;
  const n = s.players.length;
  const who = s.players.flatMap((p, i) => (s.quitRequested?.[i] ? [i === myPlayer(table) ? 'Du' : p.name] : []));
  const remaining = Math.ceil(s.dealsDone / n) * n - s.dealsDone;
  return (
    <Dialog title="Aufhören?">
      <p>
        {who.join(', ')} {who.length === 1 && who[0] === 'Du' ? 'möchtest' : 'möchte'} aufhören. Wie soll die Runde enden?
      </p>
      {waiting && <p className="small">{waiting}</p>}
      <div className="res">
        <button disabled={!!waiting} onClick={() => onVote('sofort')}>
          Sofort beenden
          <span className="small">Kein weiteres Spiel</span>
        </button>
        <button disabled={!!waiting} onClick={() => onVote('volle-runden')}>
          Nach vollen Runden
          <span className="small">
            {remaining === 0 ? 'Die Runde ist voll: endet jetzt' : `Noch ${remaining} ${remaining === 1 ? 'Spiel' : 'Spiele'}, bis ${fullRound(table)}`}
          </span>
        </button>
      </div>
      {humanCount(s) > 1 && <p className="small">Die Mehrheit entscheidet, bei Gleichstand wird bis zu vollen Runden gespielt. Computer stimmen nicht mit.</p>}
      <div className="row end">
        <button onClick={onWithdraw}>Doch weiterspielen</button>
      </div>
    </Dialog>
  );
}

/**
 * Allein mit Computern: Wer aufhören möchte, entscheidet sofort selbst. Ein laufendes Spiel
 * wird noch zu Ende gespielt.
 */
export function QuitAlone({ table, onChoose, onCancel }: { table: Table; onChoose: (c: QuitChoice) => void; onCancel: () => void }) {
  const s = table.session;
  const n = s.players.length;
  const open = table.game.phase !== 'finished';
  const remaining = Math.ceil((s.dealsDone + 1) / n) * n - s.dealsDone - 1;
  return (
    <Dialog title="Aufhören">
      <p>Wann soll die Runde enden?</p>
      <div className="res">
        <button onClick={() => onChoose('sofort')}>
          {open ? 'Nach diesem Spiel' : 'Jetzt beenden'}
          <span className="small">{open ? 'Das laufende Spiel wird noch zu Ende gespielt' : 'Kein weiteres Spiel'}</span>
        </button>
        {remaining > 0 && (
          <button onClick={() => onChoose('volle-runden')}>
            Nach vollen Runden
            <span className="small">{`Danach noch ${remaining} ${remaining === 1 ? 'Spiel' : 'Spiele'}, bis ${fullRound(table)}`}</span>
          </button>
        )}
      </div>
      <div className="row end">
        <button onClick={onCancel}>Weiterspielen</button>
      </div>
    </Dialog>
  );
}
