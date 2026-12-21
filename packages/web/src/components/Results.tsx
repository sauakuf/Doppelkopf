import { useMemo, useState } from 'react';
import {
  type Contract,
  type Seat,
  type GameState,
  type GameResult,
  type Party,
  type Trick as TrickData,
  SEATS,
  humanCount,
  replayReport,
} from '@doppelkopf/engine';
import { MORE_ROUNDS, type Table } from '../useTable';
import { itemLabel, partyLabel } from '../labels';
import { contractLabel, dealInfo, myPlayer, nameOf, playerName } from '../table-info';
import { Dialog } from './Dialog';
import { ChoiceLine, Replay, ReviewLine } from './Replay';
import { ServerUsage } from './ServerUsage';
import { StatsDialog } from './Scores';
import { computeReview } from '../bot-client';
import { type GameReview } from '../review';
import { DownloadButton, ShareButton, TextShareButton, canShareFiles, shareFile } from './Share';
import { roundReportCsv, roundReportText } from '../round-report';
import { formatLegacy, legacyFilename, sessionToLegacy } from '../legacy-report';
import { sharedFromLastGame, sharedFromTable } from '../share';
import { formatPoints } from '../points';
import { accusationText } from './Accuse';
import { ArmutLine } from './ArmutLine';
import { TrickTable } from './TrickTable';

export interface ResultViewProps {
  result: GameResult;
  contract: Contract | null;
  /** Name je Spielsitz dieses Spiels. */
  name: (seat: number) => string;
  human: number;
  tricks?: TrickData[];
  note?: string | null;
  button: string;
  onClose: () => void;
  /** Escape schließt den Dialog (nur beim reinen Ansehen). */
  escapable?: boolean;
  /** Weitere Knöpfe links neben dem Hauptknopf. */
  extra?: React.ReactNode;
  /** Das ganze Spiel, für das Replay mit offenen Karten. */
  game?: GameState | null;
}

/** Abrechnung eines Spiels: Parteien, Augen, alle Wertungspunkte mit Summe je Partei. */
function ResultView({ result: r, contract, name, human, tricks, note, button, onClose, escapable, extra, game }: ResultViewProps) {
  const [replay, setReplay] = useState(false);
  // undefined: nicht angefragt, null: wird gerechnet.
  const [review, setReview] = useState<GameReview | null | undefined>(undefined);
  // Replay: an diesem Stich starten (Klick auf einen Tipp); automatisch bei Tipps anhalten (Standard aus).
  const [startTrick, setStartTrick] = useState<number | undefined>(undefined);
  const [autoPause, setAutoPause] = useState(false);
  const askReview = () => {
    if (!game) return;
    setReview(null);
    void computeReview(game, human as Seat)
      .catch(() => null)
      .then((r) => setReview(r ?? { plays: [], choice: null, armut: null }));
  };
  const mine = r.scores[human]!;
  const none = r.scoring === 'kein-spiel';
  const title = none ? 'Kein Spiel' : r.aborted ? 'Falsch bedient: Spiel abgebrochen' : r.winner ? `${partyLabel(r.winner)} gewinnt` : 'Keine Partei gewinnt';
  const members = (p: Party) => SEATS.filter((s) => r.parties[s] === p).map(name).join(', ');
  const sum = (p: Party) => r.items.filter((it) => it.party === p).reduce((a, it) => a + it.points, 0);
  const value = Math.abs(r.reValue);
  const ahead: Party = r.reValue >= 0 ? 're' : 'kontra';
  if (replay && game)
    return (
      <Replay
        game={game}
        name={name}
        human={human}
        onClose={() => setReplay(false)}
        next={{ label: button, onClick: onClose }}
        tips={{ review, ask: askReview, autoPause, setAutoPause, startTrick }}
      />
    );
  return (
    <Dialog title={title} wide onClose={escapable ? onClose : undefined}>
      {none ? (
        <p>{contractLabel(contract, name)}. Es wird neu gegeben.</p>
      ) : (
        <>
          <p className={`big ${mine > 0 ? 'plus' : mine < 0 ? 'minus' : ''}`}>
            {mine > 0 ? `+${mine}` : mine} für {name(human) === 'Du' ? 'dich' : name(human)}
          </p>
          <p className="small">{contractLabel(contract, name)}</p>
          {(r.accusations ?? []).map((a, i) => (
            <p key={i} className="accusations">
              {accusationText(a, name)}
            </p>
          ))}
          {r.aborted ? (
            <p className="small">Das Spiel zählt nicht, es gilt nur die Strafe.</p>
          ) : (
          <>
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
          )}
          {tricks && tricks.length > 0 && (
            <details>
              <summary>Alle Stiche ansehen</summary>
              {/* Eine Spalte je Spieler (ab dir im Uhrzeigersinn); markiert: wer aufgespielt hat (Schild „raus“) und wer den Stich bekam (grüner Rahmen). */}
              <TrickTable tricks={tricks} human={human} name={name} />
              <p className="small legend"><span className="raus inline">raus</span> kam raus (spielte auf) · <span className="winbox">grüner Rahmen</span>: gewinnt den Stich</p>
            </details>
          )}
          {game && game.tricks.length > 0 && (
            <p className="row">
              <button
                onClick={() => {
                  setStartTrick(undefined);
                  setReplay(true);
                }}
              >
                Replay ansehen
              </button>
              {review === undefined && <button onClick={askReview}>Was hätte ich besser spielen können?</button>}
            </p>
          )}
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
                        setStartTrick(0);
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
                          setStartTrick(x.trick);
                          setReplay(true);
                        }}
                      >
                        <ReviewLine x={x} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {review.plays.length > 0 && <p className="small">Klick auf einen Tipp: Das Replay springt an die Stelle.</p>}
              <p className="small">Blind gerechnet: nur mit deinem Wissen in dem Moment, die übrigen Karten vielfach passend verteilt. Augen-Wert heißt Augen plus Zuschläge für Sieg und Sonderpunkte.{review.choice && ' Die Spielwahl ist nur mit deinem Blatt vor dem ersten Stich geschätzt, ohne Ansagen und Sonderpunkte.'}</p>
            </div>
          )}
        </>
      )}
      {note && <p className="small">{note}</p>}
      <div className="row end">
        {extra}
        <button className="primary" autoFocus onClick={onClose}>
          {button}
        </button>
      </div>
    </Dialog>
  );
}

export function Result({ table, onNext, button, onToggleQuit, onAccuse }: { table: Table; onNext: () => void; button?: string; onToggleQuit?: () => void; onAccuse?: () => void }) {
  const wantsQuit = table.session.quitRequested?.[myPlayer(table)] ?? false;
  const g = table.game;
  const info = button ? { next: null } : dealInfo(table);
  return (
    <ResultView
      result={g.result!}
      contract={g.contract}
      name={(s) => nameOf(table, s)}
      human={table.human}
      tricks={g.tricks}
      game={g}
      note={info.next ? `Nächstes Spiel: ${info.next}` : null}
      button={button ?? (info.next || table.session.endAfterDeals == null ? 'Nächstes Spiel' : 'Zum Rundenende')}
      onClose={onNext}
      extra={
        <>
          {onAccuse && (
            <button className="accuse-btn" onClick={onAccuse}>
              Falsch bedient!
            </button>
          )}
          {!button && <ShareButton game={() => sharedFromTable(table)} />}
          {onToggleQuit && table.session.endAfterDeals == null && (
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
      tricks={tricks}
      game={game}
      button="Schließen"
      onClose={onClose}
      escapable
      extra={game ? <ShareButton game={() => sharedFromLastGame(table, game, sg.seatPlayers)} /> : null}
    />
  );
}

/**
 * Am Rundenende: noch ein paar Runden dranhängen. Allein geht es sofort weiter; online erst, wenn alle
 * verbundenen Menschen derselben Anzahl zugestimmt haben.
 */
function PlayOn({ table, onMore }: { table: Table; onMore: (rounds: number) => void }) {
  const [rounds, setRounds] = useState(4);
  const s = table.session;
  // Nach vorzeitigem Ende: Spiele, bis die angebrochene Runde voll ist.
  const rest = Math.ceil(s.dealsDone / s.players.length) * s.players.length - s.dealsDone;
  const me = myPlayer(table);
  const more = s.more;
  const label = (n: number) => `${n} ${n === 1 ? 'Runde' : 'Runden'}`;
  const yes = !!more?.yes.includes(me);
  const others = (more?.yes ?? []).filter((p) => p !== me).map((p) => s.players[p]!.name);
  const waiting = s.players.flatMap((p, i) => (p.computer || i === me || more?.yes.includes(i) ? [] : [p.name]));
  if (more && yes)
    return (
      <div className="more">
        <p>
          Du möchtest noch {label(more.rounds)} weiterspielen.{waiting.length > 0 && ` Warte auf ${waiting.join(', ')}.`}
        </p>
        <button onClick={() => onMore(0)}>Doch nicht</button>
      </div>
    );
  return (
    <div className="more">
      {more && (
        <div className="row">
          <p>
            {others.join(', ')} {others.length === 1 ? 'möchte' : 'möchten'} noch {label(more.rounds)} weiterspielen.
          </p>
          <button className="primary" onClick={() => onMore(more.rounds)}>
            Mitspielen
          </button>
        </div>
      )}
      <div className="row">
        <label>
          Noch{' '}
          <select aria-label="Weitere Runden" value={rounds} onChange={(e) => setRounds(Number(e.target.value))}>
            {MORE_ROUNDS.map((n) => (
              <option key={n} value={n}>
                {label(n)} ({n * s.players.length + rest} Spiele)
              </option>
            ))}
          </select>
        </label>
        <button onClick={() => onMore(rounds)}>Doch weiterspielen</button>
      </div>
      <p className="small">
        Der Punktestand läuft weiter.{humanCount(s) > 1 && ' Es geht los, sobald alle am Tisch zustimmen.'}
      </p>
    </div>
  );
}

export function Final({ table, onRestart, onMore }: { table: Table; onRestart: () => void; onMore?: (rounds: number) => void }) {
  const [stats, setStats] = useState(false);
  const s = table.session;
  const csvName = () => `doppelkopf-runde-${new Date().toISOString().slice(0, 10)}.csv`;
  const rows = s.players.map((p, i) => ({ name: i === myPlayer(table) ? 'Du' : p.name, total: s.totals[i]! })).sort((a, b) => b.total - a.total);
  return (
    <>
    <Dialog title="Rundenende">
      {s.endedEarly && <p className="small">Vorzeitig beendet nach {s.games.length} {s.games.length === 1 ? 'Spiel' : 'Spielen'}.</p>}
      <ol className="final">
        {rows.map((r) => (
          <li key={r.name}>
            <span>{r.name}</span>
            <span className="num">{formatPoints(r.total)}</span>
          </li>
        ))}
      </ol>
      {onMore && <PlayOn table={table} onMore={onMore} />}
      <ServerUsage />
      <div className="row end">
        <TextShareButton title="Rundenbericht" label="Bericht teilen" text={() => roundReportText(s, 'Ich', myPlayer(table))} />
        <DownloadButton label="Tabelle (CSV) herunterladen" filename={csvName} text={() => roundReportCsv(s, 'Ich', myPlayer(table))} />
        {canShareFiles() && <button onClick={() => void shareFile(csvName(), roundReportCsv(s, 'Ich', myPlayer(table)))}>Tabelle (CSV) teilen</button>}
        <DownloadButton
          label="Legacy-Spielbericht herunterladen"
          filename={() => legacyFilename(new Date(), s.players.filter((p) => !p.computer).length > 1)}
          text={() => formatLegacy(sessionToLegacy(s, s.players[myPlayer(table)]!.name, myPlayer(table)))}
          type="text/plain;charset=utf-8"
          bom={false}
        />
      </div>
      <div className="row end">
        <button onClick={() => setStats(true)}>Statistik</button>
        <button className="primary" onClick={onRestart}>
          Neue Runde
        </button>
      </div>
    </Dialog>
    {stats && <StatsDialog s={table.session} me={myPlayer(table)} onClose={() => setStats(false)} />}
    </>
  );
}
