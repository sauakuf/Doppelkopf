import { useState } from 'react';
import { newTable, useTable } from './useTable';
import { usePrefs } from './prefs';
import { setFourColor } from './table-info';
import { PrefsCtx } from './prefs-context';
import { loadArchive, loadTable } from './persist';
import { usePwa } from './pwa';
import { Dialog } from './components/Dialog';
import { GameScreen } from './components/GameScreen';
import { Settings } from './components/Settings';
import { Setup } from './components/Setup';
import { ImportGame } from './components/Share';
import { type OnlineSession, OnlineClient, OnlineHost, OnlineStart } from './components/Online';
import { tableFromShared } from './share';
import { Tutorial, TutorialOffer, tutorialOffered } from './components/Tutorial';

export default function App() {
  const { prefs, update } = usePrefs();
  setFourColor(prefs.fourColor);
  const [setupOpen, setSetupOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [saved] = useState(loadTable);
  // Ohne gespeicherten Spielstand und beim ersten Besuch das Tutorial anbieten.
  const [offerOpen, setOfferOpen] = useState(() => !saved && !tutorialOffered());
  const [inTutorial, setInTutorial] = useState<false | true | 'puzzles'>(false);
  const [importOpen, setImportOpen] = useState(false);
  const [onlineOpen, setOnlineOpen] = useState(false);
  const [online, setOnline] = useState<OnlineSession | null>(null);
  // Solange ein Dialog oder das Tutorial offen ist, wartet das eigentliche Spiel.
  const dialogs = setupOpen || settingsOpen || offerOpen || importOpen || onlineOpen;
  const ctl = useTable(() => saved ?? newTable('Du', 4), {
    blockMs: prefs.blockSeconds * 1000,
    paused: dialogs || !!inTutorial || !!online,
  });

  // Am Anfang (bis zur ersten zu Ende gespielten Runde) bleibt „Tutorial“ in der Kopfzeile sichtbar,
  // danach wandert es mit den übrigen Einträgen hinter das Zahnrad.
  const [early] = useState(() => loadArchive().length === 0);
  const tutorialBtn = <button onClick={() => setInTutorial(true)}>Tutorial</button>;
  const tools = <button onClick={() => setSettingsOpen(true)}>Einstellungen</button>;
  const pwa = usePwa();
  const [iosHelp, setIosHelp] = useState(false);
  const menu = (
    <>
      {pwa.updateReady && (
        <button className="primary" onClick={pwa.applyUpdate}>
          Neue Version laden
        </button>
      )}
      {pwa.canInstall && <button onClick={() => void pwa.install()}>Als App installieren</button>}
      {!pwa.canInstall && pwa.iosHint && <button onClick={() => setIosHelp(true)}>Als App installieren</button>}
      <button onClick={() => setSettingsOpen(true)}>Einstellungen</button>
      {!early && tutorialBtn}
      <button onClick={() => setSetupOpen(true)}>Neue Runde</button>
      <button onClick={() => setOnlineOpen(true)}>Online spielen</button>
      <button onClick={() => setImportOpen(true)}>Spiel einfügen</button>
      <button onClick={() => setInTutorial('puzzles')}>Übungsaufgaben</button>
    </>
  );

  const onlineMenu = <button onClick={() => setSettingsOpen(true)}>Einstellungen</button>;

  return (
    <PrefsCtx.Provider value={prefs}>
      {online?.kind === 'host' ? (
        <OnlineHost s={online} prefs={prefs} paused={dialogs} menu={onlineMenu} onLeave={() => setOnline(null)} />
      ) : online?.kind === 'client' ? (
        <OnlineClient s={online} prefs={prefs} paused={dialogs} menu={onlineMenu} onLeave={() => setOnline(null)} />
      ) : inTutorial ? (
        <Tutorial prefs={prefs} paused={dialogs} tools={tools} onExit={() => setInTutorial(false)} start={inTutorial === 'puzzles' ? 'puzzles' : undefined} />
      ) : (
        <GameScreen ctl={ctl} prefs={prefs} paused={dialogs} tools={early ? tutorialBtn : null} menu={menu} onNewRound={() => setSetupOpen(true)} />
      )}
      {offerOpen && (
        <TutorialOffer
          onStart={() => {
            setOfferOpen(false);
            setInTutorial(true);
          }}
          onSkip={() => setOfferOpen(false)}
        />
      )}
      {iosHelp && (
        <Dialog title="Als App installieren" onClose={() => setIosHelp(false)}>
          <p>Auf dem iPhone oder iPad in Safari unten auf <b>Teilen</b> tippen (Quadrat mit Pfeil nach oben) und dann <b>„Zum Home-Bildschirm“</b> wählen.</p>
          <p>Danach startet Doppelkopf wie eine App, ohne Browserleiste, und läuft auch ohne Internet.</p>
          <div className="row end">
            <button className="primary" onClick={() => setIosHelp(false)}>
              Verstanden
            </button>
          </div>
        </Dialog>
      )}
      {onlineOpen && (
        <OnlineStart
          onClose={() => setOnlineOpen(false)}
          onReady={(o) => {
            setOnline(o);
            setOnlineOpen(false);
          }}
        />
      )}
      {importOpen && (
        <ImportGame
          onClose={() => setImportOpen(false)}
          onLoad={(g, mode) => {
            ctl.replace(tableFromShared(g, mode));
            setImportOpen(false);
          }}
        />
      )}
      {settingsOpen && <Settings prefs={prefs} update={update} onClose={() => setSettingsOpen(false)} />}
      {setupOpen && (
        <Setup
          onCancel={() => setSetupOpen(false)}
          onStart={(n, r, o) => {
            ctl.restart(n, r, o);
            setSetupOpen(false);
          }}
        />
      )}
    </PrefsCtx.Provider>
  );
}
