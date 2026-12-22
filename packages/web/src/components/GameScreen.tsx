import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  type Card,
  type GameAction,
  SEATS,
  cardId,
  cardLabel,
  isTrump,
  legalAnnouncements,
  legalPlays,
  humanCount,
  BOT_LEVELS,
  type BotLevel,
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
import { isSpectator } from '../table-logic';
import { type Speed, type TableControl, actorOf, gameKeyOf, isWatching, levelTargets, nextLevelOf } from '../useTable';
import { computeBotAction } from '../bot-client';
import { SpeakerIcon } from './SpeakerIcon';
import { announcementLabel } from '../labels';
import { type Prefs } from '../prefs';
import { usePrefsUpdate } from '../prefs-context';
import { Loading, lazyNamed } from '../lazy';

const Settings = lazyNamed(() => import('./Settings'), 'Settings');
import { sortOwnHand } from '../sort';
import { useDragReorder } from '../drag';
import { bottomSeat, cardSrc, myPlayer, nameOf } from '../table-info';
import { revealedSchweine, useAnnounceBanner, useReminder, useVibration } from '../hooks';
import { isMuted, setMuted } from '../notify';
import { AnnounceBar } from './AnnounceBar';
import { AnnounceLog } from './AnnounceLog';
import { Chat } from './Chat';
import { Reservations } from './Reservations';
import { Final, LastReport, Result } from './Results';
import { Scores } from './Scores';
import { Opponent, SeatInfo, SitOutInfo, Watching } from './Seats';
import { QuitAlone, QuitVote } from './QuitVote';
import { LEVEL_LABEL } from './Setup';
import { ShareButton } from './Share';
import { sharedFromTable } from '../share';
import { Trick } from './TrickArea';
import { UpdateHint } from './UpdateHint';
import { TableRulesIntro } from './TableRules';
import { CardMark } from './CardMark';
import { useTableNews } from '../a11y';
import { useSpeaking } from '../speech';
import { type StatsMode, trackGame, trackSession } from '../usage-stats';
import { GearIcon } from './icons';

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
  /** Einträge für das Zahnrad-Menü unter „Einstellungen“ (Neue Runde, Online spielen …). */
  menu?: ReactNode;
  /** „Dieses Spiel teilen“ im Zahnrad-Menü; am eigenen Tisch steckt es im Eintrag „Spiel teilen oder einfügen“. */
  shareInMenu?: boolean;
  /** Neue Runde einrichten (nach dem Rundenende). */
  onNewRound: () => void;
  tutorial?: TutorialTableOptions;
  /** Nur Zuschauer am Online-Tisch: Auswahl, wessen Karten offen liegen. */
  look?: ReactNode;
  daily?: DailyTableOptions;
  /** Art des Tisches für die Nutzungsstatistik (ohne Angabe: Tutorial oder gegen Computer). */
  statsMode?: StatsMode;
}

/** Der Spieltisch mit Kopfzeile, Hand, Stich, Gegnern, Punkten, Chat und den Dialogen eines Spiels. */
export function GameScreen({ ctl, prefs, paused: outerPaused, tools, seatTools, menu, shareInMenu = true, onNewRound, tutorial, daily, statsMode, look, notes }: GameScreenProps) {
  const { table, error, setError, speed, setSpeed, continueSession, blockUntil, vote, withdraw, toggleQuitRequest, quitNow, changeLevel } = ctl;
  // Online „kurz weg“: Ein Computer spielt gerade für einen selbst; bis „Ich bin zurück“ zieht man nicht selbst.
  const standIn = isStandingIn(table.session, table.next.seatPlayers[table.human] ?? -1);
  const act = standIn ? () => {} : ctl.act;
  // Allein mit Computern gibt es keine Abstimmung: Der Mensch entscheidet sofort. (Wer vertreten wird, sitzt an einem Online-Tisch.)
  const alone = humanCount(table.session) === 1 && !standIn;
  // Zuschauer am Online-Tisch: kein Teilnehmer, darf nichts auslösen.
  const spectator = isSpectator(table);
  const [quitAsk, setQuitAsk] = useState(false);
  const onQuit = alone ? () => setQuitAsk(true) : toggleQuitRequest;
  const [reportOpen, setReportOpen] = useState(false);
  // Nach der letzten Karte bleibt der Stich einige Sekunden liegen, bevor die Abrechnung aufgeht.
  const finished = table.game.phase === 'finished';
  const [resultShown, setResultShown] = useState(finished);
  useUsageStats(ctl.table, statsMode ?? (tutorial ? 'tutorial' : 'computer'), spectator);
  useEffect(() => {
    if (!finished) {
      setResultShown(false);
      return;
    }
    const t = setTimeout(() => setResultShown(true), prefs.reportDelaySec * 1000);
    return () => clearTimeout(t);
  }, [finished, prefs.reportDelaySec, table.session.games.length]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const updatePrefs = usePrefsUpdate();
  const paused = outerPaused || reportOpen || settingsOpen;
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
  const banner = useAnnounceBanner(table, prefs);
  const canSeeReport =
    !tutorial && table.session.games.length > 0 && table.game.tricks.length === 0 && (table.game.currentTrick?.plays.length ?? 0) === 0 && table.game.phase !== 'finished';
  useEffect(() => {
    if (!canSeeReport) setReportOpen(false);
  }, [canSeeReport]);
  const nudge = useReminder(table, prefs, paused || !!tutorial || standIn);
  // Barrierefreiheit: Tischgeschehen für Bildschirmleser und Sprachausgabe.
  const news = useTableNews(table, prefs);
  const speaking = useSpeaking();
  const [peekHold, setPeekHold] = useState(false);
  const canHold = alone && !ctl.remote;
  useEffect(() => {
    if (canHold) ctl.setHold(peekHold || settingsOpen || (prefs.speech && prefs.speechWait && speaking));
  }, [canHold, peekHold, settingsOpen, speaking, prefs.speech, prefs.speechWait]);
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

  const selecting =
    actor === h && (g.phase === 'armut-geben' || g.phase === 'armut-rueckgabe') ? (g.contract?.type === 'armut' ? g.contract.cardCount : 0) : 0;
  // Beim Abgeben der Armut sind alle Trümpfe Pflicht: vorauswählen.
  const sel = selecting && g.phase === 'armut-geben' && selected.length === 0
    ? hand.filter((c) => isTrump(c, 'karo')).map(cardId)
    : selected;

  // Armut (till): Die Trümpfe gehen automatisch weiter. Nur wenn es weniger sind als abzugeben,
  // wählt man die übrigen Karten selbst.
  // Nur wer mitnimmt, wählt Karten aus. Fehlen Trümpfe zum Auffüllen, gehen die kleinsten Fehlkarten mit.
  // „Überlappend“ ist „Zwei Reihen“ mit hochgezogener unterer Reihe: gleiche Regeln, eine Klasse mehr.
  const twoRows = prefs.handLayout === 'zwei' || prefs.handLayout === 'versetzt';
  const layoutClass = prefs.handLayout === 'versetzt' ? 'zwei versetzt' : prefs.handLayout;
  // Zurücknehmen nur gegen Computer (ein Mensch am Tisch), lokal und nicht im Tutorial.
  const canUndo = !tutorial && !ctl.remote && !!ctl.undo && alone && g.config.rules.undoAllowed && g.phase === 'playing' && !!g.currentTrick?.plays.some((p) => p.seat === h);
  // Tipp (Einstellung „Tipp-Knopf“): Was würde „Profi“ (oder „Schwer“, Einstellung) hier tun? Einmal auf Knopfdruck oder dauerhaft.
  const [hint, setHint] = useState<{ key: string; action: GameAction | null; done?: boolean } | null>(null);
  const [hintAlways, setHintAlways] = useState(false);
  // Online legt der Gastgeber fest, wer Tipps bekommt; gegen Computer gilt die eigene Einstellung.
  const online = !!ctl.remote || !alone;
  const tipsOn = daily ? false : online ? (g.config.rules.tipsPlayers ?? []).includes(myPlayer(table)) : !!prefs.tips;
  // Online beim ersten Spiel: alle sehen zuerst die Regeln des Tisches.
  const [rulesSeen, setRulesSeen] = useState(false);
  const showRules = online && !spectator && !tutorial && !rulesSeen && table.session.games.length === 0 && !table.session.replay;
  const hintTurn = tipsOn && !tutorial && actor === h && g.phase === 'playing';
  // Der Tisch erlaubt Tipps, die eigene Einstellung „Tipp-Knopf“ ist aber aus: Der Knopf bleibt, erklärt das aber nur.
  const tipsOff = tipsOn && !prefs.tips;
  const [tipsOffAsked, setTipsOffAsked] = useState(false);
  const hintKey = `${gameKeyOf(table)}:${g.actions.length}`;
  const askHint = () => {
    const k = hintKey;
    setHint({ key: k, action: null });
    void computeBotAction(g, h, prefs.tipsProfi ? 'profi' : 'schwer')
      .catch(() => null)
      .then((a) => setHint((x) => (x?.key === k ? { key: k, action: a, done: true } : x)));
  };
  useEffect(() => {
    if (hintAlways && hintTurn && !tipsOff && hint?.key !== hintKey) askHint();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hintAlways, hintTurn, tipsOff, hintKey]);
  const hintNow = hintTurn && !tipsOff && hint?.key === hintKey ? hint : null;
  const hintCard = hintNow?.action?.type === 'play' ? hintNow.action.card : null;
  const hintText = !hintNow
    ? null
    : !hintNow.action
      ? hintNow.done
        ? 'Kein Tipp verfügbar'
        : 'Tipp wird gerechnet …'
      : hintNow.action.type === 'announce'
        ? `Tipp: ${announcementLabel(hintNow.action.level, g.parties[h] ?? 're')} ansagen`
        : hintNow.action.type === 'play'
          ? `Tipp: ${cardLabel(hand.find((c) => cardId(c) === (hintNow.action as { card: string }).card) ?? hand[0]!)}`
          : null;
  // Armut: die zurückgegebenen Karten eingerahmt lassen, bis der Arme seine erste Karte legt.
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
  const onCard = (c: Card) => {
    if (drag.wasDrag()) return;
    const id = cardId(c);
    if (selecting) {
      setSelected(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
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
  const totalGames = table.session.endAfterDeals ?? totalDeals(table.session);
  const gameNo = Math.min(table.session.dealsDone + 1, totalGames);
  const wantsQuit = table.session.quitRequested?.[myPlayer(table)] ?? false;

  // Erster Tipp eines Übungsspiels: in der Tischmitte, dort ist noch Platz.
  const hintInMiddle = !!tutorial?.hint && g.phase === 'playing' && g.tricks.length === 0 && (g.currentTrick?.plays.length ?? 0) === 0;
  const ask =
    g.phase === 'reservations' && actor === h ? (
      <Reservations table={table} onPick={(r) => act({ type: 'declare', seat: h, reservation: r })} />
    ) :    g.phase === 'armut-angebot' && actor === h && g.contract?.type === 'armut' ? (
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

  // Online mit anderen Menschen: Die Spielstärke ändert sich nur per Abstimmung (alle verbundenen Menschen dafür).
  const byVote = !!ctl.proposeLevel && (ctl.remote || !alone);
  const bots = levelTargets(table);
  // Allein gegen Computer: Die neue Stärke wird vorgemerkt und gilt ab dem nächsten Geben.
  const setLevel = (target: number, level: BotLevel) => (byVote ? ctl.proposeLevel!(target, level) : changeLevel(target, level));
  const shownLevel = (i: number): BotLevel => (byVote ? (table.session.players[i]!.level ?? 'mittel') : nextLevelOf(table, i));
  const levelPending = !byVote && bots.some((i) => table.pendingLevels?.[i] !== undefined);
  const botLevels = new Set(bots.map(shownLevel));
  const sameLevel = botLevels.size === 1 ? [...botLevels][0]! : null;
  const pickLevel = !tutorial && !daily && !byVote && !ctl.remote ? changeLevel : undefined;
  const gameSettings = (
    <>
      <label className="field">
        Tempo
        <select value={speed} onChange={(e) => setSpeed(e.target.value as Speed)}>
          <option value="langsam">langsam</option>
          <option value="normal">normal</option>
          <option value="schnell">schnell</option>
        </select>
      </label>
      {!tutorial && !daily && (byVote || !ctl.remote) && bots.length > 0 && (
        <>
          <label className="field">
            Spielstärke {bots.length > 1 ? '(alle Computer)' : `(${table.session.players[bots[0]!]!.name})`}
            <select
              value={sameLevel ?? ''}
              onChange={(e) => e.target.value && setLevel(bots.length > 1 ? -1 : bots[0]!, e.target.value as BotLevel)}
            >
              {sameLevel === null && <option value="">gemischt</option>}
              {BOT_LEVELS.map((b) => (
                <option key={b} value={b}>
                  {LEVEL_LABEL[b]}
                </option>
              ))}
            </select>
          </label>
          {bots.length > 1 && (
            <details className="levels-each" open={sameLevel === null}>
              <summary>Einzeln einstellen</summary>
              {bots.map((i) => (
                <label key={i} className="field">
                  {table.session.players[i]!.name}
                  <select value={shownLevel(i)} onChange={(e) => setLevel(i, e.target.value as BotLevel)}>
                    {BOT_LEVELS.map((b) => (
                      <option key={b} value={b}>
                        {LEVEL_LABEL[b]}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </details>
          )}
          {!byVote && (
            <p className="field-note">
              {levelPending ? 'Die neue Spielstärke gilt ab dem nächsten Geben; dieses Spiel läuft noch mit der bisherigen.' : 'Eine Änderung gilt ab dem nächsten Geben. Auch über die Stärke neben dem Namen am Tisch.'}
            </p>
          )}
          {byVote && (
            <p className="field-note">
              {ctl.levelVote ? 'Eine Abstimmung über die Spielstärke läuft gerade.' : 'Am Online-Tisch wird abgestimmt: Die neue Spielstärke gilt, sobald alle verbundenen Mitspieler zustimmen.'}
            </p>
          )}
        </>
      )}
    </>
  );

  return (

    <>
    {showRules && <TableRulesIntro table={table} onClose={() => setRulesSeen(true)} />}
    <div className={`app ${prefs.tableLayout === "kompakt" ? "compact" : ""}`}>
      <header className="bar">
        <h1>Doppelkopf</h1>
        <div className="info">
          {tutorial || daily ? <span>{(tutorial ?? daily)!.title}</span> : <span>
            {table.session.replay
              ? 'Nachgespieltes Spiel'
              : table.session.finished
              ? `Runde beendet nach ${table.session.games.length} ${table.session.games.length === 1 ? 'Spiel' : 'Spielen'}`
              : `Spiel ${gameNo} von ${totalGames}${table.session.endAfterDeals != null ? ' (endet vorzeitig)' : ''}`}
          </span>}
          {!tutorial && <UpdateHint />}
          {!tutorial && <SitOutInfo table={table} />}
          {notes}
          {revealedSchweine(g).length > 0 && <span>Schweine: {revealedSchweine(g).map((s) => `${name(s.holder)} (Karo ${s.rank === 'A' ? 'Ass' : s.rank === 'K' ? 'König' : s.rank})`).join(', ')}</span>}
        </div>
        <div className="tools">
          {tools}
          <MuteButton />
          <GearMenu>
            <button className="primary menu-settings" onClick={() => setSettingsOpen(true)}>
              Einstellungen
            </button>
            {menu}
            {!tutorial && !daily && shareInMenu && <ShareButton game={() => sharedFromTable(table)} label="Dieses Spiel teilen" />}
            {!tutorial && !daily && !spectator && !table.session.finished && table.session.endAfterDeals == null && (
              <>
                <hr />
                <button aria-pressed={wantsQuit} className={wantsQuit ? 'quit on' : 'quit'} onClick={onQuit}>
                  {wantsQuit ? 'Aufhören gewünscht' : 'Ich möchte aufhören'}
                </button>
              </>
            )}
          </GearMenu>
        </div>
      </header>

      <main className={`layout${tutorial && !g.config.rules.showLiveEyes ? ' tut' : ''}`}>
        <section className={`table${tutorial?.hint && !hintInMiddle ? ' with-hint' : ''}`} aria-label="Spieltisch">
          <AnnounceLog table={table} />
          {banner && prefs.notifyVisual && (
            <div
              key={banner.key}
              // Liegt gerade eine Entscheidung offen (Vorbehalt, Armut), rückt die Einblendung nach oben, damit sie nichts verdeckt.
              className={`banner ${banner.party} i${banner.intensity}${actor === h && g.phase !== 'playing' && g.phase !== 'finished' ? ' high' : ''}`}
              aria-hidden="true"
            >
              {banner.text}
            </div>
          )}
          {SEATS.filter((s) => s !== bottomSeat(table)).map((s) => (
            <Opponent key={s} table={table} seat={s} active={actor === s} open={tutorial?.openCards} onLevel={pickLevel} />
          ))}
          <Trick
            table={table}
            onPeek={canHold ? setPeekHold : undefined}
            highlight={prefs.highlightHighest}
            extra={
              canSeeReport ? (
                <button className="peek" onClick={() => setReportOpen(true)}>
                  Letztes Spiel ansehen
                </button>
              ) : null
            }
          >
            {ask || (hintInMiddle ? <div className="hint middle">{tutorial!.hint}</div> : null)}
          </Trick>
          {tutorial?.hint && !hintInMiddle && <div className="hint inline">{tutorial.hint}</div>}
          {watching ? (
            <Watching table={table} active={actor === bottomSeat(table)} onLevel={pickLevel} onSkip={canHold ? ctl.skipGame : undefined} skipping={ctl.skipping} tools={seatTools} look={look} />
          ) : (
          <div className={`me ${nudge ? 'nudge' : ''}`}>
            <div className="me-head">
              <SeatInfo table={table} seat={h} active={actor === h} />
              {seatTools}
            </div>
            {selecting > 0 && !autoGive && (
              <div className="selectbar">
                <span>
                  {`Gib ${selecting} Karten an ${name(g.contract?.type === 'armut' ? g.contract.poor : 0)} zurück${g.contract?.type === 'armut' && g.contract.cardCount === 4 ? ', mindestens einen Trumpf' : ''}.`}
                </span>
                <button
                  className="primary"
                  disabled={sel.length !== selecting}
                  onClick={() => {
                    act(g.phase === 'armut-geben' ? { type: 'armut-give', seat: h, cards: sel } : { type: 'armut-return', seat: h, cards: sel });
                    setSelected([]);
                  }}
                >
                  {sel.length}/{selecting} {g.phase === 'armut-geben' ? 'abgeben' : 'zurückgeben'}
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
            {canUndo && (
              <div className="tipbar">
                <button onClick={ctl.undo}>↶ Karte zurücknehmen</button>
              </div>
            )}
            {hintTurn && (
              <div className="tipbar">
                {tipsOff ? (
                  <>
                    <button aria-expanded={tipsOffAsked} onClick={() => setTipsOffAsked(!tipsOffAsked)}>💡 Tipp</button>
                    {tipsOffAsked && (
                      <>
                        <span className="small" role="status">Tipps sind in deinen Einstellungen ausgeschaltet.</span>
                        <button
                          onClick={() => {
                            setTipsOffAsked(false);
                            updatePrefs({ tips: true });
                          }}
                        >
                          Einschalten
                        </button>
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <button onClick={askHint}>💡 Tipp</button>
                    <button className={hintAlways ? 'on' : undefined} aria-pressed={hintAlways} onClick={() => setHintAlways(!hintAlways)} title="Tipps dauerhaft zeigen">
                      {hintAlways ? 'Immer an' : 'Immer'}
                    </button>
                    {hintText && <span className="small">{hintText}</span>}
                  </>
                )}
              </div>
            )}
            {blocked && <p className="blocked">Nach der Ansage gesperrt: noch {blockLeft} s</p>}
            <div className={`handrow ${layoutClass}`}>
              {announcements.length > 0 && myParty && (
                <AnnounceBar
                  mode={prefs.announceMode}
                  nextOnly={prefs.announceNextOnly}
                  levels={announcements}
                  party={myParty}
                  onAnnounce={(l) => act({ type: 'announce', seat: h, level: l })}
                />
              )}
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
                const playable = legal.has(id);
                const picked = selecting > 0 && sel.includes(id);
                const dim = actor === h && g.phase === 'playing' && !playable;
                const suggested = (tutorial?.suggest === id || hintCard === id) && playable;
                return (
                  <button
                    key={id}
                    className={`card ${playable && !blocked ? 'playable' : ''} ${picked ? 'picked' : ''} ${dim ? 'dim' : ''} ${suggested ? 'suggest' : ''} ${lifted === id ? 'lifted' : ''} ${back ? 'returned' : ''}`}
                    {...drag.handlers(id)}
                    tabIndex={prefs.tabEachCard || id === tabStop ? 0 : -1}
                    onFocus={() => setTabCard(id)}
                    onClick={() => onCard(c)}
                    aria-disabled={!(playable || selecting > 0)}
                    aria-label={`${cardLabel(c)}${back ? ' (aus der Armut zurück)' : ''}${suggested ? ', Tipp' : ''}${picked ? ', ausgewählt' : ''}${lifted === id ? ', angehoben: noch einmal drücken zum Legen' : ''}`}
                  >
                    <img src={cardSrc(c)} alt="" draggable={false} />
                    <CardMark card={c} />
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
          {!tutorial && <Chat table={table} />}
        </div>
      </main>

      {g.phase === 'finished' && !resultShown && !table.pendingVote && (
        <button className="primary show-result" onClick={() => setResultShown(true)}>
          Abrechnung zeigen
        </button>
      )}
      {g.phase === 'finished' && resultShown && !table.session.finished && !table.pendingVote && (
        <Result
          table={table}
          onNext={spectator ? () => setResultShown(false) : ((tutorial ?? daily)?.onGameEnd ?? continueSession)}
          button={spectator ? 'Schließen' : ((tutorial ?? daily)?.endLabel ?? ctl.nextLabel)}
          onToggleQuit={tutorial || daily || spectator ? undefined : onQuit}
          onAccuse={mayAccuse ? () => setAccusing(true) : undefined}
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
      {table.pendingVote && !table.session.finished && spectator && (
        <div className="net-note" role="status">
          Die Spieler stimmen ab, ob die Runde vorzeitig endet.
        </div>
      )}
      {table.pendingVote && !table.session.finished && !spectator && (
        <QuitVote
          table={table}
          waiting={ctl.voteWaiting}
          onVote={vote}
          onWithdraw={withdraw}
        />
      )}
      {table.session.finished && resultShown && <Final table={table} onRestart={onNewRound} onMore={table.session.replay || spectator ? undefined : ctl.more} />}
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
      {settingsOpen && (
        <Loading>
          <Settings prefs={prefs} update={updatePrefs} game={gameSettings} tipsBlocked={(online || !!daily) && !tutorial && !tipsOn} onClose={() => setSettingsOpen(false)} />
        </Loading>
      )}
    </div>
    </>
  );
}

/** Ton schnell aus- und wieder einschalten (Ansagen, Erinnerungen), ohne die Einstellungen zu ändern. */
function MuteButton() {
  const [on, setOn] = useState(isMuted);
  return (
    <button
      className={`mute${on ? ' on' : ''}`}
      aria-pressed={on}
      aria-label={on ? 'Ton einschalten' : 'Ton stummschalten'}
      title={on ? 'Ton ist aus. Klicken zum Einschalten.' : 'Ton stummschalten'}
      onClick={() => {
        setMuted(!on);
        setOn(!on);
      }}
    >
      <SpeakerIcon muted={on} />
    </button>
  );
}

/** Zahnrad in der Kopfzeile: oben „Einstellungen“, darunter seltene Aktionen (Neue Runde, Online, Teilen …). */
export function GearMenu({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      if (ref.current?.open && !ref.current.contains(e.target as Node)) ref.current.open = false;
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);
  return (
    <details className="gear" ref={ref}>
      <summary aria-label="Menü und Einstellungen" title="Menü und Einstellungen">
        <GearIcon />
      </summary>
      <div
        className="gear-pop"
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('button') && ref.current) ref.current.open = false;
        }}
      >
        {children}
      </div>
    </details>
  );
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
