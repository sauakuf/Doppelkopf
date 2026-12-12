import { Component, type ReactNode } from 'react';
import { reportError } from '../error-report';

/** Fängt Abstürze der Oberfläche ab: kurze Meldung statt leerer Seite, und ein Fehlerbericht an den Server. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: { componentStack?: string | null }) {
    reportError({ kind: 'react', message: error.message, stack: `${error.stack ?? ''}\n--- Komponenten ---${info.componentStack ?? ''}` });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="scrim">
        <div className="dialog" role="alertdialog" aria-labelledby="crash-title">
          <h2 id="crash-title">Da ist etwas schiefgelaufen</h2>
          <p>Die Seite ist auf einen Fehler gestoßen. Ein Bericht ging an den Server, falls einer eingetragen ist. Nach dem Neuladen geht es weiter; laufende Online-Tische nehmen dich mit deinem Platz wieder auf.</p>
          <div className="row end">
            <button className="primary" onClick={() => location.reload()}>
              Neu laden
            </button>
          </div>
        </div>
      </div>
    );
  }
}
