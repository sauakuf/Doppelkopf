import { useAutoPlay } from '../auto-play';
import { useDealWord } from './TurnierContext';
import { StartPage } from './StartPage';
import { type ReactNode, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  type Card,
  SEATS,
  cardId,
  cardLabel,
  legalAnnouncements,
  legalPlays,
  humanCount,
  dealsToPlay,
  totalDeals,
  trumpScheme,
  simpleBotAction,
  canAccuse,
  revokeAllowedFor,
  type Seat,
  type AccuseSuit,
  isStandingIn,
} from '@doppelkopf/engine';
import { AccuseDialog, accusationText } from './Accuse';
import { atLastGame, canAddCircle, isSpectator, rematchPossible } from '../table-logic';
import { type TableControl, actorOf, gameKeyOf, isWatching } from '../useTable';
import { type Prefs } from '../prefs';
import { usePrefsUpdate } from '../prefs-context';
import { Loading, lazyNamed } from '../lazy';
import { isPlayed, winnerLine } from '../evening';
import { seriesStyle } from './LineChart';
import { sortOwnHand } from '../sort';
import { useDragReorder } from '../drag';
import { bottomSeat, cardSrc, myPlayer, nameOf, playerName } from '../table-info';
import { revealedSchweine, useAnnounceBanner, useCeremony, useReminder, useTableSounds, useVibration } from '../hooks';
import { AnnounceBar } from './AnnounceBar';
import { AnnounceLog } from './AnnounceLog';
import { Chat, DialogChat } from './Chat';
import { FindingChoice, Reservations } from './Reservations';
import { ReservationSummary, useReservationSummary } from './ReservationSummary';
import { AfterRound, AfterRoundButton } from './AfterRound';
import { Final, LastReport, Result } from './Results';
import { Scores, StatsDialog } from './Scores';
import { Opponent, SeatInfo, SitOutInfo, Watching } from './Seats';
import { QuitAlone, QuitVote } from './QuitVote';
import { ShareButton } from './Share';
import { useHandMark } from '../hand-mark';
import { HandMarkButton } from './SaveHand';
import { encodeShared, sharedFromTable } from '../share';
import { Trick } from './TrickArea';
import { UpdateHint } from './UpdateHint';
import { TableRulesIntro } from './TableRules';
import { CardMark } from './CardMark';
import { PigCorner, PigFlash } from './PigPicture';
import { useTableNews } from '../a11y';
import { useSpeaking } from '../speech';
import { type StatsMode, trackGame, trackSession } from '../usage-stats';
import { abandonRound, logErfolge, noteHelp, useFoeWatch, useWatchLog } from '../erfolge-log';
import { logSession, partyIdOf } from '../year';
import { keepRecent } from '../recent-games';
import { NetNote } from './AwayBar';
import { GameSettings, levelByVote } from './GameSettings';
import { GearMenu, type MenuParts, MuteButton } from './HeaderTools';
import { TipBar, useTips } from './Tips';
import { AccountsContext } from '../table-accounts';
import { onLeaving } from '../net/leave-table';
import { FiguresContext, figureOf } from '../table-figures';

const Ceremony = lazyNamed(() => import('./Ceremony'), 'Ceremony');
const Settings = lazyNamed(() => import('./Settings'), 'Settings');

/** Besonderheiten am Tisch während des Tutorials. */
export interface TutorialTableOptions {
  /** Überschrift in der Kopfzeile, z. B. „Tutorial: Übungsspiel 1“. */
  title: string;
  /** Karten der Computer offen zeigen. */
  openCards: boolean;
  /** An- und Absagen erlauben. */
  allowAnnounce: boolean;
  /** Tipp-Kasten unter dem Stich. */
  hint: ReactNode;
  /** Karten-ID, die als Vorschlag hervorgehoben wird. */
  suggest: string | null;
  /** Nach der Abrechnung: Knopftext und was dann passiert. */
  endLabel: string;
  onGameEnd: () => void;
}

/** Besonderheiten beim Blatt des Tages: ein einzelnes Spiel, für alle gleich, also ohne Tipps und mit fester Spielstärke. */
export interface DailyTableOptions {
  /** Überschrift in der Kopfzeile. */
  title: string;
  /** Nach der Abrechnung: Knopftext und was dann passiert. */
  endLabel: string;
  onGameEnd: () => void;
  /** Schon ein gespeichertes Blatt: nicht noch einmal zum Speichern anbieten. */
  saved?: boolean;
  /** Tipps wie am eigenen Tisch erlauben (Übungsmodus). */
  tips?: boolean;
}

interface GameScreenProps {
  ctl: TableControl;
  prefs: Prefs;
  /** Von außen pausiert, z. B. weil die Einstellungen offen sind. */
  paused: boolean;
  /** Hinweise in der Kopfzeile neben der Rundenanzeige, z. B. wer zuschaut. */
  notes?: ReactNode;
  /** Zusätzliche Knöpfe, die in der Kopfzeile sichtbar bleiben. */
  tools: ReactNode;
  /** Rechts neben der eigenen Sitzanzeige (Name, Stiche, Partei), z. B. der Emoji-Knopf. */
  seatTools?: ReactNode;
  /** Einträge für das Zahnrad-Menü; die Einstellungen und „Ich möchte aufhören“ kommen hier dazu. */
  menu?: Omit<MenuParts, 'onSettings'>;
  /** „Dieses Spiel teilen“ im Zahnrad-Menü; am eigenen Tisch steckt es im Eintrag „Spiel teilen oder einfügen“. */
  shareInMenu?: boolean;
  /** Neue Runde einrichten (nach dem Rundenende). */
  onNewRound: () => void;
  /** Am eigenen Tisch: Knöpfe zu anderen Spielen und Spielarten, für die Abrechnung und das Rundenende. */
  elsewhere?: ReactNode;
  /** Am eigenen Tisch: Gerade wird nicht gespielt, statt des Tisches steht die Startansicht da. Die Kopfzeile bleibt. */
  resting?: boolean;
  tutorial?: TutorialTableOptions;
  /** Nur Zuschauer am Online-Tisch: Auswahl, wessen Karten offen liegen. */
  look?: ReactNode;
  daily?: DailyTableOptions;
  /** Art des Tisches für die Nutzungsstatistik (ohne Angabe: Tutorial oder gegen Computer). */
  statsMode?: StatsMode;
}

/** Der Spieltisch mit Kopfzeile, Hand, Stich, Gegnern, Punkten, Chat und den Dialogen eines Spiels. */
export function GameScreen({ ctl, prefs, paused: outerPaused, tools, seatTools, menu, shareInMenu = true, onNewRound, elsewhere, resting, tutorial, daily, statsMode, look, notes }: GameScreenProps) {
  const { table, error, setError, continueSession, blockUntil, vote, withdraw, toggleQuitRequest, quitNow, changeLevel } = ctl;
  // Online „kurz weg“: Ein Computer spielt gerade für einen selbst; bis „Ich bin zurück“ zieht man nicht selbst.
  const standIn = isStandingIn(table.session, table.next.seatPlayers[table.human] ?? -1);
  const act = standIn ? () => {} : ctl.act;
  // Allein mit Computern gibt es keine Abstimmung: Der Mensch entscheidet sofort. (Wer vertreten wird, sitzt an einem Online-Tisch.)
  const alone = humanCount(table.session) === 1 && !standIn;
  // Zuschauer am Online-Tisch: kein Teilnehmer, darf nichts auslösen.
  const spectator = isSpectator(table);
  const [quitAsk, setQuitAsk] = useState(false);
  // Als Mitspieler an einem Online-Tisch entscheidet der Gastgeber oder Server: auch allein über Wunsch und Abstimmung.
  const quitDirectly = alone && !ctl.remote;
  const onQuit = quitDirectly ? () => setQuitAsk(true) : toggleQuitRequest;
  // In der Abrechnung heißt „aufhören“ auch: Ich bin fertig mit diesem Spiel, weiter zur Abstimmung. Allein mit Computern
  // darf es nicht weitergehen: Sonst wäre schon das nächste Spiel gegeben, bevor man gewählt hat, wann Schluss ist.
  const onQuitAfterGame = () => {
    onQuit();
    if (!quitDirectly && !table.session.quitRequested?.[myPlayer(table)]) continueSession();
  };
  const [reportOpen, setReportOpen] = useState(false);
  const [peekSlot, setPeekSlot] = useState<HTMLElement | null>(null);
  const [statusSlot, setStatusSlot] = useState<HTMLElement | null>(null);
  const [draft, setDraft] = useState('');
  // Abrechnung, Endstand und Abstimmung verdecken den Chat am Tisch: Auf Wunsch steht er dort noch einmal.
  const dialogChat = prefs.reportChat && <DialogChat table={table} draft={draft} onDraft={setDraft} />;
  // Nach der letzten Karte bleibt der Stich einige Sekunden liegen, bevor die Abrechnung aufgeht.
  const finished = table.game.phase === 'finished';
  const [resultShown, setResultShown] = useState(finished);
  const figures = useContext(FiguresContext);
  // Rundenende, aber alle wollen weitere Runden: gleich weiter, ohne Siegerehrung und Endstand.
  const over = !!table.session.finished && !ctl.playingOn;
  const { plays: ceremony, end: endCeremony, possible: celebrates } = useCeremony(over, !tutorial && !daily && !table.session.replay && (table.session.games.some(isPlayed) || (!!table.game.result && table.game.result.scoring !== 'kein-spiel')));
  useWatchLog(table.session.games.length, spectator);
  useYearLog(ctl.table, !tutorial && !daily && !spectator, alone);
  useUsageStats(ctl.table, statsMode ?? (tutorial ? 'tutorial' : 'computer'), spectator);
  useEffect(() => {
    if (!finished) {
      setResultShown(false);
      return;
    }
    // In der Pause oder unter einem Dialog geht die Abrechnung noch nicht auf.
    if (outerPaused) return;
    const t = setTimeout(() => setResultShown(true), prefs.reportDelaySec * 1000);
    return () => clearTimeout(t);
  }, [finished, outerPaused, prefs.reportDelaySec, table.session.games.length]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  // Tutorial und Blatt des Tages zählen nicht in die Statistik.
  const onStats = tutorial || daily ? undefined : () => setStatsOpen(true);
  const updatePrefs = usePrefsUpdate();
  const paused = outerPaused || reportOpen || settingsOpen || statsOpen;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (blockUntil <= Date.now()) return;
    setNow(Date.now());
    const id = window.setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= blockUntil) window.clearInterval(id);
    }, 200);
    return () => window.clearInterval(id);
  }, [blockUntil]);
  const banner = useAnnounceBanner(table, prefs, !tutorial);
  const summary = useReservationSummary(table, !tutorial && prefs.notifyVisual);
  const canSeeReport =
    !tutorial && table.session.games.length > 0 && table.game.tricks.length === 0 && (table.game.currentTrick?.plays.length ?? 0) === 0 && table.game.phase !== 'finished';
  useEffect(() => {
    if (!canSeeReport) setReportOpen(false);
  }, [canSeeReport]);
  // Blatt vor der ersten Karte vormerken; gespeichert wird es nach dem Spiel.
  const canSave = !tutorial && !daily?.saved && !spectator;
  const handMark = useHandMark(table, canSave);
  const [markInfo, setMarkInfo] = useState<{ text: string } | null>(null);
  useEffect(() => {
    if (!markInfo) return;
    const id = setTimeout(() => setMarkInfo(null), 3500);
    return () => clearTimeout(id);
  }, [markInfo]);
  const nudge = useReminder(table, prefs, paused || !!tutorial || standIn);
  // Barrierefreiheit: Tischgeschehen für Bildschirmleser und Sprachausgabe.
  const news = useTableNews(table, prefs);
  const speaking = useSpeaking();
  const [peekHold, setPeekHold] = useState(false);
  const canHold = alone && !ctl.remote;
  useEffect(() => {
    if (canHold) ctl.setHold(peekHold || settingsOpen || statsOpen || (prefs.speech && prefs.speechWait && speaking));
  }, [canHold, peekHold, settingsOpen, statsOpen, speaking, prefs.speech, prefs.speechWait]);
  const handRef = useRef<HTMLDivElement>(null);
  // Tastenkürzel: T sagt den Stich an, W wiederholt die letzte Meldung, H springt in die Hand.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (paused || e.altKey || e.ctrlKey || e.metaKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      const k = e.key.toLowerCase();
      if (k === 't') news.summary();
      else if (k === 'w') news.repeat();
      else if (k === 'h') {
        const cards = [...(handRef.current?.querySelectorAll<HTMLButtonElement>('button.card') ?? [])];
        (cards.find((b) => b.classList.contains('playable')) ?? cards[0])?.focus();
      } else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  useVibration(table, prefs, paused || standIn);
  const [selected, setSelected] = useState<string[]>([]);
  const [lifted, setLifted] = useState<string | null>(null);
  useEffect(() => setLifted(null), [table.game]);
  useEffect(() => setSelected([]), [table.session, table.game.initialHands]);
  const g = table.game;
  const h = table.human;
  // Ab 5 am Tisch: Wer aussetzt, schaut zu und hat keinen Spielsitz (h ist dann -1).
  const watching = isWatching(table);
  // Spielt der Computer gerade für einen, ist man selbst nie am Zug (keine Karten zum Anklicken, keine Fragen).
  const actor = standIn && actorOf(g) === h ? null : actorOf(g);
  useTableSounds(
    {
      game: gameKeyOf(table),
      laid: g.tricks.reduce((n, t) => n + t.plays.length, g.currentTrick?.plays.length ?? 0),
      tricks: g.tricks.length,
      won: g.tricks.filter((t) => t.winner === h).length,
      mine: actor === h && g.phase !== 'finished',
      over: finished,
    },
    prefs.sounds,
  );
  const name = (s: number) => nameOf(table, s);

  const scheme = g.contract ? trumpScheme(g) : 'karo';
  const sorted = useMemo(
    () =>
      sortOwnHand(g.hands[h] ?? [], { solo: g.contract?.type === 'solo', scheme, order: prefs.normalOrder, promoted: g.schweine, sideSort: prefs.sideSort }),
    [g, h, scheme, prefs.normalOrder, prefs.sideSort],
  );
  // Von Hand umsortiert (per Ziehen): gilt bis zum nächsten Geben oder bis ein Solo die Trümpfe ändert.
  const gameKey = `${gameKeyOf(table)}|${g.contract?.type === 'solo' ? scheme : 'normal'}`;
  const [manual, setManual] = useState<{ key: string; ids: string[] } | null>(null);
  const hand = useMemo(() => {
    if (!manual || manual.key !== gameKey) return sorted;
    const byId = new Map(sorted.map((c) => [cardId(c), c]));
    const out = manual.ids.filter((id) => byId.has(id)).map((id) => byId.get(id)!);
    for (const c of sorted) if (!manual.ids.includes(cardId(c))) out.push(c);
    return out;
  }, [sorted, manual, gameKey]);
  const handIds = hand.map(cardId);
  const drag = useDragReorder(handIds, (ids) => setManual({ key: gameKey, ids }));
  // Falsch bedienen: nur an Tischen, die es erlauben, und nur, wenn man es für sich nicht gesperrt hat.
  const freePlay = revokeAllowedFor(g, h) && !prefs.revokeLock && !tutorial;
  const legal = useMemo(
    () => new Set(actor === h && g.phase === 'playing' ? (freePlay ? g.hands[h]! : legalPlays(g)).map(cardId) : []),
    [g, actor, h, freePlay],
  );
  // Tastatur: Die Hand ist ein Tab-Stopp (die zuletzt gewählte, sonst die erste spielbare Karte), Pfeile
  // wechseln die Karte. Mit der Einstellung „Tab springt jede Handkarte an“ ist jede Karte ein Tab-Stopp.
  const [tabCard, setTabCard] = useState<string | null>(null);
  const tabStop = tabCard && handIds.includes(tabCard) ? tabCard : (handIds.find((id) => legal.has(id)) ?? handIds[0]);
  const [accusing, setAccusing] = useState(false);
  const mayAccuse = !tutorial && !watching && !standIn && !table.session.replay && canAccuse(g, h);
  useEffect(() => {
    if (!mayAccuse) setAccusing(false);
  }, [mayAccuse]);
  const accusations = g.accusations ?? [];

  // Armut: Abgegeben wird automatisch (`autoGive`), nur wer mitnimmt, wählt die Karten für die Rückgabe aus.
  const selecting = actor === h && g.phase === 'armut-rueckgabe' && g.contract?.type === 'armut' ? g.contract.cardCount : 0;
  // „Überlappend“ ist „Zwei Reihen“ mit hochgezogener unterer Reihe: gleiche Regeln, eine Klasse mehr.
  const twoRows = prefs.handLayout === 'zwei' || prefs.handLayout === 'versetzt';
  const layoutClass = prefs.handLayout === 'versetzt' ? 'zwei versetzt' : prefs.handLayout;
  // Zurücknehmen nur gegen Computer (ein Mensch am Tisch), lokal und nicht im Tutorial.
  const canUndo = !tutorial && !ctl.remote && !!ctl.undo && alone && g.config.rules.undoAllowed && g.phase === 'playing' && !!g.currentTrick?.plays.some((p) => p.seat === h);
  // Online legt der Gastgeber fest, wer Tipps bekommt; gegen Computer gilt die eigene Einstellung.
  const online = !!ctl.remote || !alone;
  const tipsOn = daily && !daily.tips ? false : online ? (g.config.rules.tipsPlayers ?? []).includes(myPlayer(table)) : !!prefs.tips;
  // Online beim ersten Spiel: alle sehen zuerst die Regeln des Tisches.
  const [rulesSeen, setRulesSeen] = useState(false);
  const showRules = online && !spectator && !tutorial && !rulesSeen && table.session.games.length === 0 && !table.session.replay;
  const tips = useTips(table, prefs, tipsOn && !tutorial && actor === h && g.phase === 'playing', () => noteHelp(partyIdOf(table.session, g)));
  // Armut: die zurückgegebenen Karten kenntlich lassen (Einstellung `armutBack`), bis der Arme seine erste Karte legt.
  const returned = useMemo(() => {
    const c = g.contract;
    if (c?.type !== 'armut' || c.poor !== h) return new Set<string>();
    const played = g.tricks.some((t) => t.plays.some((p) => p.seat === h)) || (g.currentTrick?.plays.some((p) => p.seat === h) ?? false);
    if (played) return new Set<string>();
    const ret = [...g.actions].reverse().find((a) => a.type === 'armut-return');
    return new Set<string>(ret && ret.type === 'armut-return' ? ret.cards : []);
  }, [g, h]);
  const autoGive = actor === h && g.phase === 'armut-geben';
  // Ohne Trümpfe gibt es nichts zurückzugeben.
  const autoReturn = actor === h && g.phase === 'armut-rueckgabe' && selecting === 0;
  useEffect(() => {
    if (!autoGive && !autoReturn) return;
    const a = autoGive ? simpleBotAction(g, h) : { type: 'armut-return' as const, seat: h, cards: [] };
    if (a?.type === 'armut-give' || a?.type === 'armut-return') act(a);
  }, [autoGive, autoReturn]);

  const blocked = g.phase === 'playing' && now < blockUntil;
  const blockLeft = Math.ceil((blockUntil - now) / 1000);
  useAutoPlay({
    prefs,
    turn: `${gameKeyOf(table)}:${g.tricks.length}:${g.currentTrick?.plays.length ?? 0}`,
    legal: tutorial ? [] : [...legal],
    handSize: hand.length,
    paused: paused || blocked || peekHold || accusing || quitAsk || showRules,
    play: (card) => act({ type: 'play', seat: h, card }),
  });
  const onCard = (c: Card) => {
    if (drag.wasDrag()) return;
    const id = cardId(c);
    if (selecting) {
      setSelected(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
      return;
    }
    if (!legal.has(id) || blocked) return;
    // Mit Bestätigung: erster Tipp hebt die Karte an, zweiter legt sie.
    if (prefs.confirmPlay && !tutorial && lifted !== id) {
      setLifted(id);
      return;
    }
    setLifted(null);
    act({ type: 'play', seat: h, card: id });
  };

  const myParty = g.parties[h] ?? null;
  const announcements = !watching && !standIn && g.phase === 'playing' && (!tutorial || tutorial.allowAnnounce) ? legalAnnouncements(g, h) : [];
  // Gezählt wird jedes Spiel, auch ein Pflichtsolo: nur nach Schmeißen gibt derselbe Spieler neu, die Nummer bleibt.
  const dealWord = useDealWord();
  const plannedGames = totalDeals(table.session);
  const totalGames = dealsToPlay(table.session);
  // Während der Abstimmung ist das letzte Spiel schon verbucht, das nächste aber noch nicht gegeben.
  const gameNo = Math.min(Math.max(1, table.session.dealsDone + (table.pendingVote ? 0 : 1)), totalGames);
  const canQuit = !resting && !tutorial && !daily && !spectator && !table.session.finished && table.session.endAfterDeals == null && !atLastGame(table);
  const wantsQuit = table.session.quitRequested?.[myPlayer(table)] ?? false;

  // Erster Tipp eines Übungsspiels: in der Tischmitte, dort ist noch Platz.
  const hintInMiddle = !!tutorial?.hint && g.phase === 'playing' && g.tricks.length === 0 && (g.currentTrick?.plays.length ?? 0) === 0;
  const ask =
    g.phase === 'reservations' && actor === h ? (
      <Reservations table={table} onPick={(r) => act({ type: 'declare', seat: h, reservation: r })} />
    ) : g.phase === 'hochzeit-stich' && actor === h ? (
      <FindingChoice onPick={(finding) => act({ type: 'hochzeit-finding', seat: h, finding })} />
    ) : g.phase === 'armut-angebot' && actor === h && g.contract?.type === 'armut' ? (
        <div className="panel" role="dialog" aria-label="Armut mitnehmen?">
          <h2>Armut mitnehmen?</h2>
          <p>
            {name(g.contract.poor)} hat Armut und gibt {g.contract.cardCount} {g.contract.cardCount === 1 ? 'Karte' : 'Karten'} ab. Wer mitnimmt, spielt mit {name(g.contract.poor)} als Re und
            gibt {g.contract.cardCount} {g.contract.cardCount === 1 ? 'Karte' : 'Karten'} zurück.
          </p>
          <div className="row">
            <button className="primary" onClick={() => act({ type: 'armut-answer', seat: h, accept: true })}>
              Mitnehmen
            </button>
            <button onClick={() => act({ type: 'armut-answer', seat: h, accept: false })}>Ablehnen</button>
          </div>
        </div>
      ) : null;

  // Einer Fehlermeldung lässt sich das Spiel beilegen, sobald dieses Gerät alle Karten kennt. Festgehalten wird der Stand beim Öffnen.
  const feedbackGame = !tutorial && (!ctl.remote || g.phase === 'finished') ? () => encodeShared(sharedFromTable(table)) : undefined;

  const pickLevel = !tutorial && !daily && !ctl.remote && !levelByVote(ctl, alone) ? changeLevel : undefined;

  return (
    <>
    {showRules && <TableRulesIntro table={table} onClose={() => setRulesSeen(true)} />}
    <div className={`app ${prefs.tableLayout === 'kompakt' ? 'compact' : ''}`}>
      <header className="bar">
        <h1>Doppelkopf</h1>
        <div className="info">
          {resting ? null : tutorial || daily ? <span>{(tutorial ?? daily)!.title}</span> : <span>
            {table.session.replay
              ? 'Nachgespieltes Spiel'
              : table.session.finished
              ? `Beendet nach ${table.session.games.length} ${dealWord}${table.session.games.length === 1 ? '' : dealWord === 'Runde' ? 'n' : 'en'}`
              : `${dealWord} ${gameNo} von ${totalGames}${totalGames < plannedGames ? ` (statt ${plannedGames})` : ''}`}
          </span>}
          {table.next.rematch && <span>Revanche: gleiche Karten, jeder mit dem Blatt seines rechten Nachbarn</span>}
          {!tutorial && <UpdateHint />}
          {!tutorial && <SitOutInfo table={table} />}
          {notes}
          {revealedSchweine(g).length > 0 && <span>Schweine: {revealedSchweine(g).map((s) => `${name(s.holder)} (Karo ${s.rank === 'A' ? 'Ass' : s.rank === 'K' ? 'König' : s.rank})`).join(', ')}</span>}
        </div>
        <div className="tools">
          {tools}
          <MuteButton />
          <GearMenu
            gameCode={feedbackGame}
            {...menu}
            onStats={onStats}
            onSettings={() => setSettingsOpen(true)}
            help={
              <>
                {menu?.help}
                {!tutorial && !daily && shareInMenu && <ShareButton game={() => sharedFromTable(table)} label="Dieses Spiel teilen" />}
              </>
            }
            end={
              (canQuit || menu?.end) && (
                <>
                  {canQuit && (
                    <button aria-pressed={wantsQuit} className={wantsQuit ? 'quit on' : 'quit'} onClick={onQuit}>
                      {wantsQuit ? 'Aufhören gewünscht' : 'Ich möchte aufhören'}
                    </button>
                  )}
                  {menu?.end}
                </>
              )
            }
          />
        </div>
      </header>

      {resting ? <StartPage table={table.session.finished ? 'beendet' : 'offen'} menu={{ ...menu, onStats, onSettings: () => setSettingsOpen(true), gameCode: feedbackGame }} /> : <main className={`layout${tutorial && !g.config.rules.showLiveEyes ? ' tut' : ''}`}>
        <section className={`table${tutorial?.hint && !hintInMiddle ? ' with-hint' : ''}`} aria-label="Spieltisch">
          <AnnounceLog table={table} />
          <PigCorner table={table} />
          {banner && prefs.notifyVisual && (
            <div
              key={banner.key}
              // Liegt gerade eine Entscheidung offen (Vorbehalt, Armut), rückt die Einblendung nach oben, damit sie nichts verdeckt.
              // Eine Ansage bei offener Übersicht der Vorbehalte steht knapp darunter, längere Hinweise darüber.
              className={`banner ${banner.party} i${banner.intensity}${
                actor === h && g.phase !== 'playing' && g.phase !== 'finished' ? ' high' : !summary.open ? '' : banner.party === 're' || banner.party === 'kontra' ? ' low' : ' high'
              }`}
              aria-hidden="true"
            >
              {banner.pig && <PigFlash level={banner.pig} />}
              {banner.text}
            </div>
          )}
          {SEATS.filter((s) => s !== bottomSeat(table)).map((s) => (
            <Opponent key={s} table={table} seat={s} active={actor === s} open={tutorial?.openCards} onLevel={pickLevel} />
          ))}
          <Trick
            table={table}
            onPeek={canHold ? setPeekHold : undefined}
            peekSlot={peekSlot}
            statusSlot={statusSlot}
            notice={blocked ? `Nach der Ansage gesperrt: noch ${blockLeft} s` : null}
            info={markInfo?.text}
            highlight={prefs.highlightHighest}
            extra={
              canSeeReport ? (
                <button className="peek" onClick={() => setReportOpen(true)}>
                  Letztes Spiel ansehen
                </button>
              ) : null
            }
          >
            {ask || (summary.open && <ReservationSummary table={table} onClose={summary.close} />) || (hintInMiddle ? <div className="hint middle">{tutorial!.hint}</div> : null)}
          </Trick>
          {tutorial?.hint && !hintInMiddle && <div className="hint inline">{tutorial.hint}</div>}
          {watching ? (
            <Watching table={table} active={actor === bottomSeat(table)} onLevel={pickLevel} onSkip={canHold ? ctl.skipGame : undefined} skipping={ctl.skipping} tools={seatTools} look={look} />
          ) : (
          <div className={`me ${nudge ? 'nudge' : ''}`}>
            <div className="status-slot" ref={setStatusSlot} />
            <div className="me-head">
              <SeatInfo table={table} seat={h} active={actor === h} />
              {seatTools}
              {handMark.open && (
                <HandMarkButton
                  mark={handMark}
                  onToggle={() => {
                    handMark.toggle();
                    setMarkInfo({ text: handMark.marked ? 'Blatt nicht mehr vorgemerkt' : 'Blatt wird nach dem Spiel gespeichert' });
                  }}
                />
              )}
              {prefs.armutBack === 'zeile' && returned.size > 0 && (
                // Für die Sprachausgabe steht „aus der Armut zurück“ schon an jeder Karte der Hand.
                <div className="back-strip" aria-hidden="true">
                  <span>Zurückbekommen:</span>
                  {hand.filter((c) => returned.has(cardId(c))).map((c) => (
                    <img key={cardId(c)} src={cardSrc(c)} alt="" draggable={false} />
                  ))}
                </div>
              )}
            </div>
            {selecting > 0 && (
              <div className="selectbar">
                <span>
                  {`Gib ${selecting} Karten an ${name(g.contract?.type === 'armut' ? g.contract.poor : 0)} zurück${g.contract?.type === 'armut' && g.contract.cardCount === 4 ? ', mindestens einen Trumpf' : ''}.`}
                </span>
                <button
                  className="primary"
                  disabled={selected.length !== selecting}
                  onClick={() => {
                    act({ type: 'armut-return', seat: h, cards: selected });
                    setSelected([]);
                  }}
                >
                  {selected.length}/{selecting} zurückgeben
                </button>
              </div>
            )}
            {(mayAccuse && g.phase === 'playing') || (accusations.length > 0 && g.phase === 'playing') ? (
              <div className="tipbar">
                {mayAccuse && (
                  <button className="accuse-btn" onClick={() => setAccusing(true)}>
                    Falsch bedient!
                  </button>
                )}
                {accusations.map((a, i) => (
                  <span key={i} className="small accusations">
                    {accusationText(a, name)}
                  </span>
                ))}
              </div>
            ) : null}
            <div className={`handrow ${layoutClass}`}>
              {/* Alle Knöpfe zum Spiel in einer Reihe: So bleibt der Tisch niedrig und die Hand schiebt sich nicht über den Stich. */}
              <div className={`me-tools${g.phase === 'playing' ? ' playing' : ''}`}>
                <span className="peek-slot" ref={setPeekSlot} />
                {canUndo && (
                  <div className="tipbar">
                    <button onClick={() => (noteHelp(partyIdOf(table.session, g)), ctl.undo())}>↶ Karte zurücknehmen</button>
                  </div>
                )}
                <TipBar tips={tips} />
                {announcements.length > 0 && myParty && (
                  <AnnounceBar
                    mode={prefs.announceMode}
                    nextOnly={prefs.announceNextOnly}
                    levels={announcements}
                    party={myParty}
                    disabled={blocked && prefs.blockAnnounce}
                    onAnnounce={(l) => act({ type: 'announce', seat: h, level: l })}
                  />
                )}
              </div>
              <div
                className={`hands ${layoutClass}`}
                ref={handRef}
                role="group"
                aria-label={`Deine Hand, ${hand.length} ${hand.length === 1 ? 'Karte' : 'Karten'}${legal.size > 0 ? `, ${legal.size} spielbar` : ''}. Pfeiltasten wechseln die Karte, Eingabetaste legt sie.`}
                onKeyDown={(e) => {
                  const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
                  if (!keys.includes(e.key)) return;
                  const cards = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button.card')];
                  const i = cards.indexOf(document.activeElement as HTMLButtonElement);
                  if (i < 0) return;
                  e.preventDefault();
                  const n = cards.length;
                  const j = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (i - 1 + n) % n : (i + 1) % n;
                  cards[j]?.focus();
                }}
              >
                {(twoRows && hand.length > 6 ? [hand.slice(0, Math.ceil(hand.length / 2)), hand.slice(Math.ceil(hand.length / 2))] : [hand]).map((row, r) => (
                  <div key={r} className={`hand ${layoutClass}`} style={{ ['--n' as string]: row.length }}>
                    {row.map((c) => {
                      const id = cardId(c);
                      const back = returned.has(id);
                      const tab = back && prefs.armutBack === 'reiter';
                      const playable = legal.has(id);
                      const picked = selecting > 0 && selected.includes(id);
                      const dim = actor === h && g.phase === 'playing' && !playable;
                      const suggested = (tutorial?.suggest === id || tips.card === id) && playable;
                      return (
                        <button
                          key={id}
                          className={`card ${playable && !blocked ? 'playable' : ''} ${picked ? 'picked' : ''} ${dim ? 'dim' : ''} ${suggested ? 'suggest' : ''} ${lifted === id ? 'lifted' : ''} ${tab ? `returned ${actor === h ? '' : 'waiting'}` : ''}`}
                          {...drag.handlers(id)}
                          tabIndex={prefs.tabEachCard || id === tabStop ? 0 : -1}
                          onFocus={() => setTabCard(id)}
                          onClick={() => onCard(c)}
                          aria-disabled={!(playable || selecting > 0)}
                          aria-label={`${cardLabel(c)}${back ? ' (aus der Armut zurück)' : ''}${suggested ? ', Tipp' : ''}${picked ? ', ausgewählt' : ''}${lifted === id ? ', angehoben: noch einmal drücken zum Legen' : ''}`}
                        >
                          <img src={cardSrc(c)} alt="" draggable={false} />
                          <CardMark card={c} />
                          {tab && <span className="newtab" aria-hidden="true">neu</span>}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
          )}
          <div className="sr-only" aria-live="polite" aria-relevant="additions">
            {news.lines.map((l) => (
              <p key={l.id}>{l.text}</p>
            ))}
          </div>
          {error && (
            <div className="error" role="alert" onClick={() => setError(null)}>
              {error}
            </div>
          )}
        </section>

        <div className="sidecol">
          <Scores table={table} myParty={myParty} tutorial={!!tutorial}>
            {tutorial?.hint && !hintInMiddle && <div className="hint side">{tutorial.hint}</div>}
          </Scores>
          {!tutorial && <Chat table={table} draft={draft} onDraft={setDraft} />}
        </div>
      </main>}

      {!resting && g.phase === 'finished' && !resultShown && !table.pendingVote && (
        <button className="primary show-result" onClick={() => setResultShown(true)}>
          Abrechnung zeigen
        </button>
      )}
      {!resting && g.phase === 'finished' && resultShown && !table.session.finished && !table.pendingVote && (
        <Result
          table={table}
          onNext={spectator ? () => setResultShown(false) : ((tutorial ?? daily)?.onGameEnd ?? continueSession)}
          button={spectator ? 'Schließen' : ((tutorial ?? daily)?.endLabel ?? ctl.nextLabel)}
          endLabel={celebrates ? 'Zur Siegerehrung' : 'Zum Endstand'}
          onMore={tutorial || daily || spectator || !canAddCircle(table) ? undefined : () => ctl.more(1)}
          onToggleQuit={tutorial || daily || spectator ? undefined : onQuitAfterGame}
          onRematch={tutorial || daily || spectator || !rematchPossible(table) ? undefined : ctl.rematch}
          canSave={canSave}
          kept={handMark.kept}
          counts={!tutorial && !daily && !table.session.replay && !spectator}
          onAccuse={mayAccuse ? () => setAccusing(true) : undefined}
          chat={dialogChat}
          elsewhere={elsewhere && <AfterRoundButton onSettings={() => setSettingsOpen(true)}>{elsewhere}</AfterRoundButton>}
        />
      )}
      {quitAsk && !table.session.finished && table.session.endAfterDeals == null && (
        <QuitAlone
          table={table}
          onChoose={(c) => {
            setQuitAsk(false);
            quitNow(c);
          }}
          onCancel={() => setQuitAsk(false)}
        />
      )}
      {!resting && table.pendingVote && !table.session.finished && spectator && (
        <NetNote>Die Spieler stimmen ab, ob die Runde vorzeitig endet.</NetNote>
      )}
      {!resting && table.pendingVote && !table.session.finished && !spectator && (
        <QuitVote
          table={table}
          waiting={ctl.voteWaiting}
          onVote={vote}
          onWithdraw={withdraw}
          chat={dialogChat}
        />
      )}
      {!resting && ceremony && resultShown && (
        <Loading>
          <Ceremony
            players={table.session.players.map((_, p) => ({ name: playerName(table, p), total: table.session.totals[p]!, color: seriesStyle(p).color, figure: figureOf(table, p, figures) }))}
            headline={winnerLine(table.session.totals, myPlayer(table), (p) => playerName(table, p))}
            onDone={endCeremony}
          />
        </Loading>
      )}
      {!resting && over && resultShown && !ceremony && <Final table={table} chat={dialogChat} onRestart={onNewRound} onMore={table.session.replay || spectator ? undefined : ctl.more} below={<AfterRound onSettings={() => setSettingsOpen(true)}>{elsewhere}</AfterRound>} />}
      {reportOpen && canSeeReport && <LastReport table={table} onClose={() => setReportOpen(false)} />}
      {accusing && mayAccuse && (
        <AccuseDialog
          game={g}
          human={h}
          name={name}
          onClose={() => setAccusing(false)}
          onAccuse={(accused: Seat, suit: AccuseSuit) => {
            setAccusing(false);
            act({ type: 'accuse', seat: h, accused, suit });
          }}
        />
      )}
      {statsOpen && <StatsDialog s={table.session} me={myPlayer(table)} initial={resting ? 'alle' : 'runde'} onClose={() => setStatsOpen(false)} />}
      {settingsOpen && (
        <Loading>
          <Settings prefs={prefs} update={updatePrefs} game={<GameSettings ctl={ctl} alone={alone} levels={!tutorial && !daily} />} tipsBlocked={(online || (!!daily && !daily.tips)) && !tutorial && !tipsOn} onClose={() => setSettingsOpen(false)} />
        </Loading>
      )}
    </div>
    </>
  );
}

/** Hält jede Partie für Erfolge und Jahresrückblick fest: nach jedem Spiel und am Rundenende, lokal und online. */
function useYearLog(table: TableControl['table'], on: boolean, alone: boolean) {
  const s = table.session;
  const accounts = useContext(AccountsContext);
  useFoeWatch(table, table.me ?? 0, on && alone && !s.replay);
  // Weg vom Online-Tisch mitten in der Runde. Am eigenen Gerät endet sie erst mit einem neuen Spiel (App.tsx).
  const now = useRef(table);
  now.current = table;
  useEffect(() => (on ? onLeaving(() => abandonRound(now.current)) : undefined), [on]);
  const first = useRef(true);
  useEffect(() => {
    if (on) {
      // Erst die Erfolge: Beim allerersten Mal übernehmen sie den Rückblick, so wie er vor diesem Spiel war.
      logErfolge(s, table.me ?? 0, first.current, accounts);
      logSession(s, table.me ?? 0, first.current);
    }
    first.current = false;
  }, [s.games.length, s.finished, on]);
  // Das Spiel mit allen Karten für „Letzte Spiele“ im Profil, gleich nach dem letzten Stich. Ein „Falsch bedient!“ danach ändert es noch.
  const g = table.game;
  const done = on && g.phase === 'finished' && table.human >= 0 && !s.replay && g.result?.scoring !== 'kein-spiel';
  useEffect(() => {
    if (done) keepRecent(sharedFromTable(table), { party: partyIdOf(s, g), no: s.games.length + 1 });
  }, [done, g.initialHands, g.actions.length]);
}

/** Zählt beendete Spiele und Spielrunden für die Nutzungsstatistik, je einmal (nicht beim Laden eines Spielstands). */
function useUsageStats(table: TableControl['table'], mode: StatsMode, off = false) {
  const g = table.game;
  const key = String(gameKeyOf(table));
  const gameDone = g.phase === 'finished';
  const sessionDone = !!table.session.finished;
  const seen = useRef({ game: gameDone ? key : '', session: sessionDone });
  useEffect(() => {
    if (table.session.replay || off) return;
    if (gameDone && seen.current.game !== key) trackGame(mode, g.contract?.type);
    seen.current.game = gameDone ? key : '';
    if (sessionDone && !seen.current.session) trackSession(mode);
    seen.current.session = sessionDone;
  }, [key, gameDone, sessionDone, mode, g.contract, table.session.replay, off]);
}
