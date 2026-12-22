import { type ReactNode, useCallback, useState } from 'react';
import {
  type BauernAction,
  type BauernKind,
  type BauernSeat,
  type Card,
  type Stack,
  BAUERN_BOT_LEVELS,
  bauernVorhand,
  cardId,
  legalBauernDeclarations,
  legalBauernKontra,
  legalBauernPlays,
  otherBauernSeat,
  sameCard,
} from '@doppelkopf/skat-engine';
import { UpdateHint } from '../../components/UpdateHint';
import { BACK } from '../../table-info';
import { type SkatDeck, skatCardLabel } from './cards';
import { bauernResultText, kindName, minus, signed } from './labels';
import { type BauernTable, BAUERN_BOT_NAME, BAUERN_MORE_GAMES, bauernAct, bauernBotMove, bauernDelay, bauernFinished, bauernLastCard, bauernNextGame, bauernPlayOn, queueBauernLevel } from './skat-table';
import { BAUERN_LEVEL_LABEL } from './SkatSetup';
import { LevelMenu } from '../../components/LevelMenu';
import { CardImg } from './SkatScreen';
import { TrickZone, shownTrick } from './TrickZone';
import { useBotLoop, useLastCard } from './useBotLoop';

/** Vor der Ansage sind nur die ersten vier offenen Karten jedes Spielers ausgeteilt. */
const visibleTop = (g: BauernTable['game'], i: number): boolean => g.phase !== 'declare' || i < 4;

function StackView({ st, show, deck, onPlay, playable, dim }: { st: Stack; show: boolean; deck: SkatDeck; onPlay?: () => void; playable?: boolean; dim?: boolean }) {
  const open = st.top ?? (st.bottomOpen ? st.bottom : null);
  const label = open && show ? skatCardLabel(open, deck) : st.bottom || st.top ? 'verdeckt' : 'leer';
  return (
    <div className="stack">
      {st.bottom && (st.top || !st.bottomOpen) && <img className="under" src={BACK} alt="" />}
      {open &&
        (onPlay ? (
          <button className={`card ${playable ? 'playable' : dim ? 'dim' : ''}`} disabled={!playable} aria-label={label} onClick={onPlay}>
            {show ? <CardImg card={open} deck={deck} /> : <img src={BACK} alt="" />}
          </button>
        ) : (
          <span role="img" aria-label={label} className="card">
            {show ? <CardImg card={open} deck={deck} /> : <img src={BACK} alt="" />}
          </span>
        ))}
    </div>
  );
}

/** Bauernskat gegen den Computer an diesem Gerät. */
export function BauernScreen({ table, setTable, deck, paused, tempo = 1, onNew }: { table: BauernTable; setTable: (t: BauernTable) => void; deck: SkatDeck; paused: boolean; tempo?: number; onNew: () => void }) {
  useBotLoop(table, paused, bauernBotMove, (a) => setTable(bauernAct(table, a)), (t) => bauernDelay(t.game) * tempo);
  useLastCard(table, paused, bauernLastCard, (a) => setTable(bauernAct(table, a)));
  return (
    <BauernBoard
      table={table}
      opponent={BAUERN_BOT_NAME}
      act={(a) => setTable(bauernAct(table, a))}
      onNext={() => setTable(bauernNextGame(table))}
      deck={deck}
      // Neue Stärke gilt erst ab dem nächsten Geben.
      opponentTools={<LevelMenu name={BAUERN_BOT_NAME} level={table.level} pending={table.pendingLevel} levels={BAUERN_BOT_LEVELS} labels={BAUERN_LEVEL_LABEL} onPick={(l) => setTable(queueBauernLevel(table, l))} />}
      end={<PlayOnAlone onNew={onNew} onMore={(n) => setTable(bauernPlayOn(table, n))} />}
    />
  );
}

export interface BauernBoardProps {
  table: BauernTable;
  /** Eigener Sitz (liegt unten). */
  me?: BauernSeat;
  /** Name des Gegners. */
  opponent: string;
  act: (a: BauernAction) => void;
  onNext: () => void;
  /** Online: Man hat schon „weiter“ gedrückt und wartet auf den anderen. */
  nextLabel?: string;
  /** Online: Nach der Ansage wartet die erste Karte kurz, falls der Gegner Kontra sagt. */
  kontraWait?: boolean;
  deck: SkatDeck;
  opponentTools?: ReactNode;
  /** Knöpfe nach dem Ende der Partie. */
  end: ReactNode;
}

/** Der Tisch selbst: Anzeige und eigene Züge, ohne Computer und ohne Speichern. */
export function BauernBoard({ table, me = 0, opponent, act, onNext, nextLabel, kontraWait = false, deck, opponentTools, end }: BauernBoardProps) {
  const g = table.game;
  const other = otherBauernSeat(me);
  const name = useCallback((s: number) => (s === me ? 'Du' : opponent), [me, opponent]);
  const myTurn = g.turn === me;
  const legal = myTurn && !kontraWait ? legalBauernPlays(g) : [];
  const { plays, last, showingLast } = shownTrick(g);

  let status = '';
  if (g.phase === 'playing') status = showingLast ? `Stich an ${last.winner === me ? 'dich' : opponent} (${last.eyes} Augen). ` : '';
  if (g.phase !== 'finished') status += myTurn ? (g.phase === 'declare' ? 'Du sagst an.' : kontraWait ? `${opponent} kann noch Kontra sagen …` : 'Du bist dran.') : kontraWait ? 'Du kannst jetzt noch Kontra sagen.' : `${opponent} überlegt …`;

  const contract = g.kind ? (g.kind === 'ramsch' ? 'Ramsch' : `${name(g.declarer!)} ${g.declarer === me ? 'spielst' : 'spielt'} ${kindName(g.kind as BauernKind, deck)}`) : '';
  return (
    <main className="layout skat-layout">
      <section className="table bauern" aria-label="Spieltisch">
        <div className="skat-info" aria-live="polite">
          <span>
            {bauernFinished(table) ? `Partie beendet nach ${table.history.length} Spielen` : `Spiel ${table.history.length + 1}${table.games ? ` von ${table.games}` : ''}`}
          </span>
          <UpdateHint />
          <span>
            Stand: Du {minus(table.totals[me])} · {opponent} {minus(table.totals[other])}
          </span>
          {contract && <span className="contract">{contract}</span>}
          {g.kontra.map((k, i) => (
            <span key={i} className={`badge ${k === 'kontra' ? 'kontra' : 're'}`}>
              {k === 'kontra' ? 'Kontra' : 'Re'}
            </span>
          ))}
        </div>
        <div className="opp top">
          <div className={`seatinfo ${g.turn === other ? 'active' : ''}`}>
            <b>{opponent}</b>
            {opponentTools}
            <span className="badges">{bauernVorhand(g) === other && <span className="badge quiet">Vorhand</span>}</span>
            <span className="tricks">{g.tricks.filter((t) => t.winner === other).length} Stiche</span>
          </div>
          <div className="stacks" aria-label={`Stapel von ${opponent}`}>
            {g.stacks[other]!.map((st, i) => (
              <StackView key={i} st={st} show={visibleTop(g, i)} deck={deck} />
            ))}
          </div>
        </div>
        <TrickZone
          plays={plays}
          showingLast={showingLast}
          best={showingLast ? plays.findIndex((p) => p.seat === last.winner) : null}
          place={(seat) => (seat === me ? 'bottom' : 'top')}
          name={name}
          deck={deck}
          className="two"
          status={status}
          trickNo={g.phase === 'playing' ? Math.min(g.tricks.length + 1, 16) : null}
        />
        <div className="me">
          <BauernPanel table={table} me={me} act={act} onNext={onNext} nextLabel={nextLabel} deck={deck} name={name} end={end} />
          <div className="stacks mine" role="group" aria-label="Deine Stapel">
            {g.stacks[me]!.map((st, i) => {
              const open = st.top ?? (st.bottomOpen ? st.bottom : null);
              const playable = !!open && legal.some((c: Card) => sameCard(c, open));
              return (
                <StackView
                  key={i}
                  st={st}
                  show={visibleTop(g, i)}
                  deck={deck}
                  playable={playable}
                  dim={g.phase === 'playing' && myTurn && !kontraWait && !playable}
                  onPlay={() => playable && open && act({ type: 'play', seat: me, card: cardId(open) })}
                />
              );
            })}
          </div>
          <div className={`seatinfo ${myTurn ? 'active' : ''}`}>
            <b>Du</b>
            <span className="badges">{bauernVorhand(g) === me && <span className="badge quiet">Vorhand</span>}</span>
            <span className="tricks">{g.tricks.filter((t) => t.winner === me).length} Stiche</span>
          </div>
        </div>
      </section>
    </main>
  );
}

/** Nach dem Ende der Partie gegen den Computer: neue Partie oder gleich weiterspielen. */
function PlayOnAlone({ onNew, onMore }: { onNew: () => void; onMore: (games: number) => void }) {
  const [more, setMore] = useState(6);
  return (
    <div className="row">
      <button className="primary" autoFocus onClick={onNew}>
        Neue Partie
      </button>
      <label>
        Noch{' '}
        <select aria-label="Weitere Spiele" value={more} onChange={(e) => setMore(Number(e.target.value))}>
          {BAUERN_MORE_GAMES.map((n) => (
            <option key={n} value={n}>
              {n} Spiele
            </option>
          ))}
        </select>
      </label>
      <button onClick={() => onMore(more)}>Doch weiterspielen</button>
    </div>
  );
}

function BauernPanel({ table, me, act, onNext, nextLabel, deck, name, end }: Pick<BauernBoardProps, 'table' | 'act' | 'onNext' | 'nextLabel' | 'deck' | 'end'> & { me: BauernSeat; name: (s: number) => string }) {
  const g = table.game;
  const other = otherBauernSeat(me);
  if (bauernFinished(table)) {
    const a = table.totals[me];
    const b = table.totals[other];
    return (
      <div className="panel skat-result" role="status">
        <p>
          <b>{a > b ? 'Du gewinnst die Partie' : a < b ? `${name(other)} gewinnt die Partie` : 'Unentschieden'}: {minus(a)} zu {minus(b)}.</b>
        </p>
        {end}
      </div>
    );
  }
  if (g.phase === 'finished') {
    const r = g.result!;
    const over = bauernFinished(bauernNextGameDry(table));
    return (
      <div className="panel skat-result" role="status">
        <p>
          <b>{bauernResultText(r, name, deck)}</b>
        </p>
        <p className="small">Für dich: {signed(r.scores[me])}.</p>
        <div className="row">
          <button className="primary" autoFocus disabled={!!nextLabel} onClick={onNext}>
            {nextLabel ?? (over ? 'Partie abschließen' : 'Nächstes Spiel')}
          </button>
        </div>
      </div>
    );
  }
  if (g.phase === 'playing') {
    const k = legalBauernKontra(g, me);
    if (!k.length) return null;
    return (
      <div className="announce">
        {k.map((level) => (
          <button key={level} className={`ann ${level === 'kontra' ? 'kontra' : 're'}`} onClick={() => act({ type: 'kontra', seat: me, level })}>
            {level === 'kontra' ? 'Kontra' : 'Re'}
          </button>
        ))}
      </div>
    );
  }
  if (g.turn !== me) return null;
  return (
    <div className="panel declare-panel">
      <p>{g.passed.length ? `${name(other)} hat gepasst. ` : ''}Was spielst du? Du siehst erst vier deiner Karten.</p>
      <div className="row" role="group" aria-label="Spielart">
        {legalBauernDeclarations(g).map((k) => (
          <button key={k} onClick={() => act({ type: 'declare', seat: me, kind: k })}>
            {kindName(k, deck)}
          </button>
        ))}
        {g.config.rules.passen && <button onClick={() => act({ type: 'pass', seat: me })}>Passe</button>}
      </div>
    </div>
  );
}

/** Wie viele Spiele nach diesem gezählt sind (ohne neu zu geben). */
const bauernNextGameDry = (t: BauernTable): BauernTable => ({ ...t, history: [...t.history, { kind: null, declarer: null, won: false, scores: [0, 0] }] });
