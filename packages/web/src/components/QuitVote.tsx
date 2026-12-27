import { type QuitChoice, dealsToFullRound, humanCount } from '@doppelkopf/engine';
import { type Table } from '../useTable';
import { myPlayer } from '../table-info';
import { useDealWord } from './TurnierContext';
import { Dialog } from './Dialog';

/** Nach einem Pflichtsolo gibt derselbe noch einmal: Ein voller Umlauf heißt dann nicht, dass jeder gleich oft gegeben hat. */
const fullRound = (t: Table) => (t.session.settings.rules.pflichtsolo ? 'der Umlauf voll ist' : 'jeder gleich oft gegeben hat');

/** Vor dem Geben: Abstimmung, ob das Spiel sofort oder nach dem vollen Umlauf endet. */
export function QuitVote({ table, onVote, onWithdraw, waiting, chat }: { table: Table; chat?: React.ReactNode; onVote: (c: QuitChoice) => void; onWithdraw: () => void; waiting?: string }) {
  const s = table.session;
  const who = s.players.flatMap((p, i) => (s.quitRequested?.[i] ? [i === myPlayer(table) ? 'Du' : p.name] : []));
  const remaining = dealsToFullRound(s);
  const dealWord = useDealWord();
  return (
    <Dialog title="Aufhören?">
      <p>
        {who.join(', ')} {who.length === 1 && who[0] === 'Du' ? 'möchtest' : 'möchte'} aufhören. Wie soll das Spiel enden?
      </p>
      {waiting && <p className="small">{waiting}</p>}
      <div className="res">
        <button disabled={!!waiting} onClick={() => onVote('sofort')}>
          Sofort beenden
          <span className="small">Keine weitere Runde</span>
        </button>
        <button disabled={!!waiting} onClick={() => onVote('volle-runden')}>
          Nach vollem Umlauf
          <span className="small">
            {remaining === 0 ? 'Der Umlauf ist voll: endet jetzt' : `Noch ${remaining} ${remaining === 1 ? dealWord : dealWord === 'Runde' ? 'Runden' : 'Spiele'}, bis ${fullRound(table)}`}
          </span>
        </button>
      </div>
      {humanCount(s) > 1 && <p className="small">Die Mehrheit entscheidet, bei Gleichstand wird der Umlauf zu Ende gespielt. Computer stimmen nicht mit.</p>}
      <div className="row end">
        <button onClick={onWithdraw}>Doch weiterspielen</button>
      </div>
      {chat}
    </Dialog>
  );
}

/**
 * Allein mit Computern: Wer aufhören möchte, entscheidet sofort selbst. Ein laufendes Spiel
 * wird noch zu Ende gespielt.
 */
export function QuitAlone({ table, onChoose, onCancel }: { table: Table; onChoose: (c: QuitChoice) => void; onCancel: () => void }) {
  const s = table.session;
  const open = table.game.phase !== 'finished';
  const remaining = dealsToFullRound(s, true);
  return (
    <Dialog title="Aufhören">
      <p>Wann soll das Spiel enden?</p>
      <div className="res">
        <button onClick={() => onChoose('sofort')}>
          {open ? 'Nach dieser Runde' : 'Jetzt beenden'}
          <span className="small">{open ? 'Die laufende Runde wird noch zu Ende gespielt' : 'Keine weitere Runde'}</span>
        </button>
        {remaining > 0 && (
          <button onClick={() => onChoose('volle-runden')}>
            Nach vollem Umlauf
            <span className="small">{`Danach noch ${remaining} ${remaining === 1 ? 'Runde' : 'Runden'}, bis ${fullRound(table)}`}</span>
          </button>
        )}
      </div>
      <div className="row end">
        <button onClick={onCancel}>Weiterspielen</button>
      </div>
    </Dialog>
  );
}
