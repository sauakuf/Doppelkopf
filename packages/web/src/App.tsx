import { useEffect, useMemo, useState } from 'react';
import {
  type Card,
  SEATS,
  cardId,
  cardLabel,
  isTrump,
  legalAnnouncements,
  legalPlays,
  sortHand,
  totalDeals,
  trumpScheme,
} from '@doppelkopf/engine';
import { type Speed, actorOf, gameKeyOf, newTable, useTable } from './useTable';
import { usePrefs } from './prefs';
import { PrefsCtx } from './prefs-context';
import { sortByOrder } from './sort';
import { useDragReorder } from './drag';
import { cardSrc, contractLabel, nameOf } from './table-info';
import { useAnnounceBanner, useReminder } from './hooks';
import { AnnounceBar } from './components/AnnounceBar';
import { AnnounceLog } from './components/AnnounceLog';
import { Chat } from './components/Chat';
import { Reservations } from './components/Reservations';
import { Final, LastReport, Result } from './components/Results';
import { Scores } from './components/Scores';
import { Opponent, SeatInfo } from './components/Seats';
import { Settings } from './components/Settings';
import { Setup } from './components/Setup';
import { QuitVote } from './components/QuitVote';
import { loadTable } from './persist';
import { Trick } from './components/TrickArea';

export default function App() {
  const { prefs, update } = usePrefs();
  const [setupOpen, setSetupOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  // Solange ein Dialog offen ist, warten die Computer und es gibt keine Erinnerung.
  const paused = setupOpen || settingsOpen || reportOpen;
  const { table, act, error, setError, speed, setSpeed, continueSession, restart, blockUntil, vote, withdraw, toggleQuitRequest } = useTable(() => loadTable() ?? newTable('Du', 4), {
    blockMs: prefs.blockSeconds * 1000,
    paused,
  });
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
    table.session.games.length > 0 && table.game.tricks.length === 0 && (table.game.currentTrick?.plays.length ?? 0) === 0 && table.game.phase !== 'finished';
  useEffect(() => {
    if (!canSeeReport) setReportOpen(false);
  }, [canSeeReport]);
  const nudge = useReminder(table, prefs, paused);
  const [selected, setSelected] = useState<string[]>([]);
  const g = table.game;
  const h = table.human;
  const actor = actorOf(g);
  const name = (s: number) => nameOf(table, s);

  const scheme = g.contract ? trumpScheme(g) : 'karo';
  const sorted = useMemo(
    () => (g.contract?.type === 'solo' ? sortHand(g.hands[h]!, scheme, g.schweine) : sortByOrder(g.hands[h]!, prefs.normalOrder, g.schweine)),
    [g, h, scheme, prefs.normalOrder],
  );
  // Von Hand umsortiert (per Ziehen): gilt bis zum nächsten Geben.
  const gameKey = gameKeyOf(table);
  const [manual, setManual] = useState<{ key: number; ids: string[] } | null>(null);
  const hand = useMemo(() => {
    if (!manual || manual.key !== gameKey) return sorted;
    const byId = new Map(sorted.map((c) => [cardId(c), c]));
    const out = manual.ids.filter((id) => byId.has(id)).map((id) => byId.get(id)!);
    for (const c of sorted) if (!manual.ids.includes(cardId(c))) out.push(c);
    return out;
  }, [sorted, manual, gameKey]);
  const handIds = hand.map(cardId);
  const drag = useDragReorder(handIds, (ids) => setManual({ key: gameKey, ids }));
  const legal = useMemo(() => new Set(actor === h && g.phase === 'playing' ? legalPlays(g).map(cardId) : []), [g, actor, h]);

  const selecting =
    actor === h && (g.phase === 'armut-geben' || g.phase === 'armut-rueckgabe') ? (g.contract?.type === 'armut' ? g.contract.cardCount : 0) : 0;
  // Beim Abgeben der Armut sind alle Trümpfe Pflicht: vorauswählen.
  const sel = selecting && g.phase === 'armut-geben' && selected.length === 0
    ? hand.filter((c) => isTrump(c, 'karo')).map(cardId)
    : selected;

  const blocked = g.phase === 'playing' && now < blockUntil;
  const blockLeft = Math.ceil((blockUntil - now) / 1000);
  const onCard = (c: Card) => {
    if (drag.wasDrag()) return;
    const id = cardId(c);
    if (selecting) {
      setSelected(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
      return;
    }
    if (legal.has(id) && !blocked) act({ type: 'play', seat: h, card: id });
  };

  const myParty = g.parties[h] ?? null;
  const announcements = g.phase === 'playing' ? legalAnnouncements(g, h) : [];
  // Gezählt werden Gaben: nach Schmeißen gibt derselbe Spieler neu, die Nummer bleibt.
  const totalGames = table.session.endAfterDeals ?? totalDeals(table.session);
  const gameNo = Math.min(table.session.dealsDone + 1, totalGames);
  const wantsQuit = table.session.quitRequested?.[0] ?? false;

  const ask =
    g.phase === 'reservations' && actor === h ? (
      <Reservations table={table} onPick={(r) => act({ type: 'declare', seat: h, reservation: r })} />
    ) :    g.phase === 'armut-angebot' && actor === h && g.contract?.type === 'armut' ? (
        <div className="panel" role="dialog" aria-label="Armut mitnehmen?">
          <h2>Armut mitnehmen?</h2>
          <p>
            {name(g.contract.poor)} hat Armut und gibt {g.contract.cardCount} Karten ab. Wer mitnimmt, spielt mit {name(g.contract.poor)} als Re und
            gibt {g.contract.cardCount} Karten zurück.
          </p>
          <div className="row">
            <button className="primary" onClick={() => act({ type: 'armut-answer', seat: h, accept: true })}>
              Mitnehmen
            </button>
            <button onClick={() => act({ type: 'armut-answer', seat: h, accept: false })}>Ablehnen</button>
          </div>
        </div>
      ) : null;

  return (
    <PrefsCtx.Provider value={prefs}>
    <div className="app">
      <header className="bar">
        <h1>Doppelkopf</h1>
        <div className="info">
          <span>
            {table.session.finished
              ? `Runde beendet nach ${table.session.games.length} ${table.session.games.length === 1 ? 'Spiel' : 'Spielen'}`
              : `Spiel ${gameNo} von ${totalGames}${table.session.endAfterDeals != null ? ' (endet vorzeitig)' : ''}`}
          </span>
          <span className="contract">{contractLabel(g.contract, name)}</span>
          {g.schweine.length > 0 && <span>Schweine: {g.schweine.map((s) => `${name(s.holder)} (Karo ${s.rank === 'A' ? 'Ass' : s.rank === 'K' ? 'König' : s.rank})`).join(', ')}</span>}
        </div>
        <div className="tools">
          <label>
            <span className="lbl">Tempo </span>
            <select value={speed} onChange={(e) => setSpeed(e.target.value as Speed)}>
              <option value="langsam">langsam</option>
              <option value="normal">normal</option>
              <option value="schnell">schnell</option>
            </select>
          </label>
          <button onClick={() => setSettingsOpen(true)}>Einstellungen</button>
          {!table.session.finished && table.session.endAfterDeals == null && (
            <button aria-pressed={wantsQuit} className={wantsQuit ? 'quit on' : 'quit'} onClick={toggleQuitRequest}>
              {wantsQuit ? 'Aufhören gewünscht' : 'Ich möchte aufhören'}
            </button>
          )}
          <button className="ghost" onClick={() => setSetupOpen(true)}>
            Neue Runde
          </button>
        </div>
      </header>

      <main className="layout">
        <section className="table" aria-label="Spieltisch">
          <AnnounceLog table={table} />
          {banner && prefs.notifyVisual && (
            <div key={banner.key} className={`banner ${banner.party} i${banner.intensity}`} role="status">
              {banner.text}
            </div>
          )}
          {SEATS.filter((s) => s !== h).map((s) => (
            <Opponent key={s} table={table} seat={s} active={actor === s} />
          ))}
          <Trick
            table={table}
            highlight={prefs.highlightHighest}
            extra={
              canSeeReport ? (
                <button className="peek" onClick={() => setReportOpen(true)}>
                  Letztes Spiel ansehen
                </button>
              ) : null
            }
          >
            {ask}
          </Trick>
          <div className={`me ${nudge ? 'nudge' : ''}`}>
            <SeatInfo table={table} seat={h} active={actor === h} />
            {announcements.length > 0 && myParty && (
              <AnnounceBar
                mode={prefs.announceMode}
                levels={announcements}
                party={myParty}
                onAnnounce={(l) => act({ type: 'announce', seat: h, level: l })}
              />
            )}
            {selecting > 0 && (
              <div className="selectbar">
                <span>
                  {g.phase === 'armut-geben'
                    ? `Armut: Wähle ${selecting} Karten zum Abgeben, alle Trümpfe müssen dabei sein.`
                    : `Gib ${selecting} ${g.contract?.type === 'armut' && g.contract.cardCount === 4 ? 'Trümpfe' : 'Karten'} an ${name(g.contract?.type === 'armut' ? g.contract.poor : 0)} zurück.`}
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
            {blocked && <p className="blocked">Nach der Ansage gesperrt: noch {blockLeft} s</p>}
            <div className="hand" style={{ ['--n' as string]: hand.length }}>
              {hand.map((c) => {
                const id = cardId(c);
                const playable = legal.has(id);
                const picked = selecting > 0 && sel.includes(id);
                const dim = actor === h && g.phase === 'playing' && !playable;
                return (
                  <button
                    key={id}
                    className={`card ${playable && !blocked ? 'playable' : ''} ${picked ? 'picked' : ''} ${dim ? 'dim' : ''}`}
                    {...drag.handlers(id)}
                    onClick={() => onCard(c)}
                    aria-disabled={!(playable || selecting > 0)}
                    aria-label={cardLabel(c)}
                  >
                    <img src={cardSrc(c)} alt="" draggable={false} />
                  </button>
                );
              })}
            </div>
          </div>
          {error && (
            <div className="error" role="alert" onClick={() => setError(null)}>
              {error}
            </div>
          )}
        </section>

        <div className="sidecol">
          <Scores table={table} myParty={myParty} />
          <Chat table={table} />
        </div>
      </main>

      {g.phase === 'finished' && !table.session.finished && !table.pendingVote && <Result table={table} onNext={continueSession} />}
      {table.pendingVote && !table.session.finished && (
        <QuitVote
          table={table}
          onVote={vote}
          onWithdraw={withdraw}
        />
      )}
      {table.session.finished && <Final table={table} onRestart={() => setSetupOpen(true)} />}
      {reportOpen && canSeeReport && <LastReport table={table} onClose={() => setReportOpen(false)} />}
      {settingsOpen && <Settings prefs={prefs} update={update} onClose={() => setSettingsOpen(false)} />}
      {setupOpen && (
        <Setup
          onCancel={() => setSetupOpen(false)}
          onStart={(n, r) => {
            restart(n, r);
            setSelected([]);
            setSetupOpen(false);
          }}
        />
      )}
    </div>
    </PrefsCtx.Provider>
  );
}
