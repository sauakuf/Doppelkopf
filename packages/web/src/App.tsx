import { StartCtx } from './components/StartPage';
import { leaveTable } from './net/leave-table';
import { readFlag, writeFlag } from './storage';
import { useCallback, useEffect, useState } from 'react';
import { newTable, useTable } from './useTable';
import { usePrefs } from './prefs';
import { setCardBack, setFourColor } from './table-info';
import { useShowGame } from './look';
import { PrefsCtx, PrefsUpdateCtx } from './prefs-context';
import { loadArchive, loadTable } from './persist';
import { setOnlineTable } from './pwa';
import { GameScreen } from './components/GameScreen';
import type { MenuParts } from './components/HeaderTools';
import { usePause } from './components/Pause';
import type { BotLevel } from '@doppelkopf/engine';
import { Setup, rememberLevel } from './components/Setup';
import { ShareOrImport } from './components/Share';
import { LearnDialog } from './components/LearnDialog';
import type { OnlineSession } from './components/Online';
import { sharedFromTable, tableFromShared } from './share';
import { type GameChoice, loadGameChoice, saveGameChoice } from './games/skat/skat-prefs';
import { GamePicker, SwitchGameButton } from './games/skat/GamePicker';
import { TutorialOffer, tutorialOffered } from './components/TutorialOffer';
import { DailyButton, OpenDaily } from './components/DailyButton';
import type { DailyGameId } from './daily-store';
import { OpenErfolge } from './components/ErfolgeButton';
import { OpenKonto, OpenProfile } from './components/ProfileButton';
import { atTable } from './profile-store';
import { NeueErfolge } from './components/NeueErfolge';
import { ErfolgDetail } from './components/ErfolgDetail';
import { ErfolgToast } from './components/ErfolgToast';
import { OpenStammtische } from './components/StammtischButton';
import { OpenTurniere } from './components/TurnierContext';
import { friendsServer } from './friends';
import { askAccountDue, takeOnlineFinished } from './konto-frage';
import { loadOnline } from './online-choice';
import { Loading, lazyNamed } from './lazy';
import { clearTableLink, parseTableLink, parseTurnierLink } from './table-link';

const loadOnlineStart = () => import('./components/Online');
const OnlineStart = lazyNamed(loadOnlineStart, 'OnlineStart');
const JoinByLink = lazyNamed(loadOnlineStart, 'JoinByLink');
const Erfolge = lazyNamed(() => import('./components/Erfolge'), 'Erfolge');
const Profile = lazyNamed(() => import('./components/Profile'), 'Profile');
const Konto = lazyNamed(() => import('./components/Konto'), 'Konto');
const Stammtische = lazyNamed(() => import('./components/Stammtische'), 'Stammtische');
const Turniere = lazyNamed(() => import('./components/Turniere'), 'Turniere');
const InviteBar = lazyNamed(() => import('./components/Friends'), 'InviteBar');
const KontoFrage = lazyNamed(() => import('./components/KontoFrage'), 'KontoFrage');
const loadOnlineGame = () => import('./components/OnlineGame');
const OnlineHost = lazyNamed(loadOnlineGame, 'OnlineHost');
const OnlineClient = lazyNamed(loadOnlineGame, 'OnlineClient');
const DailyApp = lazyNamed(() => import('./components/DailyApp'), 'DailyApp');
const SavedHands = lazyNamed(() => import('./components/SavedHands'), 'SavedHands');
const Practice = lazyNamed(() => import('./components/Practice'), 'Practice');
const Tutorial = lazyNamed(() => import('./components/Tutorial'), 'Tutorial');
const SkatApp = lazyNamed(() => import('./games/skat/SkatApp'), 'SkatApp');
const SchafkopfApp = lazyNamed(() => import('./games/schafkopf/SchafkopfApp'), 'SchafkopfApp');
const SchafkopfOnlineHost = lazyNamed(() => import('./games/schafkopf/SchafkopfOnline'), 'SchafkopfOnlineHost');
const BauernOnlineHost = lazyNamed(() => import('./games/skat/BauernOnline'), 'BauernOnlineHost');
const MauApp = lazyNamed(() => import('./games/maumau/MauApp'), 'MauApp');
const MauOnlineHost = lazyNamed(() => import('./games/maumau/MauOnline'), 'MauOnlineHost');
const SkatOnlineHost = lazyNamed(() => import('./games/skat/SkatOnline'), 'SkatOnlineHost');
const StApp = lazyNamed(() => import('./games/stiche/StApp'), 'StApp');
const StOnlineHost = lazyNamed(() => import('./games/stiche/StOnline'), 'StOnlineHost');
const SchwimmenApp = lazyNamed(() => import('./games/schwimmen/SchwimmenApp'), 'SchwimmenApp');
const SchwimmenOnlineHost = lazyNamed(() => import('./games/schwimmen/SchwimmenOnline'), 'SchwimmenOnlineHost');
const RommeApp = lazyNamed(() => import('./games/romme/RommeApp'), 'RommeApp');
const DogApp = lazyNamed(() => import('./games/dog/DogApp'), 'DogApp');
const DogOnlineHost = lazyNamed(() => import('./games/dog/DogOnline'), 'DogOnlineHost');
const RommeOnlineHost = lazyNamed(() => import('./games/romme/RommeOnline'), 'RommeOnlineHost');

/** Offene Startansicht: bleibt auch nach dem Neuladen, bis man wieder spielt. */
const START_KEY = 'doppelkopf.start.v1';

export default function App() {
  const { prefs, update } = usePrefs();
  setFourColor(prefs.fourColor);
  setCardBack(prefs.cardBack);
  const [setupOpen, setSetupOpen] = useState(false);
  const [game, setGame] = useState<GameChoice>(loadGameChoice);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saved] = useState(loadTable);
  // Über einen Link zum Tisch gekommen (…/?tisch=CODE).
  const [link, setLink] = useState(() => parseTableLink(globalThis.location?.search ?? ''));
  // Offene Turnierübersicht, mit `id` gleich ein bestimmtes (auch über den Link …/?turnier=CODE).
  const [turniere, setTurniere] = useState<{ id?: string } | null>(() => {
    const id = parseTurnierLink(globalThis.location?.search ?? '');
    return id ? { id } : null;
  });
  // Ohne gespeicherten Spielstand und beim ersten Besuch das Tutorial anbieten.
  const [offerOpen, setOfferOpen] = useState(() => !link && !turniere && !saved && !tutorialOffered() && loadGameChoice() === 'doppelkopf');
  const [inTutorial, setInTutorial] = useState<false | true | 'puzzles' | 'specials'>(false);
  const [learnOpen, setLearnOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  // Das Blatt des Tages liegt über dem Spiel, das man sonst spielt: Zurück geht es an dessen Tisch.
  const [daily, setDaily] = useState<DailyGameId | null>(null);
  const [inHands, setInHands] = useState(false);
  const [inPractice, setInPractice] = useState(false);
  const [onlineOpen, setOnlineOpen] = useState(false);
  const [tablesOpen, setTablesOpen] = useState(false);
  const [online, setOnline] = useState<OnlineSession | null>(null);
  useEffect(() => setOnlineTable(!!online), [online]);
  useShowGame(!online ? game : online.kind === 'host' ? (online.game ?? 'doppelkopf') : null);
  const openTables = useCallback(() => setTablesOpen(true), []);
  const openTurniere = useCallback((id?: string) => setTurniere({ id }), []);
  const [cardsOpen, openCards] = useState<'alle' | 'neu' | string[] | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [kontoOpen, setKontoOpen] = useState(false);
  const openKonto = useCallback(() => setKontoOpen(true), []);
  const openProfile = useCallback(() => setProfileOpen(true), []);
  useEffect(() => atTable(online?.code ?? null), [online?.code]);
  // Server, auf dem ein Gast nach seiner Online-Partie ein Konto anlegen könnte: Gefragt wird erst, wenn er den Tisch verlassen hat.
  const [askAccount, setAskAccount] = useState<{ server: string; step: 'frage' | 'anlegen' } | null>(null);
  const leaveOnline = () => {
    const server = online && friendsServer(online.cfg);
    if (takeOnlineFinished() && server && askAccountDue()) setAskAccount({ server, step: 'frage' });
    setOnline(null);
    clearTableLink();
  };
  const [resting, setResting] = useState(() => readFlag(START_KEY));
  useEffect(() => writeFlag(START_KEY, resting), [resting]);
  const playAgain = () => setResting(false);
  const start = {
    open: resting && !online,
    online: !!online,
    show: () => {
      if (online) {
        leaveTable(online);
        leaveOnline();
      }
      setInHands(false);
      setInPractice(false);
      setResting(true);
    },
    hide: playAgain,
  };
  // Solange ein Dialog oder das Tutorial offen ist, wartet das eigentliche Spiel.
  const dialogs = setupOpen || offerOpen || learnOpen || shareOpen || onlineOpen || pickerOpen || tablesOpen || !!turniere || !!cardsOpen || profileOpen || kontoOpen || !!askAccount || !!link;
  const { paused: onBreak, pauseButton } = usePause();
  const local = useTable(() => saved ?? newTable('Du', 4), {
    blockMs: prefs.blockSeconds * 1000,
    reveal: prefs.notifyVisual,
    paused: dialogs || onBreak || resting || !!inTutorial || !!daily || inHands || inPractice || !!online || game !== 'doppelkopf',
  });
  const ctl = {
    ...local,
    changeLevel: (player: number, level: BotLevel) => {
      local.changeLevel(player, level);
      rememberLevel(player, level);
    },
  };

  // Am Anfang (bis zur ersten zu Ende gespielten Runde) bleibt „Tutorial“ in der Kopfzeile sichtbar,
  // danach steht es nur noch im Zahnrad-Menü unter „Üben“, „Lernen und üben“.
  const [early] = useState(() => loadArchive().length === 0);
  const tutorialBtn = <button onClick={() => setInTutorial(true)}>Tutorial</button>;
  const switchBtn = <SwitchGameButton to="skat" onClick={() => setPickerOpen(true)} />;
  const menu: Omit<MenuParts, 'onSettings'> = {
    top: <button onClick={() => setSetupOpen(true)}>Neues Spiel</button>,
    onOnline: () => setOnlineOpen(true),
    practice: (
      <>
        <button onClick={() => setLearnOpen(true)}>Lernen und üben</button>
        <button onClick={() => setInPractice(true)}>Übungsmodus</button>
        <DailyButton game="doppelkopf" />
        <button onClick={() => setInHands(true)}>Gespeicherte Blätter</button>
      </>
    ),
    help: <button onClick={() => setShareOpen(true)}>Spiel teilen oder einfügen</button>,
  };

  // Dieselben Wege in der Abrechnung und am Rundenende, wo der Dialog Kopfzeile und Zahnrad verdeckt.
  const elsewhere = (
    <>
      <button onClick={() => setPickerOpen(true)}>Spiel wechseln</button>
      <DailyButton game="doppelkopf" />
      <button onClick={() => setOnlineOpen(true)}>Online spielen</button>
      <button onClick={() => setInHands(true)}>Gespeicherte Blätter</button>
      <button onClick={() => setInPractice(true)}>Übungsmodus</button>
      <button onClick={() => setLearnOpen(true)}>Lernen und üben</button>
    </>
  );

  return (
    <PrefsCtx.Provider value={prefs}>
      <PrefsUpdateCtx.Provider value={update}>
      <OpenStammtische.Provider value={openTables}>
      <OpenTurniere.Provider value={openTurniere}>
      <OpenErfolge.Provider value={openCards}>
      <OpenDaily.Provider value={setDaily}>
      <OpenProfile.Provider value={openProfile}>
      <OpenKonto.Provider value={openKonto}>
      <StartCtx.Provider value={start}>
      <Loading fallback={<p className="loading-part">Lädt …</p>}>
      {link ? (
        <div className="app">
          <JoinByLink
            link={link}
            onClose={() => {
              setLink(null);
              clearTableLink();
            }}
            onReady={(o) => {
              setOnline(o);
              setLink(null);
            }}
          />
        </div>
      ) : daily && !online ? (
        <StartCtx.Provider value={null}>
          <DailyApp key={daily} game={daily} prefs={prefs} paused={dialogs} onExit={() => setDaily(null)} />
        </StartCtx.Provider>
      ) : game === 'schafkopf' && !online ? (
        <SchafkopfApp paused={pickerOpen || onlineOpen || tablesOpen || !!turniere || !!cardsOpen || profileOpen || kontoOpen || !!askAccount} onSwitch={() => setPickerOpen(true)} onOnline={() => setOnlineOpen(true)} />
      ) : game === 'maumau' && !online ? (
        <MauApp paused={pickerOpen || onlineOpen || tablesOpen || !!turniere || !!cardsOpen || profileOpen || kontoOpen || !!askAccount} onSwitch={() => setPickerOpen(true)} onOnline={() => setOnlineOpen(true)} />
      ) : game === 'stiche' && !online ? (
        <StApp paused={pickerOpen || onlineOpen || tablesOpen || !!turniere || !!cardsOpen || profileOpen || kontoOpen || !!askAccount} onSwitch={() => setPickerOpen(true)} onOnline={() => setOnlineOpen(true)} />
      ) : game === 'schwimmen' && !online ? (
        <SchwimmenApp paused={pickerOpen || onlineOpen || tablesOpen || !!turniere || !!cardsOpen || profileOpen || kontoOpen || !!askAccount} onSwitch={() => setPickerOpen(true)} onOnline={() => setOnlineOpen(true)} />
      ) : game === 'romme' && !online ? (
        <RommeApp paused={pickerOpen || onlineOpen || tablesOpen || !!turniere || !!cardsOpen || profileOpen || kontoOpen || !!askAccount} onSwitch={() => setPickerOpen(true)} onOnline={() => setOnlineOpen(true)} />
      ) : game === 'dog' && !online ? (
        <DogApp paused={pickerOpen || onlineOpen || tablesOpen || !!turniere || !!cardsOpen || profileOpen || kontoOpen || !!askAccount} onSwitch={() => setPickerOpen(true)} onOnline={() => setOnlineOpen(true)} />
      ) : (game === 'skat' || game === 'bauernskat') && !online ? (
        <SkatApp game={game} paused={pickerOpen || onlineOpen || tablesOpen || !!turniere || !!cardsOpen || profileOpen || kontoOpen || !!askAccount} onSwitch={() => setPickerOpen(true)} onOnline={() => setOnlineOpen(true)} />
      ) : online?.kind === 'host' && online.game === 'skat' ? (
        <SkatOnlineHost s={online} onLeave={leaveOnline} />
      ) : online?.kind === 'host' && online.game === 'bauernskat' ? (
        <BauernOnlineHost s={online} onLeave={leaveOnline} />
      ) : online?.kind === 'host' && online.game === 'schafkopf' ? (
        <SchafkopfOnlineHost s={online} onLeave={leaveOnline} />
      ) : online?.kind === 'host' && online.game === 'maumau' ? (
        <MauOnlineHost s={online} onLeave={leaveOnline} />
      ) : online?.kind === 'host' && online.game === 'stiche' ? (
        <StOnlineHost s={online} onLeave={leaveOnline} />
      ) : online?.kind === 'host' && online.game === 'schwimmen' ? (
        <SchwimmenOnlineHost s={online} onLeave={leaveOnline} />
      ) : online?.kind === 'host' && online.game === 'romme' ? (
        <RommeOnlineHost s={online} onLeave={leaveOnline} />
      ) : online?.kind === 'host' && online.game === 'dog' ? (
        <DogOnlineHost s={online} onLeave={leaveOnline} />
      ) : online?.kind === 'host' ? (
        <OnlineHost s={online} prefs={prefs} paused={dialogs} menu={null} onLeave={leaveOnline} />
      ) : online?.kind === 'client' ? (
        <OnlineClient key={online.watch ? 'zuschauen' : 'mitspielen'} s={online} prefs={prefs} paused={dialogs} menu={null} onLeave={leaveOnline} onWatch={setOnline} />
      ) : inHands ? (
        <SavedHands prefs={prefs} onExit={() => setInHands(false)} />
      ) : inPractice ? (
        <Practice prefs={prefs} paused={dialogs} onExit={() => setInPractice(false)} />
      ) : inTutorial ? (
        <Tutorial prefs={prefs} paused={dialogs} tools={null} onExit={() => setInTutorial(false)} start={inTutorial === true ? undefined : inTutorial} />
      ) : (
        <GameScreen ctl={ctl} prefs={prefs} paused={dialogs || onBreak || resting} resting={resting} tools={
            <>
              {switchBtn}
              {early && tutorialBtn}
              {!resting && pauseButton}
            </>
          }
          menu={menu} shareInMenu={false} onNewRound={() => setSetupOpen(true)} elsewhere={elsewhere} />
      )}
      <Loading>
        {!link && (
          <InviteBar
            busy={!!online}
            onJoin={(l) => {
              setOnlineOpen(false);
              setTablesOpen(false);
              setTurniere(null);
              setLink(l);
            }}
          />
        )}
      </Loading>
      {pickerOpen && (
        <GamePicker
          current={game}
          onClose={() => setPickerOpen(false)}
          onPick={(g) => {
            setGame(g);
            saveGameChoice(g);
            playAgain();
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
      <ErfolgToast viewing={!!cardsOpen} onOpen={openCards} />
      {cardsOpen === 'alle' && <Erfolge onClose={() => openCards(null)} />}
      {cardsOpen === 'neu' && <NeueErfolge onAll={() => openCards('alle')} onClose={() => openCards(null)} />}
      {Array.isArray(cardsOpen) && <ErfolgDetail ids={cardsOpen} onAll={() => openCards('alle')} onClose={() => openCards(null)} />}
      {kontoOpen && <Konto onClose={() => setKontoOpen(false)} />}
      {profileOpen && (
        <Profile
          onClose={() => setProfileOpen(false)}
          onCards={() => {
            setProfileOpen(false);
            openCards('alle');
          }}
        />
      )}
      {askAccount && <KontoFrage server={askAccount.server} name={loadOnline().name.trim()} step={askAccount.step} onStep={(step) => setAskAccount({ ...askAccount, step })} onClose={() => setAskAccount(null)} />}
      {tablesOpen && (
        <Stammtische
          onClose={() => setTablesOpen(false)}
          onReady={(o) => {
            setOnline(o);
            setTablesOpen(false);
          }}
        />
      )}
      {turniere && (
        <Turniere
          key={turniere.id ?? ''}
          start={turniere.id}
          onClose={() => {
            setTurniere(null);
            clearTableLink();
          }}
          onReady={(o) => {
            setOnline(o);
            setTurniere(null);
          }}
        />
      )}
      {onlineOpen && (
        <OnlineStart
          game={game === 'doppelkopf' ? undefined : game}
          onClose={() => setOnlineOpen(false)}
          onReady={(o) => {
            setOnline(o);
            setOnlineOpen(false);
          }}
        />
      )}
      {learnOpen && (
        <LearnDialog
          onClose={() => setLearnOpen(false)}
          onPick={(what) => {
            setInTutorial(what === 'tutorial' ? true : what);
            setLearnOpen(false);
          }}
        />
      )}
      {shareOpen && (
        <ShareOrImport
          game={() => sharedFromTable(ctl.table)}
          onClose={() => setShareOpen(false)}
          onLoad={(g, mode) => {
            ctl.replace(tableFromShared(g, mode));
            playAgain();
            setShareOpen(false);
          }}
        />
      )}
      {setupOpen && (
        <Setup
          onCancel={() => setSetupOpen(false)}
          onStart={(n, r, o) => {
            ctl.restart(n, r, o);
            playAgain();
            setSetupOpen(false);
          }}
        />
      )}
      </Loading>
      </StartCtx.Provider>
      </OpenKonto.Provider>
      </OpenProfile.Provider>
      </OpenDaily.Provider>
      </OpenErfolge.Provider>
      </OpenTurniere.Provider>
      </OpenStammtische.Provider>
      </PrefsUpdateCtx.Provider>
    </PrefsCtx.Provider>
  );
}
