import { useContext, useEffect, useState } from 'react';
import { Settings } from '../../components/Settings';
import { PrefsCtx, usePrefsUpdate } from '../../prefs-context';
import { SwitchGameButton } from './GamePicker';
import { GearMenu } from '../../components/GameScreen';
import { SKAT_DECKS } from './cards';
import { BauernScreen } from './BauernScreen';
import { formatOf } from '@doppelkopf/skat-engine';
import { ReizHilfe } from './ReizHilfe';
import { ScoreSheet } from './ScoreSheet';
import { BauernSetup, SkatSetup } from './SkatSetup';
import { SkatScreen } from './SkatScreen';
import { BAUERN_TUTORIAL_PAGE, SkatTutorial } from './SkatTutorial';
import { type GameChoice, TEMPO_FACTOR, useSkatPrefs } from './skat-prefs';
import { SkatStats } from './SkatStats';
import { listId, recordSkatList } from './skat-stats';
import {
  type BauernTable,
  type SkatTable,
  loadBauernTable,
  loadSkatTable,
  newBauernTable,
  newSkatTable,
  saveBauernTable,
  saveSkatTable,
} from './skat-table';

const TUTORIAL_SEEN = 'skat.tutorial.v1';
const seenTutorial = () => {
  try {
    return localStorage.getItem(TUTORIAL_SEEN) === '1';
  } catch {
    return true;
  }
};

/** Skat oder Bauernskat mit eigener Kopfzeile; „Spiel wechseln“ führt zurück zur Auswahl. */
/** Einstellungen aus Doppelkopf, die bei Skat wirken (die zweireihige Hand etwa lohnt bei zehn Karten nicht). */
const SKAT_SETTINGS = ['theme', 'fourColor', 'animate', 'confirmPlay', 'colorProfile', 'textScale', 'speech', 'stats', 'errors'] as const;

export function SkatApp({ game, onSwitch, paused, onOnline }: { game: Exclude<GameChoice, 'doppelkopf'>; onSwitch: () => void; paused: boolean; onOnline: () => void }) {
  const [prefs, updatePrefs] = useSkatPrefs();
  const appPrefs = useContext(PrefsCtx);
  const updateApp = usePrefsUpdate();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [skat, setSkat] = useState<SkatTable | null>(loadSkatTable);
  const [bauern, setBauern] = useState<BauernTable | null>(loadBauernTable);
  const [setupOpen, setSetupOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [tutorial, setTutorial] = useState<number | null>(() => (seenTutorial() ? null : game === 'bauernskat' ? BAUERN_TUTORIAL_PAGE : 0));
  useEffect(() => saveSkatTable(skat), [skat]);
  // Beendete Liste in Statistik und Rangliste (einmal je Liste).
  useEffect(() => {
    if (skat?.session.finished) recordSkatList(skat.session, 0, skat.levels, false, 'lokal:' + listId(skat.session));
  }, [skat?.session.finished]);
  const [statsOpen, setStatsOpen] = useState(false);
  useEffect(() => saveBauernTable(bauern), [bauern]);
  const closeTutorial = () => {
    setTutorial(null);
    try {
      localStorage.setItem(TUTORIAL_SEEN, '1');
    } catch {
      // egal
    }
  };
  const current = game === 'skat' ? skat : bauern;
  // Ohne laufendes Spiel gleich die Einstellungen zeigen (nach dem Tutorial).
  const needsSetup = !current && tutorial === null;
  const dialogs = setupOpen || sheetOpen || helpOpen || statsOpen || settingsOpen || tutorial !== null || needsSetup || paused;
  const deck = prefs.deck;
  const title = game === 'skat' ? 'Skat' : 'Bauernskat';

  return (
    <div className="app skat-app">
      <header className="bar">
        <h1>{title}</h1>
        <div className="info" />
        <div className="tools">
          <SwitchGameButton to="doppelkopf" onClick={onSwitch} />
          {game === 'skat' && skat && (
            <button onClick={() => setSheetOpen(true)} title="Spielliste nach Seeger-Fabian">
              Spielliste
            </button>
          )}
          <GearMenu>
            <button onClick={() => setSettingsOpen(true)}>Einstellungen</button>
            <button onClick={() => setSetupOpen(true)}>{game === 'skat' ? 'Neue Liste' : 'Neue Partie'}</button>
            <button onClick={onOnline}>Online spielen</button>
            {game === 'skat' && <button onClick={() => setStatsOpen(true)}>Statistik</button>}
            {game === 'skat' && skat && <button onClick={() => setHelpOpen(true)}>Reizhilfe</button>}
            <button onClick={() => setTutorial(game === 'bauernskat' ? BAUERN_TUTORIAL_PAGE : 0)}>Regeln lernen</button>
          </GearMenu>
        </div>
      </header>
      {game === 'skat' && skat && <SkatScreen table={skat} setTable={setSkat} deck={deck} tips={prefs.tips} tempo={TEMPO_FACTOR[prefs.tempo]} paused={dialogs} onNew={() => setSetupOpen(true)} onSheet={() => setSheetOpen(true)} onHelp={() => setHelpOpen(true)} />}
      {game === 'bauernskat' && bauern && <BauernScreen table={bauern} setTable={setBauern} deck={deck} tempo={TEMPO_FACTOR[prefs.tempo]} paused={dialogs} onNew={() => setSetupOpen(true)} />}
      {tutorial !== null && <SkatTutorial deck={deck} start={tutorial} onClose={closeTutorial} />}
      {(setupOpen || needsSetup) &&
        (game === 'skat' ? (
          <SkatSetup
            onCancel={() => (current ? setSetupOpen(false) : onSwitch())}
            onStart={(o) => {
              setSkat(newSkatTable(o));
              setSetupOpen(false);
            }}
          />
        ) : (
          <BauernSetup
            onCancel={() => (current ? setSetupOpen(false) : onSwitch())}
            onStart={(o) => {
              setBauern(newBauernTable(o.rules, o.level, o.games));
              setSetupOpen(false);
            }}
          />
        ))}
      {settingsOpen && (
        <Settings
          prefs={appPrefs}
          update={updateApp}
          only={SKAT_SETTINGS}
          onClose={() => setSettingsOpen(false)}
          game={
            <>
              <div className="gear-row" role="group" aria-label="Blatt">
                <span className="small">Blatt:</span>
                {SKAT_DECKS.map((d) => (
                  <button key={d.id} aria-pressed={deck === d.id} onClick={() => updatePrefs({ deck: d.id })}>
                    {d.name}
                  </button>
                ))}
              </div>
              {game === 'skat' && (
                <label className="check">
                  <input type="checkbox" checked={prefs.tips} onChange={(e) => updatePrefs({ tips: e.target.checked })} />
                  <span>Knopf „💡 Tipp“ zeigen</span>
                </label>
              )}
              {game === 'skat' && (
                <label className="check">
                  <input type="checkbox" checked={prefs.bidInput} onChange={(e) => updatePrefs({ bidInput: e.target.checked })} />
                  <span>Beim Reizen Zahl eintippen</span>
                </label>
              )}
              {game === 'skat' && (
                <label className="check">
                  <input type="checkbox" checked={prefs.bidAdvice} onChange={(e) => updatePrefs({ bidAdvice: e.target.checked })} />
                  <span>
                    Reizempfehlung zeigen
                    <span className="small"> (weiter reizen oder passen, mit Gewinnchance; nicht zu fünft)</span>
                  </span>
                </label>
              )}
              <div className="gear-row" role="group" aria-label="Tempo der Computer">
                <span className="small">Tempo:</span>
                {(['ruhig', 'normal', 'schnell'] as const).map((t) => (
                  <button key={t} aria-pressed={prefs.tempo === t} onClick={() => updatePrefs({ tempo: t })}>
                    {t[0]!.toUpperCase() + t.slice(1)}
                  </button>
                ))}
              </div>
            </>
          }
        />
      )}
      {statsOpen && <SkatStats onClose={() => setStatsOpen(false)} running={!!skat && !skat.session.finished} />}
      {helpOpen && skat && <ReizHilfe format={formatOf(skat.game)} deck={deck} onClose={() => setHelpOpen(false)} />}
      {sheetOpen && skat && <ScoreSheet session={skat.session} deck={deck} onClose={() => setSheetOpen(false)} />}
    </div>
  );
}
