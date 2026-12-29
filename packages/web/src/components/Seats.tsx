import { type ReactNode, useContext } from 'react';
import { type GameState, type Party, type Seat, cardId, cardLabel, dealerOf, knownParty, sortHand } from '@doppelkopf/engine';
import { LEVEL_HINT, LEVEL_LABEL } from './Setup';
import { type Table, levelOf, levelTargets } from '../useTable';
import { type BotLevel, BOT_LEVELS } from '@doppelkopf/engine';
import { LevelMenu } from './LevelMenu';
import { SOLO_LABEL, announcementLabel, partyLabel } from '../labels';
import { SeatEmoji } from './Emojis';
import { PartyMark, partyClass } from './PartyMark';
import { PrefsCtx } from '../prefs-context';
import { winnerOf } from '../net/redact';
import { isSpectator } from '../table-logic';
import { POS, backSrc, bottomSeat, cardSrc, isOpenSeat, leadSeatOf, myPlayer, nameOf, playerName, posOf, sittersOf } from '../table-info';

const FINDING_SHORT = { erster: 'erster Stich', fehl: 'Fehlstich', trumpf: 'Trumpfstich' } as const;

/** Was dieser Spieler im laufenden Spiel Besonderes ist (Hochzeit, Solo, Armut). */
function roleLabel(g: GameState, seat: Seat): string | null {
  const c = g.contract;
  if (!c) return null;
  if (g.bonn?.seat === seat) return 'Pik Dame · allein';
  // „Bonn spezial“: Wer vorher allein oder zu zweit Re war, spielt jetzt mit den anderen.
  if (c.type === 'hochzeit' && c.dissolved) return null;
  if (c.type === 'hochzeit' && c.hochzeiter === seat && c.finding === null) return 'Hochzeit';
  if (c.type === 'hochzeit' && c.hochzeiter === seat) return c.clarifiedAtTrick !== null && c.partner === null ? 'Hochzeit (allein)' : `Hochzeit · ${FINDING_SHORT[c.finding ?? 'erster']}`;
  if (c.type === 'solo' && c.soloist === seat) return SOLO_LABEL[c.kind];
  if (c.type === 'armut' && c.poor === seat) return 'Armut';
  if (c.type === 'armut' && c.partner === seat) return 'nimmt Armut';
  // Neu geben: Hier wird aufgedeckt, was gemeldet war.
  if (c.type === 'geschmissen' && c.seat === seat) return c.reason === 'schmeissen' ? 'Schmeißen' : 'Armut';
  return null;
}

/**
 * Was dieser Spieler nach der Abfrage gemeldet hatte, wenn es nicht gespielt wird. Welcher Vorbehalt
 * überstimmt wurde, bleibt verdeckt, auch gegen Computer.
 */
export function passedReservation(g: GameState, seat: Seat): 'gesund' | 'Vorbehalt' | null {
  const r = g.reservations[seat];
  if (g.phase === 'reservations' || !g.contract || !r || winnerOf(g.contract) === seat) return null;
  return r.type === 'gesund' ? 'gesund' : 'Vorbehalt';
}

/**
 * Schild mit der Meldung eines Spielers; der gespielte Vorbehalt ist aufgedeckt („Damensolo“).
 * Wer selbst einen Vorbehalt hatte (etwa eine Hochzeit) und die Armut nimmt, behält beide Schilder.
 */
export function ReservationBadge({ g, seat }: { g: GameState; seat: Seat }) {
  const role = roleLabel(g, seat);
  if (role) {
    const own = <span className="badge role">{role}</span>;
    if (g.contract?.type !== 'armut' || passedReservation(g, seat) !== 'Vorbehalt') return own;
    return (
      <span className="badges">
        <span className="badge vb">Vorbehalt</span>
        {own}
      </span>
    );
  }
  const r = g.reservations[seat];
  const said = g.phase === 'reservations' ? r && (r.type === 'gesund' ? 'gesund' : 'Vorbehalt') : passedReservation(g, seat);
  return said && <span className={`badge ${said === 'gesund' ? 'quiet' : 'vb'}`}>{said}</span>;
}

/** Partei, soweit der Betrachter sie kennt. Zuschauer bekommen schon genau die Parteien geschickt, die sie sehen dürfen. */
const partyOf = (g: GameState, seat: Seat, viewer: Seat, spectator: boolean): Party | null => (spectator ? (g.parties[seat] ?? null) : knownParty(g, viewer, seat));

/** Haben beide Parteien angesagt, zeigt die Nummer die Reihenfolge. */
const orderOf = (g: GameState, a: GameState['announcements'][number]): string => (new Set(g.announcements.map((x) => x.party)).size > 1 ? `${g.announcements.indexOf(a) + 1}.` : '');

/** `marked`: Partei und Ansagen stehen schon als Schild oder Siegel am Namen, hier nur noch alles Weitere. */
export function Badges({ g, seat, viewer, marked = false }: { g: GameState; seat: Seat; viewer: Seat; marked?: boolean }) {
  const party = marked ? null : partyOf(g, seat, viewer, false);
  const anns = marked ? [] : g.announcements.filter((a) => a.seat === seat);
  const leadSeat = leadSeatOf(g);
  const beforeFirstCard = g.tricks.length === 0 && (g.currentTrick?.plays.length ?? 0) === 0 && g.phase !== 'finished';
  return (
    <span className="badges">
      <ReservationBadge g={g} seat={seat} />
      {party && g.phase !== 'reservations' && !anns.some((a) => a.level === 're-kontra') && <span className={`badge ${party}`}>{partyLabel(party)}</span>}
      {anns.map((a, i) => (
        <span key={i} className="badge said">
          {[announcementLabel(a.level, a.party), orderOf(g, a)].filter(Boolean).join('\u00a0')}
        </span>
      ))}
      {beforeFirstCard && seat === leadSeat && <span className="badge lead">kommt raus</span>}
    </span>
  );
}

export function SeatInfo({ table, seat, active, onLevel }: { table: Table; seat: Seat; active: boolean; onLevel?: (player: number, level: BotLevel) => void }) {
  const player = table.next.seatPlayers[seat]!;
  const canPick = !!onLevel && seat !== table.human && levelTargets(table).includes(player);
  const g = table.game;
  const won = g.tricks.filter((t) => t.winner === seat);
  const showTricks = g.config.rules.showTrickCount !== false;
  const showEyes = g.config.rules.showLiveEyes === true;
  const { partyStyle, partyCall } = useContext(PrefsCtx);
  // Während der Vorbehalte und beim Neugeben gibt es noch keine Parteien.
  const shown = g.phase !== 'reservations' && !!g.contract && g.contract.type !== 'geschmissen';
  const party = shown ? partyOf(g, seat, table.human, isSpectator(table)) : null;
  // Am Namen steht nur die höchste Absage, sie schließt die früheren ein; alle stehen in der Liste „Ansagen“.
  const last = g.announcements.filter((a) => a.seat === seat).at(-1);
  const said = !!last;
  const call = last && { text: last.level === 're-kontra' ? '' : announcementLabel(last.level, last.party), order: orderOf(g, last) };
  return (
    <div className={`seatinfo${active ? ' active' : ''} ${partyClass(partyStyle, party, said)}`}>
      {party && <PartyMark look={partyStyle} party={party} said={said} call={call} showCall={partyCall} />}
      <span className="seat-body">
        <strong>{nameOf(table, seat)}</strong>
        <SeatEmoji player={table.next.seatPlayers[seat]} />
        {canPick ? (
          <LevelMenu name={nameOf(table, seat)} level={levelOf(table, seat)} pending={table.pendingLevels?.[player]} levels={BOT_LEVELS} labels={LEVEL_LABEL} hints={LEVEL_HINT} onPick={(l) => onLevel!(player, l)} />
        ) : (
          seat !== table.human && table.session.players[player]?.level && <span className="lvl">{LEVEL_LABEL[levelOf(table, seat)]}</span>
        )}
        {/* Ab 5 am Tisch gibt jemand, der aussetzt (steht in der Kopfzeile). */}
        {table.session.players.length <= 4 && g.config.dealer === seat && <span className="dealer" title="Geber">G</span>}
        {(showTricks || (showEyes && seat === table.human && won.length > 0)) && (
          <span className="tricks">
            {showTricks && `${won.length} ${won.length === 1 ? 'Stich' : 'Stiche'}`}
            {showTricks && showEyes && seat === table.human && won.length > 0 && ' · '}
            {showEyes && seat === table.human && won.length > 0 && `${won.reduce((s, t) => s + t.eyes, 0)} Punkte`}
          </span>
        )}
        <Badges g={g} seat={seat} viewer={table.human} marked />
      </span>
    </div>
  );
}

/** Gegner mit verdeckten Karten, im Tutorial auf Wunsch mit offenen. */
export function Opponent({ table, seat, active, open = false, onLevel }: { table: Table; seat: Seat; active: boolean; open?: boolean; onLevel?: (player: number, level: BotLevel) => void }) {
  const g = table.game;
  return (
    <div className={`opp ${POS[posOf(seat, bottomSeat(table))]}`}>
      <SeatInfo table={table} seat={seat} active={active} onLevel={onLevel} />
      {open || isOpenSeat(table, seat) ? <OpenHand table={table} seat={seat} /> : <Backs n={g.hands[seat]!.length} />}
    </div>
  );
}

function OpenHand({ table, seat, fan = false }: { table: Table; seat: Seat; fan?: boolean }) {
  const g = table.game;
  const scheme = g.contract?.type === 'solo' ? g.contract.kind : 'karo';
  return (
    <div className={`openhand${fan ? ' fan' : ''}`} role="group" aria-label={`Karten von ${nameOf(table, seat)}`}>
      {sortHand(g.hands[seat]!, scheme, g.schweine).map((c) => {
        const img = <img key={cardId(c)} src={cardSrc(c)} alt={cardLabel(c)} title={cardLabel(c)} />;
        return fan ? <span key={cardId(c)}>{img}</span> : img;
      })}
    </div>
  );
}

function Backs({ n }: { n: number }) {
  return (
    <div className="backs" role="img" aria-label={`${n} Karten`}>
      {Array.from({ length: n }, (_, i) => (
        <img key={i} src={backSrc()} alt="" />
      ))}
    </div>
  );
}

/** Statt der eigenen Hand, wenn man aussetzt oder nur zuschaut (dann `look`: Auswahl der offenen Karten): Hinweis, Spieler auf dem unteren Platz und (gegen Computer) Vorspulen. */
export function Watching({ table, active, onLevel, onSkip, skipping, tools, look }: { table: Table; active: boolean; onLevel?: (player: number, level: BotLevel) => void; onSkip?: () => void; skipping?: boolean; tools?: ReactNode; look?: ReactNode }) {
  const g = table.game;
  const seat = bottomSeat(table);
  const gives = dealerOf(table.session.players.length, table.next.seatPlayers) === myPlayer(table);
  return (
    <div className="me watching">
      <SeatInfo table={table} seat={seat} active={active} onLevel={onLevel} />
      {isOpenSeat(table, seat) ? <OpenHand table={table} seat={seat} fan /> : <Backs n={g.hands[seat]!.length} />}
      <div className="sitout">
        {look ?? <span>{gives ? 'Du gibst und setzt diesmal aus.' : 'Du setzt diesmal aus.'}</span>}
        {onSkip && g.phase !== 'finished' && (
          <button onClick={onSkip} disabled={skipping}>
            {skipping ? 'Wird vorgespult …' : '⏩ Bis zum Ergebnis vorspulen'}
          </button>
        )}
        {tools}
      </div>
    </div>
  );
}

/** Kopfzeile ab 5 am Tisch: wer in diesem Spiel aussetzt (mit Emoji, sie sitzen ja nicht am Tisch). */
export function SitOutInfo({ table }: { table: Table }) {
  const out = sittersOf(table);
  if (!out.length || table.session.finished) return null;
  const giver = dealerOf(table.session.players.length, table.next.seatPlayers);
  return (
    <span className="sitout-info">
      {out.length === 1 ? 'Setzt aus: ' : 'Setzen aus: '}
      {out.map((p, i) => (
        <span key={p}>
          {i > 0 && ', '}
          {playerName(table, p)}
          {p === giver && (p === myPlayer(table) ? ' (gibst)' : ' (gibt)')}
          <SeatEmoji player={p} />
        </span>
      ))}
    </span>
  );
}
