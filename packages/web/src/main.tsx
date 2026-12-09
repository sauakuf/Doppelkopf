import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { cardId, createDeck } from '@doppelkopf/engine';
import App from './App';
import { setupPwa } from './pwa';
import { installErrorReporting } from './error-report';
import { ErrorBoundary } from './components/ErrorBoundary';

// Alle Kartenbilder vorladen, damit gelegte Karten sofort erscheinen.
for (const name of [...createDeck().map(cardId), 'back']) new Image().src = `${import.meta.env.BASE_URL}cards/${name}.webp`;
import './styles.css';

setupPwa();
installErrorReporting();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
