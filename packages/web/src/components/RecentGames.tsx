/** „Letzte Spiele“ im eigenen Profil: die Liste und ein einzelnes Spiel, oben das Replay, darunter der Bericht. */
import { useMemo, useState } from 'react';
import { shortDateTime } from '../format';
import { GameReplay } from '../games/saved/GameReplay';
import { viewOf } from '../games/saved/hand';
import { type AnyGame, type GameHand, type HandKind, isGameHand } from '../games/saved/types';
import type { SkatDeck } from '../games/skat/cards';
import { useSkatPrefs } from '../games/skat/skat-prefs';
import { formatPoints } from '../points';
import { GAME_NAME, GAME_TEXT } from '../profile-rows';
import { RECENT_MAX, type RecentGame, loadRecent } from '../recent-games';
import { nameIn, playedGame, summarize } from '../saved-hands';
import type { SharedGame } from '../share';
import { faceSrc } from '../table-info';
import { ResultView } from './Results';
import { SaveHandButton } from './SaveHand';
import { ShareButton } from './Share';

/** So viele stehen zuerst da, der Rest kommt auf Knopfdruck. */
const FIRST = 5;

const when = (t: number) => shortDateTime(new Date(t).toISOString());
const gameName = (kind: HandKind | 'doppelkopf') => (kind === 'bauernskat' ? 'Bauernskat' : GAME_NAME[kind]);
const cardOf = (kind: HandKind | 'doppelkopf') => faceSrc(GAME_TEXT[kind === 'bauernskat' ? 'skat' : kind].card);

interface Row {
  kind: HandKind | 'doppelkopf';
  title: string;
  score: string;
  /** Größer null: gut für mich, kleiner null: schlecht, sonst neutral. */
  sign: number;
  others: string[];
}

/** Zeile der Liste; null: Das Spiel lässt sich mit der heutigen Version nicht mehr nachspielen. */
function rowOf(t: number, game: AnyGame, deck: SkatDeck): Row | null {
  try {
    if (!isGameHand(game)) {
      const { kind, points, others } = summarize({ id: '', t, game, tries: [] });
      return { kind: 'doppelkopf', title: kind, score: formatPoints(points), sign: points, others };
    }
    const { title, score, value } = viewOf({ ...game, deck });
    // Nur bei diesen Spielen ist der Vergleichswert eine Punktzahl mit Vorzeichen.
    const signed = game.kind === 'skat' || game.kind === 'bauernskat' || game.kind === 'schafkopf';
    return { kind: game.kind, title, score, sign: signed ? value : 0, others: game.names.slice(1) };
  } catch {
    return null;
  }
}

/** `since`: Was davor war, gehört zu einem anderen Konto. */
export function RecentGames({ since, onOpen }: { since: number; onOpen: (r: RecentGame) => void }) {
  const [{ deck }] = useSkatPrefs();
  const [all, setAll] = useState(false);
  const rows = useMemo(
    () =>
      loadRecent().flatMap((r) => {
        const row = r.t > since ? rowOf(r.t, r.game, deck) : null;
        return row ? [{ r, row }] : [];
      }),
    [since, deck],
  );
  return (
    <section className="pf pf-recent" aria-label="Letzte Spiele">
      <div>
        <h3>Letzte Spiele</h3>
        {!rows.length && <p>Hier stehen deine nächsten Spiele auf diesem Gerät, jedes mit Replay und Bericht.</p>}
        {rows.length > 0 && (
          <div className="pf-games">
            {rows.slice(0, all ? undefined : FIRST).map(({ r, row }) => (
              <div key={r.t}>
                <button className="pf-game" onClick={() => onOpen(r)}>
                  <img src={cardOf(row.kind)} alt="" />
                  <span>
                    <b>{row.kind === 'doppelkopf' ? row.title : `${gameName(row.kind)}: ${row.title}`}</b>
                    <span>
                      {when(r.t)}, mit {row.others.join(', ')}
                    </span>
                  </span>
                  <b className={`pf-right ${row.sign > 0 ? 'plus' : row.sign < 0 ? 'minus' : ''}`}>{row.score}</b>
                </button>
              </div>
            ))}
          </div>
        )}
        {rows.length > 0 && <p className="small">Höchstens die letzten {RECENT_MAX}, auf diesem Gerät gespielt.</p>}
        {!all && rows.length > FIRST && <button onClick={() => setAll(true)}>Alle {rows.length} anzeigen</button>}
      </div>
    </section>
  );
}

export function RecentGameView({ recent: { t, game }, onClose }: { recent: RecentGame; onClose: () => void }) {
  return isGameHand(game) ? <OtherGame t={t} hand={game} onClose={onClose} /> : <DokoGame t={t} game={game} onClose={onClose} />;
}

function DokoGame({ t, game, onClose }: { t: number; game: SharedGame; onClose: () => void }) {
  const s = useMemo(() => playedGame(game), [game]);
  return (
    <ResultView
      result={s.result!}
      contract={s.contract}
      name={nameIn(game)}
      human={game.human}
      tricks={s.tricks}
      game={s}
      note={`Gespielt am ${when(t)}.`}
      button="Zurück zum Profil"
      onClose={onClose}
      escapable
      replayOnTop
      extra={
        <>
          <SaveHandButton game={() => game} />
          <ShareButton game={() => game} />
        </>
      }
    />
  );
}

function OtherGame({ t, hand, onClose }: { t: number; hand: GameHand; onClose: () => void }) {
  const [{ deck }] = useSkatPrefs();
  const h = useMemo(() => ({ ...hand, deck }), [hand, deck]);
  const { text, rows } = useMemo(() => viewOf(h), [h]);
  const report = (
    <section className="hand-report" aria-label="Bericht">
      <h3>Bericht</h3>
      <p>{text}</p>
      <table className="pf-rows">
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
  return <GameReplay hand={h} title={`${gameName(h.kind)} vom ${when(t)}`} report={report} onClose={onClose} />;
}
