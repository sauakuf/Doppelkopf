import { Fragment, useContext, useMemo, useState } from 'react';
import {
  type Contract,
  type Seat,
  type GameState,
  type GameResult,
  type Party,
  type Trick as TrickData,
  SEATS,
  cardLabel,
  goalEyes,
  parseCardId,
  replayReport,
  dealsToFullRound,
} from '@doppelkopf/engine';
import { type Table } from '../useTable';
import { isChatting } from './Chat';
import { useBroad } from '../hooks';
import { atLastGame, isSpectator } from '../table-logic';
import { bonnLabel, itemLabel, partyLabel } from '../labels';
import { contractLabel, dealInfo, myPlayer, nameOf, playerName } from '../table-info';
import { Dialog } from './Dialog';
import { NeueErfolgeButton } from './ErfolgeButton';
import { PlayOn } from './PlayOn';
import { DoneButton } from './StartPage';
import { AtTurnier, useDealWord } from './TurnierContext';
import { ChoiceLine, Replay, ReviewLine, tipStep } from './Replay';
import { ServerUsage } from './ServerUsage';
import { StatsDialog } from './Scores';
import { computeReview } from '../bot-client';
import { type GameReview } from '../review';
import { DownloadButton, ShareButton, TextShareButton, canShareFiles, shareFile } from './Share';
import { roundReportCsv, roundReportText } from '../round-report';
import { formatLegacy, legacyFilename, sessionToLegacy } from '../legacy-report';
import { sharedFromLastGame, sharedFromTable } from '../share';
import { formatPoints } from '../points';
import { strengthState } from '../strength';
import { accusationText } from './Accuse';
import type { Kept } from '../hand-mark';
import { SaveHandButton } from './SaveHand';
import { COSTLY, gainText, useAccuracy } from '../accuracy';
import { AccuracyLine, FinalAccuracy } from './Accuracy';
import { AnnounceLine } from './AnnounceLine';
import { ArmutLine } from './ArmutLine';
import { TrickLegend, TrickTable, TrickTableAcross } from './TrickTable';
import { hasEvening } from '../evening';
import { Loading, lazyNamed } from '../lazy';

const EveningDialog = lazyNamed(() => import('./EveningView'), 'EveningDialog');
const FinalBroad = lazyNamed(() => import('./FinalBroad'), 'FinalBroad');

export interface ResultViewProps {
  result: GameResult;
  contract: Contract | null;
  /** Name je Spielsitz dieses Spiels. */
  name: (seat: number) => string;
  human: number;
  /** Nur Zuschauer am Online-Tisch (`human` ist dann -1). */
  spectator?: boolean;
  tricks?: TrickData[];
  note?: string | null;
  button: string;
  onClose: () => void;
  /** Escape schließt den Dialog (nur beim reinen Ansehen). */
  escapable?: boolean;
  /** Weitere Knöpfe links neben dem Hauptknopf. */
  extra?: React.ReactNode;
  /** Tischchat, solange die Abrechnung ihn am Tisch verdeckt. */
  chat?: React.ReactNode;
  /** Das ganze Spiel, für das Replay mit offenen Karten. */
  game?: GameState | null;
  /** Das Spiel zählt für die Genauigkeit in der Statistik. */
  counts?: boolean;
  /** Das Replay gleich über dem Bericht zeigen statt hinter einem Knopf (im Profil). */
  replayOnTop?: boolean;
}

/** Abrechnung eines Spiels: Parteien, Augen, alle Wertungspunkte mit Summe je Partei. */
export function ResultView({ result: r, contract, name, human, spectator, tricks, note, button, onClose, escapable, extra, chat, game, counts, replayOnTop }: ResultViewProps) {
  // Zählt mit, damit das Replay über dem Bericht bei jedem Klick auf einen Tipp neu an dessen Stelle beginnt.
  const [replay, countReplay] = useState(0);
  const setReplay = (on: boolean) => countReplay((n) => (on ? n + 1 : 0));
  // undefined: nicht angefragt, null: wird gerechnet.
  const [asked, setReview] = useState<Omit<GameReview, 'plays'> | null | undefined>(undefined);
  // Replay: an dieser Stelle starten (Klick auf einen Tipp); automatisch bei Tipps anhalten (Standard aus).
  const [startStep, setStartStep] = useState<number | undefined>(undefined);
  const [autoPause, setAutoPause] = useState(false);
  const [details, setDetails] = useState(false);
  const [chatting] = useState(isChatting);
  const askReview = () => {
    if (!game) return;
    setReview(null);
    void computeReview(game, human as Seat)
      .catch(() => null)
      .then((r) => setReview(r ?? { choice: null, armut: null, announcements: [] }));
  };
  // Wer ausgesetzt hat (human -1), bekommt nichts und hat nichts zu verbessern.
  const satOut = human < 0;
  const accuracy = useAccuracy(game && !satOut && !r.aborted && r.scoring !== 'kein-spiel' ? game : null, human, counts);
  const party = r.parties[human] ?? 're';
  const end = { eyes: r.eyes[party], goal: game ? goalEyes(game, party, game.config.rules.bonnSpezial ? r.parties : undefined) : 121 };
  // Die teuren Karten kommen aus der Genauigkeit, damit beides zusammenpasst.
  const review = useMemo<GameReview | null | undefined>(
    () => (asked && accuracy !== undefined ? { ...asked, plays: (accuracy?.moves ?? []).flatMap((m) => (m.loss !== null && m.loss >= COSTLY ? [{ ...m, loss: m.loss, gain: gainText(m, end) }] : [])) } : asked && null),
    [asked, accuracy, end.eyes, end.goal],
  );
  const mine = r.scores[human] ?? 0;
  const none = r.scoring === 'kein-spiel';
  const title = none ? 'Kein Spiel' : r.aborted ? 'Falsch bedient: Spiel abgebrochen' : r.winner ? `${partyLabel(r.winner)} gewinnt` : 'Keine Partei gewinnt';
  // Das eigene „Du“ steht fett, damit man seine Partei auf einen Blick findet.
  const members = (p: Party) =>
    SEATS.filter((s) => r.parties[s] === p).map((s, i) => (
      <Fragment key={s}>
        {i > 0 && ', '}
        {name(s) === 'Du' ? <strong>Du</strong> : name(s)}
      </Fragment>
    ));
  const sum = (p: Party) => r.items.filter((it) => it.party === p).reduce((a, it) => a + it.points, 0);
  const value = Math.abs(r.reValue);
  const ahead: Party = r.reValue >= 0 ? 're' : 'kontra';
  // Am Computer in die Breite: Abrechnung und Tipps nebeneinander, darunter alle Stiche quer. Ohne Stiche oder ohne Wertung lohnt sich das nicht.
  const broad = useBroad() && !none && !r.aborted && !!tricks?.length;
  const better = new Map((review?.plays ?? []).map((x) => [x.trick, cardLabel(parseCardId(x.best))]));
  const replayView = game && (
    <Replay
      key={replay}
      game={game}
      name={name}
      human={human}
      onClose={() => setReplay(false)}
      next={{ label: button, onClick: onClose }}
      tips={satOut ? undefined : { review, ask: askReview, autoPause, setAutoPause, startStep }}
      inline={replayOnTop}
    />
  );
  if (replay && !replayOnTop && replayView) return replayView;
  const big = (
    <p className={`big ${mine > 0 ? 'plus' : mine < 0 ? 'minus' : ''}`}>
      {spectator ? 'Du hast zugeschaut' : satOut ? 'Du hast ausgesetzt' : `${mine > 0 ? `+${mine}` : mine} für ${name(human) === 'Du' ? 'dich' : name(human)}`}
    </p>
  );
  const info = (
    <>
      <p className="small">{contractLabel(contract, name)}</p>
      {r.bonn && <p className="small">{bonnLabel(r.bonn, name)}</p>}
      {(r.accusations ?? []).map((a, i) => (
        <p key={i} className="accusations">
          {accusationText(a, name)}
        </p>
      ))}
    </>
  );
  const sides = (
    <div className="sides">
      {(['re', 'kontra'] as const).map((p) => (
        <div key={p} className={`side ${p} ${r.winner === p ? 'won' : ''}`}>
          <b>{partyLabel(p)}</b>
          <span>{members(p)}</span>
          <span className="eyesbig">{r.eyes[p]} Punkte</span>
          <span className="small">{r.tricks[p]} {r.tricks[p] === 1 ? 'Stich' : 'Stiche'}</span>
        </div>
      ))}
    </div>
  );
  const items = (
    <>
      <table className="items">
        <thead>
          <tr>
            <th />
            <th className="num">Re</th>
            <th className="num">Kontra</th>
          </tr>
        </thead>
        <tbody>
          {r.items.map((it, i) => (
            <tr key={i}>
              <td>{itemLabel(it)}</td>
              <td className="num">{it.party === 're' ? it.points : ''}</td>
              <td className="num">{it.party === 'kontra' ? it.points : ''}</td>
            </tr>
          ))}
          <tr className="sub">
            <td>Summe</td>
            <td className="num">{sum('re')}</td>
            <td className="num">{sum('kontra')}</td>
          </tr>
        </tbody>
      </table>
      <p className="value">
        Spielwert: {sum('re')} − {sum('kontra')} = <b>{value}</b>
        {value > 0 && ` für ${partyLabel(ahead)}`}
        {r.scoring === 'solo' && ' (Solist zählt dreifach)'}
        {(r.accusations?.length ?? 0) > 0 && ', dazu die Strafe für „Falsch bedient!“'}
      </p>
    </>
  );
  const replayButton = game && game.tricks.length > 0 && !replayOnTop && (
    <button
      onClick={() => {
        setStartStep(undefined);
        setReplay(true);
      }}
    >
      Replay ansehen
    </button>
  );
  const askButton = game && game.tricks.length > 0 && review === undefined && !satOut && <button onClick={askReview}>Was hätte ich besser spielen können?</button>;
  const tips = (
    <>
      {review === null && <p className="small">Wird gerechnet …</p>}
      {review && (
        <div className="review">
          {review.choice && (
            <p>
              <ChoiceLine x={review.choice} />
            </p>
          )}
          {review.armut && (
            <p>
              {review.armut.best ? (
                <button
                  className="link"
                  title="Im Replay ansehen"
                  onClick={() => {
                    setStartStep(0);
                    setReplay(true);
                  }}
                >
                  <ArmutLine x={review.armut} />
                </button>
              ) : (
                <ArmutLine x={review.armut} />
              )}
            </p>
          )}
          {review.announcements.length > 0 && (
            <ul>
              {review.announcements.map((x) => (
                <li key={`${x.cardsBefore}-${x.level}`}>
                  <button
                    className="link"
                    title="Im Replay an diese Stelle springen"
                    onClick={() => {
                      setAutoPause(true);
                      setStartStep(x.cardsBefore);
                      setReplay(true);
                    }}
                  >
                    <AnnounceLine x={x} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {review.plays.length === 0 ? (
            <p className="small">Keine Stelle gefunden, an der eine andere Karte klar mehr gebracht hätte.</p>
          ) : (
            <ul>
              {review.plays.map((x) => (
                <li key={x.trick}>
                  <button
                    className="link"
                    title="Im Replay an diese Stelle springen"
                    onClick={() => {
                      setAutoPause(true);
                      setStartStep(tipStep(game!, human, x.trick));
                      setReplay(true);
                    }}
                  >
                    <ReviewLine x={x} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {review.plays.length + review.announcements.length > 0 && <p className="small">Klick auf einen Tipp: Das Replay springt an die Stelle.</p>}
          <p className="small">Blind gerechnet: nur mit deinem Wissen in dem Moment, die übrigen Karten vielfach passend verteilt.{review.plays.length > 0 && ' Karten, die kaum etwas kosten, stehen nur unten bei der Genauigkeit.'}{review.choice && ' Die Spielwahl ist nur mit deinem Blatt vor dem ersten Stich geschätzt, ohne Ansagen und Sonderpunkte.'}</p>
        </div>
      )}
    </>
  );
  const accuracyLine = (
    <AccuracyLine
      score={accuracy}
      end={end}
      open={details}
      onOpen={setDetails}
      onShow={(trick) => {
        setStartStep(tipStep(game!, human, trick));
        setReplay(true);
      }}
    />
  );
  // Wer beim Aufgehen gerade im Chat schreibt, schreibt dort weiter (oder tippt ins Leere), statt mit der Eingabetaste weiterzuschalten.
  // Mit dem Replay oben soll der Dialog dort beginnen, nicht beim Knopf.
  const nextButton = (
    <button className="primary" autoFocus={!replayOnTop && !chatting} onClick={onClose}>
      {button}
    </button>
  );
  if (broad)
    return (
      <Dialog title={title} wide="broad" onClose={escapable ? onClose : undefined}>
        {replayOnTop && replayView}
        {big}
        <div className="report-cols">
          <section aria-label="Abrechnung">
            {info}
            {sides}
            {!satOut && items}
          </section>
          {satOut ? (
            <section aria-label="Wertung">
              {chat}
              {items}
            </section>
          ) : (
            <section aria-label="Besser spielen">
              {chat}
              {review !== undefined && <h3>Was hätte ich besser spielen können?</h3>}
              {askButton}
              {tips}
              {accuracyLine}
            </section>
          )}
        </div>
        <section className="report-tricks" aria-label="Alle Stiche">
          <div className="report-tricks-head">
            <h3>Alle Stiche</h3>
            <p className="small legend">
              <TrickLegend />
            </p>
          </div>
          <TrickTableAcross tricks={tricks!} human={human} name={name} better={better} />
        </section>
        <div className="row end sticky-foot">
          {note && <p className="small">{note}</p>}
          {replayButton}
          {extra}
          {nextButton}
        </div>
      </Dialog>
    );
  return (
    <Dialog title={title} wide onClose={escapable ? onClose : undefined}>
      {replayOnTop && replayView}
      {none ? (
        <p>{contractLabel(contract, name)}. Es wird neu gegeben.</p>
      ) : (
        <>
          {big}
          {info}
          {r.aborted ? (
            <p className="small">Das Spiel zählt nicht, es gilt nur die Strafe.</p>
          ) : (
            <>
              {sides}
              {items}
            </>
          )}
          {tricks && tricks.length > 0 && (
            <details>
              <summary>Alle Stiche ansehen</summary>
              {/* Eine Spalte je Spieler (ab dir im Uhrzeigersinn); markiert: wer aufgespielt hat (Schild „raus“) und wer den Stich bekam (grüner Rahmen). */}
              <TrickTable tricks={tricks} human={human} name={name} />
              <p className="small legend">
                <TrickLegend />
              </p>
            </details>
          )}
          {(replayButton || askButton) && (
            <p className="row">
              {replayButton}
              {askButton}
            </p>
          )}
          {tips}
          {accuracyLine}
        </>
      )}
      {chat}
      {note && <p className="small">{note}</p>}
      <div className="row end">
        {extra}
        {nextButton}
      </div>
    </Dialog>
  );
}

export function Result({ table, onNext, button, endLabel = 'Zum Endstand', onMore, onToggleQuit, onAccuse, onRematch, canSave, kept, counts, elsewhere, chat }: { kept?: Kept | null; table: Table; /** Direkt neben „Nächste Runde“: „Etwas anderes spielen“. */ elsewhere?: React.ReactNode; chat?: React.ReactNode; counts?: boolean; onNext: () => void; button?: string; /** Knopf nach dem letzten Spiel. */ endLabel?: string; /** Nach dem letzten Spiel: statt des Endes noch ein Umlauf. */ onMore?: () => void; onToggleQuit?: () => void; onAccuse?: () => void; /** Hausregel Revanche: dieselben Karten noch einmal verlangen (oder doch nicht). */ onRematch?: (on: boolean) => void; canSave?: boolean }) {
  const nextDeal = useDealWord() === 'Spiel' ? 'Nächstes Spiel' : 'Nächste Runde';
  const wantsQuit = table.session.quitRequested?.[myPlayer(table)] ?? false;
  const g = table.game;
  const me = myPlayer(table);
  const wishes = table.session.rematch ?? [];
  const wants = wishes.includes(me);
  const asking = wishes.filter((p) => p !== me).map((p) => playerName(table, p));
  const ask = onRematch && asking.length ? `${asking.join(' und ')} ${asking.length === 1 ? 'möchte' : 'möchten'} eine Revanche mit denselben Karten. ` : '';
  const info = button ? { next: null } : dealInfo(table);
  // Letztes Spiel: Siegerehrung oder noch einmal reihum geben. Im Turnier hat jeder Tisch gleich viele Spiele.
  const atTurnier = useContext(AtTurnier);
  const last = atLastGame(table);
  const addMore = atTurnier ? undefined : onMore;
  const players = table.session.players;
  const moreYes = table.session.more?.yes ?? [];
  const wantsMore = !!addMore && moreYes.includes(me);
  const others = addMore ? moreYes.filter((p) => p !== me).map((p) => playerName(table, p)) : [];
  const together = addMore && players.filter((p) => !p.computer).length > 1;
  const lastNote = together
    ? `${others.length ? `${others.join(' und ')} ${others.length === 1 ? 'möchte' : 'möchten'} noch ${players.length} Runden spielen. ` : ''}Weiter geht es nur, wenn alle das wollen.${wantsMore && button ? ` ${button}.` : ''}`
    : '';
  return (
    <ResultView
      result={g.result!}
      contract={g.contract}
      name={(s) => nameOf(table, s)}
      human={table.human}
      spectator={isSpectator(table)}
      tricks={g.tricks}
      game={g}
      counts={counts}
      chat={chat}
      note={ask + (info.next ? `${nextDeal}: ${info.next}` : lastNote) || null}
      button={wantsMore ? endLabel : (button ?? (last ? endLabel : nextDeal))}
      onClose={onNext}
      extra={
        <>
          {onAccuse && (
            <button className="accuse-btn" onClick={onAccuse}>
              Falsch bedient!
            </button>
          )}
          {canSave && table.human >= 0 && g.result!.scoring !== 'kein-spiel' && <SaveHandButton game={() => sharedFromTable(table)} kept={kept} />}
          {onRematch && table.human >= 0 && (
            <button aria-pressed={wants} onClick={() => onRematch(!wants)} title="Dieselben Karten noch einmal, jeder mit dem Blatt seines rechten Nachbarn">
              {wants ? 'Revanche gewünscht ✓' : 'Revanche, gleiches Blatt'}
            </button>
          )}
          {!button && <ShareButton game={() => sharedFromTable(table)} />}
          {!button && <DoneButton later />}
          {addMore && (
            <button aria-pressed={wantsMore} className={wantsMore ? 'quit on' : undefined} onClick={addMore}>
              {players.length} weitere Runden{wantsMore && ' ✓'}
            </button>
          )}
          {onToggleQuit && !last && table.session.endAfterDeals == null && (
            <button
              aria-pressed={wantsQuit}
              className={wantsQuit ? 'quit on' : 'quit'}
              onClick={() => {
                onToggleQuit();
                // Nach dem Spiel heißt „aufhören“ auch: Ich bin fertig mit diesem Spiel, weiter zur Abstimmung.
                if (!wantsQuit) onNext();
              }}
            >
              {wantsQuit ? 'Aufhören gewünscht' : 'Ich möchte aufhören'}
            </button>
          )}
          {elsewhere}
        </>
      }
    />
  );
}

/** Bericht des vorigen Spiels, aufrufbar bis zur ersten Karte des neuen. */
export function LastReport({ table, onClose }: { table: Table; onClose: () => void }) {
  const sg = table.session.games[table.session.games.length - 1]!;
  const game = useMemo(() => {
    try {
      return replayReport(sg.report);
    } catch {
      return null;
    }
  }, [sg]);
  const tricks = game?.tricks ?? [];
  return (
    <ResultView
      result={sg.report.result}
      contract={sg.report.contract}
      name={(s) => playerName(table, sg.seatPlayers[s]!)}
      human={sg.seatPlayers.indexOf(myPlayer(table))}
      spectator={isSpectator(table)}
      tricks={tricks}
      game={game}
      button="Schließen"
      onClose={onClose}
      escapable
      extra={
        game ? (
          <>
            {!isSpectator(table) && sg.seatPlayers.includes(myPlayer(table)) && sg.report.result.scoring !== 'kein-spiel' && <SaveHandButton game={() => sharedFromLastGame(table, game, sg.seatPlayers)} />}
            <ShareButton game={() => sharedFromLastGame(table, game, sg.seatPlayers)} />
          </>
        ) : null
      }
    />
  );
}

/** Endstand. Am Computer in die Breite, sobald es mehr als ein Spiel zu zeigen gibt (`FinalBroad`). */
export function Final({ table, onRestart, onMore, below, chat }: { table: Table; chat?: React.ReactNode; /** Unter den Knöpfen, z. B. „Etwas anderes spielen“. */ below?: React.ReactNode; onRestart: () => void; onMore?: (rounds: number) => void }) {
  const [stats, setStats] = useState<null | 'runde' | 'staerke'>(null);
  const [evening, setEvening] = useState(false);
  const [saving, setSaving] = useState(false);
  const broad = useBroad() && hasEvening(table.session);
  const atTurnier = useContext(AtTurnier);
  const s = table.session;
  const csvName = () => `doppelkopf-runde-${new Date().toISOString().slice(0, 10)}.csv`;
  const rows = s.players.map((p, i) => ({ name: i === myPlayer(table) ? 'Du' : p.name, total: s.totals[i]! })).sort((a, b) => b.total - a.total);
  const saves = (
    <>
      <DownloadButton label="Tabelle (CSV) herunterladen" filename={csvName} text={() => roundReportCsv(s, 'Ich', myPlayer(table))} />
      {canShareFiles() && <button onClick={() => void shareFile(csvName(), roundReportCsv(s, 'Ich', myPlayer(table)))}>Tabelle (CSV) teilen</button>}
      {!isSpectator(table) && <DownloadButton
        label="Legacy-Spielbericht herunterladen"
        filename={() => legacyFilename(new Date(), s.players.filter((p) => !p.computer).length > 1)}
        text={() => formatLegacy(sessionToLegacy(s, s.players[myPlayer(table)]!.name, myPlayer(table)))}
        type="text/plain;charset=utf-8"
        bom={false}
      />}
    </>
  );
  const report = <TextShareButton title="Bericht" label="Bericht teilen" text={() => roundReportText(s, 'Ich', myPlayer(table))} />;
  const strength = !isSpectator(table) && strengthState().kind === 'bereit' && (
    <button className="evening-open" onClick={() => setStats('staerke')}>
      <b>Wie gut spielst du?</b>
      <span className="small">Du hast genug Spiele: Schätz dich ein und vergleich dich mit den Computern</span>
    </button>
  );
  const actions = (
    <>
      <button onClick={() => setStats('runde')}>Statistik</button>
      <DoneButton />
      <button className="primary" onClick={onRestart}>
        {atTurnier ? 'Zum Turnier' : 'Neues Spiel'}
      </button>
    </>
  );
  const statsDialog = stats && <StatsDialog s={table.session} me={myPlayer(table)} initial={stats} onClose={() => setStats(null)} />;
  if (broad)
    return (
      <Loading>
        <FinalBroad
          table={table}
          extra={
            <>
              {chat}
              {!isSpectator(table) && <FinalAccuracy session={s} me={myPlayer(table)} folded />}
              {(!onMore || atTurnier) && !isSpectator(table) && <NeueErfolgeButton />}
              {strength}
            </>
          }
          playOn={onMore && !atTurnier && <PlayOn deals players={s.players} me={myPlayer(table)} more={s.more} rest={dealsToFullRound(s)} onMore={onMore} />}
          below={below}
          notes={<ServerUsage />}
          share={
            <>
              {report}
              <button onClick={() => setSaving(true)}>Speichern als …</button>
            </>
          }
          actions={actions}
        />
        {saving && (
          <Dialog title="Speichern als" onClose={() => setSaving(false)}>
            <div className="save-as">{saves}</div>
            <div className="row end">
              <button className="primary" onClick={() => setSaving(false)}>
                Schließen
              </button>
            </div>
          </Dialog>
        )}
        {statsDialog}
      </Loading>
    );
  return (
    <>
    <Dialog title="Endstand">
      {s.endedEarly && <p className="small">Vorzeitig beendet nach {s.games.length} {s.games.length === 1 ? 'Runde' : 'Runden'}.</p>}
      <ol className="final">
        {rows.map((r) => (
          <li key={r.name}>
            <span>{r.name}</span>
            <span className="num">{formatPoints(r.total)}</span>
          </li>
        ))}
      </ol>
      {chat}
      {!isSpectator(table) && <FinalAccuracy session={s} me={myPlayer(table)} />}
      {hasEvening(s) && (
        <button className="evening-open" onClick={() => setEvening(true)}>
          <b>Rückblick auf den Abend</b>
          <span className="small">Wendepunkte und ein Titel für jeden</span>
        </button>
      )}
      {!onMore && !isSpectator(table) && <NeueErfolgeButton />}
      {strength}
      {onMore && (
        <PlayOn deals players={s.players} me={myPlayer(table)} more={s.more} rest={dealsToFullRound(s)} onMore={onMore} />
      )}
      <ServerUsage />
      <div className="row end">
        {report}
        {saves}
      </div>
      <div className="row end">
        {actions}
      </div>
      {below}
    </Dialog>
    {evening && (
      <Loading>
        <EveningDialog table={table} onClose={() => setEvening(false)} />
      </Loading>
    )}
    {statsDialog}
    </>
  );
}
