import { StartPage, useStart } from '../../components/StartPage';
import { useEffect, useRef, useState } from 'react';
import { DailyButton } from '../../components/DailyButton';
import { logSkatErfolge } from '../../erfolge-log';
import { GameSettingsDialog } from '../GameSettingsDialog';
import { seenBefore, writeFlag } from '../../storage';
import { SwitchGameButton } from './GamePicker';
import { GearMenu, type MenuParts, MuteButton } from '../../components/HeaderTools';
import { usePause } from '../../components/Pause';
import { BauernScreen } from './BauernScreen';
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
  bauernFinished,
  loadBauernTable,
  loadSkatTable,
  newBauernTable,
  newSkatTable,
  saveBauernTable,
  saveSkatTable,
} from './skat-table';

const SkatHands = lazyNamed(() => import('./SkatHands'), 'SkatHands');
const BauernHands = lazyNamed(() => import('./SkatHands'), 'BauernHands');

const TUTORIAL_SEEN = 'skat.tutorial.v1';

/** Skat oder Bauernskat mit eigener Kopfzeile; „Spiel wechseln“ führt zurück zur Auswahl. */
export function SkatApp({ game, onSwitch, paused, onOnline }: { game: Extract<GameChoice, 'skat' | 'bauernskat'>; onSwitch: () => void; paused: boolean; onOnline: () => void }) {
  const [prefs] = useSkatPrefs();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [skat, setSkat] = useState<SkatTable | null>(loadSkatTable);
  const [bauern, setBauern] = useState<BauernTable | null>(loadBauernTable);
  const [setupOpen, setSetupOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [inHands, setInHands] = useState(false);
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
  const start = useStart();
  // Ohne laufendes Spiel gleich die Einstellungen zeigen (nach dem Tutorial).
  const needsSetup = !current && tutorial === null && !start.open;
  const finished = game === 'skat' ? !!skat?.session.finished : !!bauern && bauernFinished(bauern);
  const cancelSetup = () => {
    setSetupOpen(false);
    if (!current) start.show();
  };
  const { paused: onBreak, pauseButton } = usePause({ open: settingsOpen, show: () => setSettingsOpen(true) });
  const dialogs = onBreak || setupOpen || sheetOpen || helpOpen || statsOpen || settingsOpen || tutorial !== null || needsSetup || start.open || paused;
  const deck = prefs.deck;
  if (inHands)
    return (
      <Loading>
        {game === 'skat' ? <SkatHands onHelp={() => setHelpOpen(true)} onExit={() => setInHands(false)} /> : <BauernHands onExit={() => setInHands(false)} />}
        {helpOpen && <ReizHilfe format={NORMAL_FORMAT} deck={deck} onClose={() => setHelpOpen(false)} />}
      </Loading>
    );
  const title = game === 'skat' ? 'Skat' : 'Bauernskat';

  const menu: MenuParts = {
    top: <button onClick={() => setSetupOpen(true)}>{game === 'skat' ? 'Neue Liste' : 'Neue Partie'}</button>,
    onOnline,
    practice: (
      <>
        <button onClick={() => setTutorial(game === 'bauernskat' ? BAUERN_TUTORIAL_PAGE : 0)}>Regeln lernen</button>
        {game === 'skat' && <DailyButton game="skat" />}
        <button onClick={() => setInHands(true)}>Gespeicherte Blätter</button>
      </>
    ),
    onStats: game === 'skat' ? () => setStatsOpen(true) : undefined,
    onSettings: () => setSettingsOpen(true),
    help: game === 'skat' && skat && <button onClick={() => setHelpOpen(true)}>Reizhilfe</button>,
  };
  return (
    <div className="app skat-app" data-cards={prefs.cardSize}>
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
          {!start.open && pauseButton}
          <MuteButton />
          <GearMenu {...menu} />
        </div>
      </header>
      {start.open && <StartPage table={current && (finished ? 'beendet' : 'offen')} menu={menu} />}
      {game === 'skat' && skat && !start.open && <SkatScreen table={skat} setTable={setSkat} deck={deck} tips={prefs.tips} tempo={TEMPO_FACTOR[prefs.tempo]} paused={dialogs} onNew={() => setSetupOpen(true)} onSheet={() => setSheetOpen(true)} onHelp={() => setHelpOpen(true)} />}
      {game === 'bauernskat' && bauern && !start.open && <BauernScreen tips={prefs.tips} table={bauern} setTable={setBauern} deck={deck} tempo={TEMPO_FACTOR[prefs.tempo]} paused={dialogs} onNew={() => setSetupOpen(true)} />}
      {tutorial !== null && <SkatTutorial deck={deck} start={tutorial} onClose={closeTutorial} />}
      {(setupOpen || needsSetup) &&
        (game === 'skat' ? (
          <SkatSetup
            onCancel={cancelSetup}
            onStart={(o) => {
              setSkat(newSkatTable(o));
              setSetupOpen(false);
              start.hide();
            }}
          />
        ) : (
          <BauernSetup
            onCancel={cancelSetup}
            onStart={(o) => {
              setBauern(newBauernTable(o.rules, o.level, o.games));
              setSetupOpen(false);
              start.hide();
            }}
          />
        ))}
      {settingsOpen && <GameSettingsDialog game={game} onClose={() => setSettingsOpen(false)} />}
      {statsOpen && <SkatStats onClose={() => setStatsOpen(false)} running={!!skat && !skat.session.finished} />}
      {helpOpen && skat && <ReizHilfe format={formatOf(skat.game)} deck={deck} onClose={() => setHelpOpen(false)} />}
      {sheetOpen && skat && <ScoreSheet session={skat.session} deck={deck} onClose={() => setSheetOpen(false)} />}
    </div>
  );
}
