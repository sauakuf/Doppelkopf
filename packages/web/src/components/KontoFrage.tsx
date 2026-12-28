/** Vorschlag an Gäste, ein Spielerkonto anzulegen, mit den Vorteilen; das Konto entsteht gleich hier. */
import { createContext, useState } from 'react';
import type { Account } from '../account';
import { askAccountLater, askAccountNever } from '../konto-frage';
import { AccountSetup } from './AccountSetup';
import { Dialog } from './Dialog';

/** Im Warteraum des Stammtischs: die Frage zeigen, zurückziehen oder gleich zum Anlegen. */
export type KontoSchritt = 'frage' | 'anlegen' | null;
export const AskAccount = createContext<((step: KontoSchritt, stammtisch?: string) => void) | null>(null);

export function KontoFrage({ server, name, stammtisch, step, onStep, onAccount, onClose }: { server: string; name: string; /** Name des Stammtischs, an dem man gerade Gast ist. */ stammtisch?: string; step: 'frage' | 'anlegen'; onStep: (s: 'anlegen') => void; /** Angemeldet. Wirft es, bleibt der Dialog mit der Meldung stehen. */ onAccount?: (a: Account) => Promise<void>; onClose: () => void }) {
  const [created, setCreated] = useState(false);
  const [error, setError] = useState('');
  if (error)
    return (
      <Dialog title="Konto angelegt" onClose={onClose}>
        <p>Du bist jetzt angemeldet, aber noch kein Mitglied am Stammtisch:</p>
        <p className="small share-error" role="alert">
          {error}
        </p>
        <div className="row end">
          <button className="primary" onClick={onClose}>
            Schließen
          </button>
        </div>
      </Dialog>
    );
  if (step === 'anlegen')
    return (
      <Dialog title="Spielerkonto" onClose={created ? undefined : onClose}>
        <AccountSetup
          serverUrl={server}
          suggestedName={name}
          invite={!stammtisch}
          onCreated={() => setCreated(true)}
          onDone={(a) => void (onAccount?.(a) ?? Promise.resolve()).then(onClose, (e: Error) => setError(e.message))}
          intro={`Du brauchst nur einen Namen, kein Passwort und keine E-Mail-Adresse.${stammtisch ? ` Danach bist du Mitglied am Stammtisch „${stammtisch}“.` : ''}`}
        />
        {!created && (
          <div className="row end">
            <button onClick={onClose}>Abbrechen</button>
          </div>
        )}
      </Dialog>
    );
  const later = () => {
    askAccountLater();
    onClose();
  };
  return (
    <Dialog title="Möchtest du ein Spielerkonto?" onClose={later}>
      <p>{stammtisch ? `Du bist als Gast am Stammtisch „${stammtisch}“.` : 'Du hast gerade als Gast gespielt.'} Das geht auch weiterhin. Mit einem Konto kannst du außerdem:</p>
      <ul>
        {stammtisch ? (
          <>
            <li>über Spiel und Hausregeln mit abstimmen</li>
            <li>Statistik, Bestenliste und Tagesrückblick des Stammtischs ansehen</li>
            <li>deine Partien hier unter deinem Konto sammeln statt als Gast</li>
          </>
        ) : (
          <li>einem Stammtisch beitreten, mit gemeinsamer Statistik und Bestenliste</li>
        )}
        <li>Freunde hinzufügen und an den Tisch einladen</li>
        <li>in der Online-Rangliste und bei Turnieren mitspielen</li>
        <li>Profil, Erfolge und Einstellungen auf allen deinen Geräten nutzen</li>
      </ul>
      <p className="small">Du brauchst nur einen Namen, kein Passwort und keine E-Mail-Adresse. Was du auf diesem Gerät schon gespielt hast, zählt in deinem Profil mit. Anlegen kannst du es auch später unter „Mein Profil“ → „Konto“.</p>
      <div className="row end">
        <button
          onClick={() => {
            askAccountNever();
            onClose();
          }}
        >
          Nicht mehr fragen
        </button>
        <button onClick={later}>In einem Monat fragen</button>
        <button className="primary" onClick={() => {
            // Bricht man das Anlegen ab, gilt das auch als Antwort.
            askAccountLater();
            onStep('anlegen');
          }}>
          Konto anlegen
        </button>
      </div>
    </Dialog>
  );
}
