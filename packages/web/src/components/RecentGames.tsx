/** „Letzte Spiele“ im eigenen Profil: ganze Spiele, aufgeklappt ihre Runden, und eine einzelne Runde, oben das Replay, darunter der Bericht. */
import { useMemo, useState } from 'react';
import { decimal, shortDateTime, signed } from '../format';
import { GameReplay } from '../games/saved/GameReplay';
import { viewOf } from '../games/saved/hand';
import { type GameHand, type HandKind, isGameHand } from '../games/saved/types';
import type { SkatDeck } from '../games/skat/cards';
import { useSkatPrefs } from '../games/skat/skat-prefs';
import { formatPoints } from '../points';
import { GAME_NAME, GAME_TEXT } from '../profile-rows';
import { type RecentRound, loadRounds, wholeGames } from '../recent-games';
import { nameIn, playedGame, summarize } from '../saved-hands';
import type { SharedGame } from '../share';
import { faceSrc } from '../table-info';
import { loadYearRounds } from '../year';
import { ResultView } from './Results';
import { SaveHandButton } from './SaveHand';
import { ShareButton } from './Share';

/** So viele stehen zuerst da, der Rest kommt auf Knopfdruck. */
const FIRST = 5;

const when = (t: number) => shortDateTime(new Date(t).toISOString());
const gameName = (kind: HandKind | 'doppelkopf') => (kind === 'bauernskat' ? 'Bauernskat' : GAME_NAME[kind]);
const cardOf = (kind: HandKind | 'doppelkopf') => faceSrc(GAME_TEXT[kind === 'bauernskat' ? 'skat' : kind].card);

/** Was die Werte der Runden zusammengezählt ergeben. */
const SUM_LABEL: Record<HandKind | 'doppelkopf', (sum: number) => string> = {
  doppelkopf: formatPoints,
  skat: signed,
  bauernskat: signed,
  schafkopf: signed,
  stiche: (n) => `${decimal(n)} ${n === 1 ? 'Punkt' : 'Punkte'}`.replace('-', '−'),
  maumau: (n) => `${n} minus`,
  romme: (n) => `${n} minus`,
  schwimmen: (n) => (n === 1 ? '1 Leben weg' : `${n} Leben weg`),
};
/** Nur bei diesen Spielen ist Plus gut und Minus schlecht. */
const PLUS_MINUS: readonly string[] = ['doppelkopf', 'skat', 'bauernskat', 'schafkopf'];

interface Row {
  r: RecentRound;
  title: string;
  score: string;
  /** Größer null: gut für mich, kleiner null: schlecht, sonst neutral. */
  sign: number;
  /** Trägt so viel zum Ergebnis des ganzen Spiels bei. */
  adds: number;
  others: string[];
}

/** Eine Runde; null: Sie lässt sich mit der heutigen Version nicht mehr nachspielen. */
function rowOf(r: RecentRound, deck: SkatDeck): Row | null {
  const { t, game } = r;
  try {
    if (!isGameHand(game)) {
      const { kind, points, others } = summarize({ id: '', t, game, tries: [] });
      return { r, title: kind, score: formatPoints(points), sign: points, adds: points, others };
    }
    const { title, score, value } = viewOf({ ...game, deck });
    const { kind } = game;
    // Beim Schwimmen steht im Vergleichswert, ob das Leben blieb (siehe hand.ts); Minuspunkte zählen dort negativ.
    const adds = kind === 'schwimmen' ? (value < 100 ? 1 : 0) : kind === 'maumau' || kind === 'romme' ? Math.abs(value) : value;
    return { r, title, score, sign: PLUS_MINUS.includes(kind) ? value : 0, adds, others: game.names.slice(1) };
  } catch {
    return null;
  }
}

interface WholeGame {
  key: number;
  /** Ende der letzten Runde. */
  t: number;
  kind: HandKind | 'doppelkopf';
  rows: Row[];
  score: string;
  sign: number;
  others: string[];
}

function gameOf(rounds: readonly RecentRound[], deck: SkatDeck): WholeGame | null {
  const rows = rounds.flatMap((r) => rowOf(r, deck) ?? []);
  const last = rows.at(-1);
  if (!last) return null;
  const kind = isGameHand(last.r.game) ? last.r.game.kind : 'doppelkopf';
  // Im Endstand einer Doppelkopfrunde stecken auch die Strafen für fehlende Pflichtsoli.
  const year = kind === 'doppelkopf' && last.r.party ? loadYearRounds().find((y) => y.id === last.r.party && y.done) : undefined;
  const sum = year?.totals?.[year.me] ?? rows.reduce((n, x) => n + x.adds, 0);
  return { key: rows[0]!.r.t, t: last.r.t, kind, rows, score: SUM_LABEL[kind](sum), sign: PLUS_MINUS.includes(kind) ? sum : 0, others: [...new Set(rows.flatMap((x) => x.others))] };
}

const tone = (sign: number) => `pf-right ${sign > 0 ? 'plus' : sign < 0 ? 'minus' : ''}`;

/** `since`: Was davor war, gehört zu einem anderen Konto. */
export function RecentGames({ since, onOpen }: { since: number; onOpen: (r: RecentRound) => void }) {
  const [{ deck }] = useSkatPrefs();
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const played = useMemo(() => wholeGames(loadRounds().filter((r) => r.t > since)), [since]);
  // Nachgespielt wird nur, was zu sehen ist.
  const games = useMemo(() => played.slice(0, all ? undefined : FIRST).flatMap((g) => gameOf(g, deck) ?? []), [played, all, deck]);
  return (
    <section className="pf pf-recent" aria-label="Letzte Spiele">
      <div>
        <h3>Letzte Spiele</h3>
        {!games.length && <p>Hier stehen deine nächsten Spiele auf diesem Gerät, jede Runde mit Replay und Bericht.</p>}
        {games.length > 0 && (
          <div className="pf-games">
            {games.map((g) => (
              <div key={g.key}>
                <button className="pf-game" aria-expanded={open === g.key} onClick={() => setOpen(open === g.key ? null : g.key)}>
                  <img src={cardOf(g.kind)} alt="" />
                  <span>
                    <b>
                      {gameName(g.kind)}, {g.rows.length === 1 ? '1 Runde' : `${g.rows.length} Runden`}
                    </b>
                    <span>
                      {when(g.t)}, mit {g.others.join(', ')}
                    </span>
                  </span>
                  <b className={tone(g.sign)}>{g.score}</b>
                  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                    <path d={open === g.key ? 'M3 10l5-5 5 5' : 'M3 6l5 5 5-5'} />
                  </svg>
                </button>
                {open === g.key && (
                  <ol className="pf-rounds" aria-label="Runden">
                    {g.rows.map((x, i) => (
                      <li key={x.r.t}>
                        <button className="pf-game" onClick={() => onOpen(x.r)}>
                          <span className="pf-no">{x.r.no ?? i + 1}.</span>
                          <b>{x.title}</b>
                          <b className={tone(x.sign)}>{x.score}</b>
                        </button>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            ))}
          </div>
        )}
        {games.length > 0 && <p className="small">Tippe auf ein Spiel und dann auf eine Runde für Replay und Bericht. Hier steht nur, was du auf diesem Gerät gespielt hast.</p>}
        {!all && played.length > FIRST && <button onClick={() => setAll(true)}>Alle {played.length} anzeigen</button>}
      </div>
    </section>
  );
}

export function RecentGameView({ recent: { t, game }, onClose }: { recent: RecentRound; onClose: () => void }) {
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
