import { useState } from 'react';
import { loadAccount } from '../account';
import { serverBase } from '../error-report';
import { FEEDBACK_MAX, FEEDBACK_MIN, type FeedbackKind, newRef, sendFeedback } from '../feedback';
import { loadOnline } from '../online-choice';
import { Dialog } from './Dialog';
import { Check } from './Field';

/** Angefangener Text: bleibt, wenn man den Dialog versehentlich schließt (bis zum Neuladen). */
let draft = '';

const KINDS: readonly { id: FeedbackKind; name: string; text: string }[] = [
  { id: 'fehler', name: 'Fehler', text: 'Etwas geht nicht oder verhält sich falsch' },
  { id: 'wunsch', name: 'Wunsch', text: 'Eine Idee, was neu oder besser werden soll' },
];

/** Fehler melden oder Wunsch einreichen. `place`: wo man gerade ist; `gameCode`: Spielcode des laufenden Spiels, wenn es sich nachspielen lässt. */
export function FeedbackDialog({ place, gameCode, onClose }: { place?: string; gameCode?: () => Promise<string>; onClose: () => void }) {
  const [server] = useState(serverBase);
  const [ref] = useState(newRef);
  const [kind, setKind] = useState<FeedbackKind>('fehler');
  const [text, setText] = useState(draft);
  const [name, setName] = useState(() => loadOnline().name);
  const [withGame, setWithGame] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState<{ left: number | null } | null>(null);
  const account = server ? loadAccount(server) : null;

  if (!server)
    return (
      <Dialog title="Fehler oder Wunsch melden" onClose={onClose}>
        <p>Meldungen gehen an den Doppelkopf-Server, und hier ist noch keiner eingetragen. Trag ihn unter „Online spielen“ ein, dann geht es.</p>
        <div className="row end">
          <button className="primary" onClick={onClose}>
            Schließen
          </button>
        </div>
      </Dialog>
    );

  if (sent)
    return (
      <Dialog title="Danke!" onClose={onClose}>
        <p role="status">{kind === 'fehler' ? 'Deine Fehlermeldung ist angekommen.' : 'Dein Wunsch ist angekommen.'}</p>
        {sent.left !== null && <p className="small">{sent.left === 0 ? 'Für heute war das die letzte Meldung.' : `Heute kannst du noch ${sent.left} schicken.`}</p>}
        <div className="row end">
          <button className="primary" onClick={onClose}>
            Fertig
          </button>
        </div>
      </Dialog>
    );

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const game = kind === 'fehler' && withGame && gameCode ? await gameCode().catch(() => undefined) : undefined;
      const answer = await sendFeedback(server, { ref, kind, text: text.trim(), name: account ? undefined : name.trim() || undefined, place, game });
      draft = '';
      setSent(answer);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <Dialog title="Fehler oder Wunsch melden" onClose={onClose}>
      <div className="choices" role="group" aria-label="Was möchtest du melden?">
        {KINDS.map((k) => (
          <button key={k.id} className="choice" aria-pressed={kind === k.id} onClick={() => setKind(k.id)}>
            <b>{k.name}</b>
            <span className="small">{k.text}</span>
          </button>
        ))}
      </div>
      <label className="feedback-text">
        {kind === 'fehler' ? 'Was ist passiert, und was hättest du erwartet?' : 'Was wünschst du dir?'}
        <textarea
          rows={6}
          maxLength={FEEDBACK_MAX}
          value={text}
          onChange={(e) => {
            draft = e.target.value;
            setText(e.target.value);
          }}
        />
      </label>
      {account ? (
        <p className="small">Von deinem Spielerkonto „{account.name}“.</p>
      ) : (
        <label className="field feedback-name">
          Dein Name (freiwillig)
          <input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} />
        </label>
      )}
      {kind === 'fehler' && gameCode && (
        <Check checked={withGame} onChange={setWithGame} hint="alle Karten und Züge, damit sich der Fehler nachstellen lässt">
          Aktuelles Spiel mitschicken
        </Check>
      )}
      <p className="small">Mitgeschickt werden auch das Spiel, in dem du gerade bist (online mit Tischcode), dein Browser, die Fenstergröße und eine zufällige Gerätekennung.</p>
      {error && (
        <p className="share-error" role="alert">
          {error}
        </p>
      )}
      <div className="row end">
        <button onClick={onClose}>Abbrechen</button>
        <button className="primary" disabled={busy || text.trim().length < FEEDBACK_MIN} onClick={() => void submit()}>
          {busy ? 'Wird gesendet …' : 'Absenden'}
        </button>
      </div>
    </Dialog>
  );
}
