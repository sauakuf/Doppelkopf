import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createDeck } from '@doppelkopf/engine';
import App from './App';
import { cardSrc } from './table-info';
import { BetaGate } from './components/BetaGate';
import { setupPwa } from './pwa';
import { installErrorReporting } from './error-report';
import { trackStart } from './usage-stats';
import { ErrorBoundary } from './components/ErrorBoundary';
import { consumeLoginLink } from './account';
import { upgradeBeta } from './beta';
import { setupInvites } from './push';
import { setupSettingsSync } from './settings-sync';
import { setupProfileSync } from './profile-store';

// Alle Kartenbilder vorladen, damit gelegte Karten sofort erscheinen.
for (const src of new Set(createDeck().map(cardSrc))) new Image().src = src;
import './styles.css';

setupPwa();
installErrorReporting();
// Anonyme Nutzungsstatistik (nur wenn in den Einstellungen eingeschaltet).
trackStart();
// Einladungen von Freunden auf diesem Gerät melden (nur mit Konto und eingeschalteten Benachrichtigungen).
setupInvites();
// Anmeldelink eines Spielerkontos (…/?konto=CODE) übernehmen.
void consumeLoginLink();
// Einstellungen mit dem Spielerkonto abgleichen.
setupSettingsSync();
// Statistik fürs Spielerprofil ebenso.
setupProfileSync();
// Beta-Passwort nur noch als Prüfwert speichern und senden.
void upgradeBeta();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <BetaGate>
        <App />
      </BetaGate>
    </ErrorBoundary>
  </StrictMode>,
);
