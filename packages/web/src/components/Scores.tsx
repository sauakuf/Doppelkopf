import { useContext, useState } from "react";
import { type Party, SEATS, type SessionState, knownParty, mergeStats, sessionStats, unbookedPart } from "@doppelkopf/engine";
import { useDealWord } from './TurnierContext';
import { Dialog } from "./Dialog";
import { Loading, lazyNamed } from '../lazy';
import { AccuracyAverage } from "./Accuracy";
import { StatsView } from "./StatsView";
import { loadStats } from "../persist";
import { type Table } from "../useTable";
import { isSpectator } from "../table-logic";
import { PrefsCtx } from "../prefs-context";
import { partyLabel } from "../labels";
import { contractLabel, dealInfo, myPlayer, nameOf, sittersOf } from "../table-info";
import { rulesSummary } from "../rules";
import { rulesName } from "../own-rules";
import { formatPoints } from "../points";

const HistoryView = lazyNamed(() => import("./HistoryView"), "HistoryView");
const YearView = lazyNamed(() => import("./YearView"), "YearView");
const StrengthView = lazyNamed(() => import("./StrengthView"), "StrengthView");
const RatingView = lazyNamed(() => import("./RatingView"), "RatingView");

/** Seitenleiste: dieses Spiel, Punktestand, Geber. Im Tutorial (`tutorial`) nur „Dieses Spiel“ und darunter `children` (die Tipps). */
export function Scores({
  table,
  myParty,
  tutorial = false,
  children,
}: {
  table: Table;
  myParty: Party | null;
  tutorial?: boolean;
  children?: React.ReactNode;
}) {
  const prefs = useContext(PrefsCtx);
  const dealWord = useDealWord();
  const [stats, setStats] = useState<null | "runde" | "alle" | "verlauf">(null);
  const info = dealInfo(table);
  const g = table.game;
  const h = table.human;
  const s = table.session;
  const presetName = rulesName(s.settings.rules, s.players[0]?.name ?? 'Gastgeber', myPlayer(table) === 0);
  const partners = SEATS.filter((x) => knownParty(g, h, x) === myParty);
  const partyEyes = g.tricks
    .filter((t) => partners.includes(t.winner))
    .reduce((a, t) => a + t.eyes, 0);
  const myEyes = g.tricks
    .filter((t) => t.winner === h)
    .reduce((a, t) => a + t.eyes, 0);
  const soli = s.players.map(
    (_, i) =>
      s.games.filter(
        (sg) =>
          sg.report.contract.type === "solo" &&
          sg.seatPlayers[
            (sg.report.contract as { soloist: number }).soloist
          ] === i,
      ).length,
  );
  const sitters = s.finished ? [] : sittersOf(table);
  const order = s.players.map((p, i) => ({
    name: i === myPlayer(table) ? "Du" : p.name,
    total: s.totals[i]!,
    me: i === myPlayer(table),
    out: sitters.includes(i),
    soli: soli[i]!,
  }));
  return (
    <aside className="scores">
      {g.config.rules.showLiveEyes === true && g.phase !== "reservations" && myParty && (
        <div className="eyes">
          <h2>{dealWord === 'Runde' ? 'Diese Runde' : 'Dieses Spiel'}</h2>
          <p>
            Du bist <b className={myParty}>{partyLabel(myParty)}</b>
            {partners.length > 1
              ? ` mit ${partners
                  .filter((x) => x !== h)
                  .map((x) => nameOf(table, x))
                  .join(", ")}`
              : ""}
            .
          </p>
          <div className="meter" aria-label={`${partyEyes} von 240 Punkte`}>
            <i style={{ width: `${(partyEyes / 240) * 100}%` }} />
            <em style={{ left: `${(121 / 240) * 100}%` }} />
          </div>
          <p className="small">
            {partners.length > 1
              ? `Eure Partei: ${partyEyes}`
              : `Deine Stiche: ${myEyes}`}{" "}
            Punkte, {myParty === "re" ? "121" : "120"} zum Sieg
          </p>
        </div>
      )}
      {children}
      {!tutorial && (
        <>
          <h2>{prefs.showTotals ? "Punktestand" : "Spieler"}</h2>
          <table>
            <thead>
              <tr>
                <th>Spieler</th>
                <th className="solo">Solo</th>
                {prefs.showTotals && <th className="num">Punkte</th>}
              </tr>
            </thead>
            <tbody>
              {order.map((p) => (
                <tr key={p.name} className={p.me ? "mine" : ""}>
                  <td>
                    {p.name}
                    {p.out && <span className="small"> setzt aus</span>}
                  </td>
                  <td className="solo">
                    {p.soli > 0
                      ? p.soli > 1
                        ? `${p.soli}×`
                        : "gespielt"
                      : "–"}
                  </td>
                  {prefs.showTotals && (
                    <td className="num">
                      {formatPoints(p.total)}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="next">
            {dealWord === 'Runde' ? 'Diese Runde' : 'Dieses Spiel'}: {info.now}
            {info.next && (
              <>
                <br />
                {dealWord === 'Runde' ? 'Nächste Runde' : 'Nächstes Spiel'}: {info.next}
              </>
            )}
            {s.settings.rules.bock && (s.bockLeft ?? 0) > 0 && (
              <>
                <br />
                Bock: noch {s.bockLeft} {s.bockLeft === 1 ? dealWord : dealWord === 'Runde' ? 'Runden' : 'Spiele'} doppelt
              </>
            )}
          </p>
          {s.games.length > 0 && (
            <details>
              <summary>Bisherige {dealWord === 'Runde' ? 'Runden' : 'Spiele'} ({s.games.length})</summary>
              <ol className="history">
                {s.games
                  .slice()
                  .reverse()
                  .map((sg, i) => {
                    const seat = sg.seatPlayers.indexOf(myPlayer(table));
                    const pts = sg.report.result.scores[seat] ?? null;
                    return (
                      <li key={i} value={s.games.length - i}>
                        {contractLabel(sg.report.contract, (x) =>
                          x === seat
                            ? "Du"
                            : s.players[sg.seatPlayers[x]!]!.name,
                        )}
                        {prefs.showTotals && !isSpectator(table) && (
                          <span
                            className={`num ${pts !== null && pts > 0 ? "plus" : pts !== null && pts < 0 ? "minus" : ""}`}
                          >
                            {pts === null ? "ausgesetzt" : pts > 0 ? `+${pts}` : pts}
                          </span>
                        )}
                      </li>
                    );
                  })}
              </ol>
            </details>
          )}
          <button className="link" onClick={() => setStats("runde")}>
            Statistik
          </button>
          {stats && <StatsDialog s={s} me={myPlayer(table)} initial={stats} onClose={() => setStats(null)} />}
          <details>
            <summary>Regeln an diesem Tisch{presetName ? ` (${presetName})` : ''}</summary>
            <ul className="small rules-summary">
              {[
                ...rulesSummary(s.settings.rules),
                ...(s.players.filter((p) => !p.computer).length > 1 || (s.settings.rules.tipsPlayers ?? []).length > 0
                  ? [
                      `Tipps: ${(s.settings.rules.tipsPlayers ?? []).map((p) => s.players[p]?.name).filter(Boolean).join(', ') || 'für niemanden'}`,
                      `Gewinnchance: ${(s.settings.rules.winChancePlayers ?? []).map((p) => s.players[p]?.name).filter(Boolean).join(', ') || 'für niemanden'}`,
                    ]
                  : []),
              ].map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </details>
        </>
      )}
    </aside>
  );
}

type StatsTab = "runde" | "alle" | "verlauf" | "rang" | "staerke" | "jahr";

/** Statistik: dieses Spiel oder alle Spiele (auch am Rundenende aufrufbar). */
export function StatsDialog({ s, me = 0, initial = "runde", onClose }: { s: SessionState; /** Welcher Teilnehmer du bist (online nicht immer der erste). */ me?: number; initial?: StatsTab; onClose: () => void }) {
  const [tab, setTab] = useState<StatsTab>(initial);
  return (
    <Dialog title="Statistik" wide onClose={onClose}>
      <div className="row tabs">
        <button className={tab === "runde" ? "primary" : ""} onClick={() => setTab("runde")}>
          Dieses Spiel
        </button>
        <button className={tab === "alle" ? "primary" : ""} onClick={() => setTab("alle")}>
          Alle Spiele
        </button>
        <button className={tab === "verlauf" ? "primary" : ""} onClick={() => setTab("verlauf")}>
          Verlauf
        </button>
        <button className={tab === "rang" ? "primary" : ""} onClick={() => setTab("rang")}>
          Rangliste
        </button>
        <button className={tab === "staerke" ? "primary" : ""} onClick={() => setTab("staerke")}>
          Einschätzung
        </button>
        <button className={tab === "jahr" ? "primary" : ""} onClick={() => setTab("jahr")}>
          Jahresrückblick
        </button>
      </div>
      {tab === "verlauf" ? (
        <Loading fallback={<p className="small">Lädt …</p>}>
          <HistoryView />
        </Loading>
      ) : tab === "jahr" ? (
        <Loading fallback={<p className="small">Lädt …</p>}>
          <YearView />
        </Loading>
      ) : tab === "staerke" ? (
        <Loading fallback={<p className="small">Lädt …</p>}>
          <StrengthView />
        </Loading>
      ) : tab === "rang" ? (
        <Loading fallback={<p className="small">Lädt …</p>}>
          <RatingView s={s} />
        </Loading>
      ) : (
        <StatsView key={tab} stats={tab === "runde" ? sessionStats(s, "Du", me) : s.finished ? loadStats() : mergeStats(loadStats(), sessionStats(unbookedPart(s), "Du", me))} />
      )}
      {tab === "alle" && (
        <AccuracyAverage />
      )}
      <div className="row end">
        <button className="primary" onClick={onClose}>
          Schließen
        </button>
      </div>
    </Dialog>
  );
}
