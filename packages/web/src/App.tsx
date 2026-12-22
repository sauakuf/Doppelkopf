import { useEffect, useState } from 'react';
import { newTable, useTable } from './useTable';
import { usePrefs } from './prefs';
import { setFourColor } from './table-info';
import { PrefsCtx, PrefsUpdateCtx } from './prefs-context';
import { loadArchive, loadTable } from './persist';
import { setOnlineTable, usePwa } from './pwa';
import { Dialog } from './components/Dialog';
import { GameScreen } from './components/GameScreen';
import { Setup } from './components/Setup';
import { ImportGame } from './components/Share';
import type { OnlineSession } from './components/Online';
import { tableFromShared } from './share';
import { type GameChoice, loadGameChoice, saveGameChoice } from './games/skat/skat-prefs';
import { GamePicker, SwitchGameButton } from './games/skat/GamePicker';
import { TutorialOffer, tutorialOffered } from './components/TutorialOffer';
import { Loading, lazyNamed } from './lazy';

const OnlineStart = lazyNamed(() => import('./components/Online'), 'OnlineStart');
const loadOnlineGame = () => import('./components/OnlineGame');
const OnlineHost = lazyNamed(loadOnlineGame, 'OnlineHost');
const OnlineClient = lazyNamed(loadOnlineGame, 'OnlineClient');
const Daily = lazyNamed(() => import('./components/Daily'), 'Daily');
const Tutorial = lazyNamed(() => import('./components/Tutorial'), 'Tutorial');
const SkatApp = lazyNamed(() => import('./games/skat/SkatApp'), 'SkatApp');
const SkatOnlineHost = lazyNamed(() => import('./games/skat/SkatOnline'), 'SkatOnlineHost');

export default function App() {
  const { prefs, update } = usePrefs();
  setFourColor(prefs.fourColor);
  const [setupOpen, setSetupOpen] = useState(false);
  const [game, setGame] = useState<GameChoice>(loadGameChoice);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saved] = useState(loadTable);
  // Ohne gespeicherten Spielstand und beim ersten Besuch das Tutorial anbieten.
  const [offerOpen, setOfferOpen] = useState(() => !saved && !tutorialOffered() && loadGameChoice() === 'doppelkopf');
  const [inTutorial, setInTutorial] = useState<false | true | 'puzzles'>(false);
  const [inDaily, setInDaily] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [onlineOpen, setOnlineOpen] = useState(false);
  const [online, setOnline] = useState<OnlineSession | null>(null);
  useEffect(() => setOnlineTable(!!online), [online]);
  // Solange ein Dialog oder das Tutorial offen ist, wartet das eigentliche Spiel.
  const dialogs = setupOpen || offerOpen || importOpen || onlineOpen || pickerOpen;
  const ctl = useTable(() => saved ?? newTable('Du', 4), {
    blockMs: prefs.blockSeconds * 1000,
    paused: dialogs || !!inTutorial || inDaily || !!online || game !== 'doppelkopf',
  });

  // Am Anfang (bis zur ersten zu Ende gespielten Runde) bleibt „Tutorial“ in der Kopfzeile sichtbar,
  // danach wandert es mit den übrigen Einträgen hinter das Zahnrad.
  const [early] = useState(() => loadArchive().length === 0);
  const tutorialBtn = <button onClick={() => setInTutorial(true)}>Tutorial</button>;
  const switchBtn = <SwitchGameButton to="skat" onClick={() => setPickerOpen(true)} />;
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
      {!early && tutorialBtn}
      <button onClick={() => setSetupOpen(true)}>Neue Runde</button>
      <button onClick={() => setInDaily(true)}>Blatt des Tages</button>
      <button onClick={() => setOnlineOpen(true)}>Online spielen</button>
      <button onClick={() => setImportOpen(true)}>Spiel einfügen</button>
      <button onClick={() => setInTutorial('puzzles')}>Übungsaufgaben</button>
    </>
  );

  return (
    <PrefsCtx.Provider value={prefs}>
      <PrefsUpdateCtx.Provider value={update}>
      <Loading fallback={<p className="loading-part">Lädt …</p>}>
      {game !== 'doppelkopf' && !online ? (
        <SkatApp game={game} paused={pickerOpen || onlineOpen} onSwitch={() => setPickerOpen(true)} onOnline={game === 'skat' ? () => setOnlineOpen(true) : undefined} />
      ) : online?.kind === 'host' && online.game === 'skat' ? (
        <SkatOnlineHost s={online} onLeave={() => setOnline(null)} />
      ) : online?.kind === 'host' ? (
        <OnlineHost s={online} prefs={prefs} paused={dialogs} menu={null} onLeave={() => setOnline(null)} />
      ) : online?.kind === 'client' ? (
        <OnlineClient s={online} prefs={prefs} paused={dialogs} menu={null} onLeave={() => setOnline(null)} />
      ) : inDaily ? (
        <Daily prefs={prefs} onExit={() => setInDaily(false)} />
      ) : inTutorial ? (
        <Tutorial prefs={prefs} paused={dialogs} tools={null} onExit={() => setInTutorial(false)} start={inTutorial === 'puzzles' ? 'puzzles' : undefined} />
      ) : (
        <GameScreen ctl={ctl} prefs={prefs} paused={dialogs} tools={
            <>
              {switchBtn}
              {early && tutorialBtn}
            </>
          }
          menu={menu} onNewRound={() => setSetupOpen(true)} />
      )}
      {pickerOpen && (
        <GamePicker
          current={game}
          onClose={() => setPickerOpen(false)}
          onPick={(g) => {
            setGame(g);
            saveGameChoice(g);
            setPickerOpen(false);
          }}
        />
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
          game={game === 'skat' ? 'skat' : undefined}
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
      {setupOpen && (
        <Setup
          onCancel={() => setSetupOpen(false)}
          onStart={(n, r, o) => {
            ctl.restart(n, r, o);
            setSetupOpen(false);
          }}
        />
      )}
      </Loading>
      </PrefsUpdateCtx.Provider>
    </PrefsCtx.Provider>
  );
}
