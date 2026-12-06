import { useState } from 'react';
import { newTable, useTable } from './useTable';
import { usePrefs } from './prefs';
import { PrefsCtx } from './prefs-context';
import { loadTable } from './persist';
import { GameScreen } from './components/GameScreen';
import { Settings } from './components/Settings';
import { Setup } from './components/Setup';
import { Tutorial, TutorialOffer, tutorialOffered } from './components/Tutorial';

export default function App() {
  const { prefs, update } = usePrefs();
  const [setupOpen, setSetupOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [saved] = useState(loadTable);
  // Ohne gespeicherten Spielstand und beim ersten Besuch das Tutorial anbieten.
  const [offerOpen, setOfferOpen] = useState(() => !saved && !tutorialOffered());
  const [inTutorial, setInTutorial] = useState(false);
  // Solange ein Dialog oder das Tutorial offen ist, wartet das eigentliche Spiel.
  const dialogs = setupOpen || settingsOpen || offerOpen;
  const ctl = useTable(() => saved ?? newTable('Du', 4), {
    blockMs: prefs.blockSeconds * 1000,
    paused: dialogs || inTutorial,
  });

  const tools = (
    <>
      <button onClick={() => setSettingsOpen(true)}>Einstellungen</button>
      {!inTutorial && <button onClick={() => setInTutorial(true)}>Tutorial</button>}
      {!inTutorial && (
        <button className="ghost" onClick={() => setSetupOpen(true)}>
          Neue Runde
        </button>
      )}
    </>
  );

  return (
    <PrefsCtx.Provider value={prefs}>
      {inTutorial ? (
        <Tutorial prefs={prefs} paused={dialogs} tools={tools} onExit={() => setInTutorial(false)} />
      ) : (
        <GameScreen ctl={ctl} prefs={prefs} paused={dialogs} tools={tools} onNewRound={() => setSetupOpen(true)} />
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
