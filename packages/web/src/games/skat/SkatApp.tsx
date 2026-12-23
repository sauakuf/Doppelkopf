import { useContext, useEffect, useRef, useState } from 'react';
import { ErfolgeButton } from '../../components/ErfolgeButton';
import { StammtischButton } from '../../components/StammtischButton';
import { logSkatErfolge } from '../../erfolge-log';
import { Settings } from '../../components/Settings';
import { PrefsCtx, usePrefsUpdate } from '../../prefs-context';
import { seenBefore, writeFlag } from '../../storage';
import { SwitchGameButton } from './GamePicker';
import { GearMenu } from '../../components/HeaderTools';
import { SKAT_DECKS } from './cards';
import { BauernScreen } from './BauernScreen';
import { CardSizeRow } from './CardSizeRow';
import { NORMAL_FORMAT, formatOf } from '@doppelkopf/skat-engine';
import { Loading, lazyNamed } from '../../lazy';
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
import { Check } from '../../components/Field';

const SkatDaily = lazyNamed(() => import('./SkatDaily'), 'SkatDaily');

const TUTORIAL_SEEN = 'skat.tutorial.v1';

/** Einstellungen aus Doppelkopf, die bei Skat wirken (die zweireihige Hand etwa lohnt bei zehn Karten nicht). */
const SKAT_SETTINGS = ['theme', 'fourColor', 'animate', 'confirmPlay', 'colorProfile', 'textScale', 'speech', 'stats', 'errors'] as const;

/** Skat oder Bauernskat mit eigener Kopfzeile; „Spiel wechseln“ führt zurück zur Auswahl. */
export function SkatApp({ game, onSwitch, paused, onOnline }: { game: Extract<GameChoice, 'skat' | 'bauernskat'>; onSwitch: () => void; paused: boolean; onOnline: () => void }) {
  const [prefs, updatePrefs] = useSkatPrefs();
  const appPrefs = useContext(PrefsCtx);
  const updateApp = usePrefsUpdate();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [skat, setSkat] = useState<SkatTable | null>(loadSkatTable);
  const [bauern, setBauern] = useState<BauernTable | null>(loadBauernTable);
  const [setupOpen, setSetupOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [inDaily, setInDaily] = useState(false);
  const [tutorial, setTutorial] = useState<number | null>(() => (seenBefore(TUTORIAL_SEEN) ? null : game === 'bauernskat' ? BAUERN_TUTORIAL_PAGE : 0));
  useEffect(() => saveSkatTable(skat), [skat]);
  const firstLog = useRef(true);
  useEffect(() => {
    if (skat) logSkatErfolge(skat.session, 0, skat.levels, firstLog.current, false);
    firstLog.current = false;
  }, [skat?.session.games.length, skat?.session.finished]);
  // Beendete Liste in Statistik und Rangliste (einmal je Liste).
  useEffect(() => {
    if (skat?.session.finished) recordSkatList(skat.session, 0, skat.levels, false, 'lokal:' + listId(skat.session));
  }, [skat?.session.finished]);
  const [statsOpen, setStatsOpen] = useState(false);
  useEffect(() => saveBauernTable(bauern), [bauern]);
  const closeTutorial = () => {
    setTutorial(null);
    writeFlag(TUTORIAL_SEEN, true);
  };
  const current = game === 'skat' ? skat : bauern;
  // Ohne laufendes Spiel gleich die Einstellungen zeigen (nach dem Tutorial).
  const needsSetup = !current && tutorial === null;
  const dialogs = setupOpen || sheetOpen || helpOpen || statsOpen || settingsOpen || tutorial !== null || needsSetup || paused;
  const deck = prefs.deck;
  const title = game === 'skat' ? 'Skat' : 'Bauernskat';

  return (
    <div className="app skat-app" data-cards={prefs.cardSize}>
      <header className="bar">
        <h1>{title}</h1>
        <div className="info" />
        <div className="tools">
          {inDaily ? <button onClick={() => setInDaily(false)}>Zurück zum Tisch</button> : <SwitchGameButton to="doppelkopf" onClick={onSwitch} />}
          {game === 'skat' && skat && !inDaily && (
            <button onClick={() => setSheetOpen(true)} title="Spielliste nach Seeger-Fabian">
              Spielliste
            </button>
          )}
          <GearMenu>
            <button onClick={() => setSettingsOpen(true)}>Einstellungen</button>
            {!inDaily && (
              <>
                <button onClick={() => setSetupOpen(true)}>{game === 'skat' ? 'Neue Liste' : 'Neue Partie'}</button>
                <button onClick={onOnline}>Online spielen</button>
                <StammtischButton />
                <ErfolgeButton />
                {game === 'skat' && <button onClick={() => setInDaily(true)}>Blatt des Tages</button>}
                {game === 'skat' && <button onClick={() => setStatsOpen(true)}>Statistik</button>}
              </>
            )}
            {game === 'skat' && skat && <button onClick={() => setHelpOpen(true)}>Reizhilfe</button>}
            <button onClick={() => setTutorial(game === 'bauernskat' ? BAUERN_TUTORIAL_PAGE : 0)}>Regeln lernen</button>
          </GearMenu>
        </div>
      </header>
      {inDaily && (
        <Loading>
          <SkatDaily deck={deck} tempo={TEMPO_FACTOR[prefs.tempo]} paused={dialogs} onHelp={() => setHelpOpen(true)} onExit={() => setInDaily(false)} />
        </Loading>
      )}
      {game === 'skat' && skat && !inDaily && <SkatScreen table={skat} setTable={setSkat} deck={deck} tips={prefs.tips} tempo={TEMPO_FACTOR[prefs.tempo]} paused={dialogs} onNew={() => setSetupOpen(true)} onSheet={() => setSheetOpen(true)} onHelp={() => setHelpOpen(true)} />}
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
          gameKeys="karten kartengroesse handkarten gross groesser blatt monitor"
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
              <CardSizeRow prefs={prefs} update={updatePrefs} />
              {game === 'skat' && (
                <Check checked={prefs.tips} onChange={(tips) => updatePrefs({ tips })}>Knopf „💡 Tipp“ zeigen</Check>
              )}
              {game === 'skat' && (
                <Check checked={prefs.bidInput} onChange={(bidInput) => updatePrefs({ bidInput })}>Beim Reizen Zahl eintippen</Check>
              )}
              {game === 'skat' && (
                <Check checked={prefs.bidAdvice} hint="weiter reizen oder passen, mit Gewinnchance; nicht zu fünft" onChange={(bidAdvice) => updatePrefs({ bidAdvice })}>
                  Reizempfehlung zeigen
                </Check>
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
      {helpOpen && skat && <ReizHilfe format={inDaily ? NORMAL_FORMAT : formatOf(skat.game)} deck={deck} onClose={() => setHelpOpen(false)} />}
      {sheetOpen && skat && <ScoreSheet session={skat.session} deck={deck} onClose={() => setSheetOpen(false)} />}
    </div>
  );
}
