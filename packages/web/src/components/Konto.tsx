/** „Konto“ unter „Mein Profil“: Anmeldecode zeigen, abmelden und löschen, oder ohne Konto eines anlegen und anmelden. */
import { useState } from 'react';
import { type Account, loadAccount, loginLink, saveAccount } from '../account';
import { useFlash } from '../hooks';
import { loadOnline } from '../online-choice';
import { DeleteAccount } from './AccountPrivacy';
import { AccountSetup } from './AccountSetup';
import { Dialog } from './Dialog';
import { TextShareButton } from './Share';
import { useServer } from './Stammtische';

/** Text zum Teilen des Anmeldecodes. */
export const codeText = (a: Account): string => `Mein Anmeldecode für „${a.name}“: ${a.secret}\nAuf einem anderen Gerät anmelden: ${loginLink(a)}`;

export function CopyCode({ account }: { account: Account }) {
  const [copied, setCopied] = useFlash(2500);
  const copy = () =>
    navigator.clipboard
      ? navigator.clipboard.writeText(account.secret).then(
          () => setCopied('Kopiert'),
          () => setCopied('Bitte markieren'),
        )
      : setCopied('Bitte markieren');
  return (
    <div className="row">
      <button className="primary" onClick={() => void copy()}>
        {copied ?? 'Kopieren'}
      </button>
      <TextShareButton title="Anmeldecode" label="Teilen" text={() => codeText(account)} />
    </div>
  );
}

/** Alles zum angemeldeten Konto; steht auch in der Online-Rangliste. `onGone`: abgemeldet oder gelöscht. */
export function AccountPanel({ account, onGone }: { account: Account; onGone: () => void }) {
  const [shown, setShown] = useState(false);
  const [leaving, setLeaving] = useState(false);
  return (
    <div className="league-setup konto-panel">
      <div className="row">
        <span>
          Angemeldet als <b>{account.name}</b>
        </span>
        <button aria-expanded={shown} onClick={() => setShown(!shown)}>
          {shown ? 'Anmeldecode ausblenden' : 'Anmeldecode zeigen'}
        </button>
      </div>
      {shown && (
        <>
          <code className="account-code">{account.secret}</code>
          <CopyCode account={account} />
          <p className="small">
            Damit meldest du dich auf einem anderen Gerät an, dort unter „Mein Profil“ → „Konto“. Speichere ihn in deinem Passwortmanager oder an einem anderen sicheren Ort deiner Wahl. Gib ihn niemandem: Wer ihn kennt, spielt unter deinem Namen.
          </p>
        </>
      )}
      {leaving ? (
        <div role="group" aria-label="Abmelden">
          <p className="account-warn">
            Hast du deinen Anmeldecode gesichert? <b>Nur damit kommst du wieder in dein Konto.</b>
          </p>
          <div className="row">
            <button onClick={() => setLeaving(false)}>Angemeldet bleiben</button>
            <button
              className="danger"
              onClick={() => {
                saveAccount(null);
                onGone();
              }}
            >
              Abmelden
            </button>
          </div>
        </div>
      ) : (
        <div className="row">
          <button onClick={() => setLeaving(true)}>Auf diesem Gerät abmelden …</button>
        </div>
      )}
      <DeleteAccount account={account} onDone={onGone} />
    </div>
  );
}

export function Konto({ onClose }: { onClose: () => void }) {
  const server = useServer();
  const [account, setAccount] = useState<Account | null>(() => loadAccount());
  return (
    <Dialog title="Konto" onClose={onClose}>
      {account ? (
        <AccountPanel account={account} onGone={() => setAccount(null)} />
      ) : server === undefined ? (
        <p className="small">Suche den Server …</p>
      ) : server === null ? (
        <p>Spielerkonten liegen auf eurem eigenen Server. Trage ihn unter „Online spielen“ → „Über eigenen Server“ ein.</p>
      ) : (
        <AccountSetup
          serverUrl={server}
          suggestedName={loadOnline().name.trim()}
          onDone={setAccount}
          intro="Mit einem Spielerkonto sind Profil, Erfolge und Einstellungen auf allen deinen Geräten gleich, und du kannst Stammtischen beitreten, Freunde hinzufügen und in der Online-Rangliste mitspielen. Es hat kein Passwort: Du bekommst einen Anmeldecode."
        />
      )}
      <div className="row end">
        <button onClick={onClose}>Schließen</button>
      </div>
    </Dialog>
  );
}
