import { useCallback, useState } from 'react';
import {
  type BauernAction,
  type BauernKind,
  type BauernSeat,
  type BauernState,
  type Card,
  type Stack,
  BAUERN_BOT_LEVELS,
  bauernVorhand,
  cardId,
  cardsBeforeDeclaration,
  legalBauernDeclarations,
  legalBauernKontra,
  legalBauernPlays,
  sameCard,
} from '@doppelkopf/skat-engine';
import { UpdateHint } from '../../components/UpdateHint';
import { BACK } from '../../table-info';
import { type SkatDeck, skatCardLabel } from './cards';
import { bauernResultText, kindName, minus, signed } from './labels';
import { type BauernTable, BAUERN_BOT_NAME, BAUERN_MORE_GAMES, bauernAct, bauernBotMove, bauernFinished, bauernLastCard, bauernNextGame, bauernPlayOn, queueBauernLevel } from './skat-table';
import { BAUERN_LEVEL_LABEL } from './SkatSetup';
import { LevelMenu } from '../../components/LevelMenu';
import { CardImg } from './SkatScreen';
import { TrickZone, shownTrick } from './TrickZone';
import { useBotLoop, useLastCard } from './useBotLoop';

function bauernDelay(g: BauernState): number {
  if (g.phase === 'finished') return -1;
  if (g.phase === 'playing' && g.tricks.length > 0 && (g.currentTrick?.plays.length ?? 0) === 0) return 1300;
  return 750;
}

/** Vor der Ansage sind nur die ersten vier offenen Karten jedes Spielers ausgeteilt. */
function visibleTop(g: BauernState, seat: BauernSeat, i: number): boolean {
  if (g.phase !== 'declare') return true;
  return cardsBeforeDeclaration(g, seat).some((c) => g.stacks[seat]![i]!.top && sameCard(c, g.stacks[seat]![i]!.top!));
}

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

export function BauernScreen({ table, setTable, deck, paused, tempo = 1, onNew }: { table: BauernTable; setTable: (t: BauernTable) => void; deck: SkatDeck; paused: boolean; tempo?: number; onNew: () => void }) {
  const g = table.game;
  const name = useCallback((s: number) => (s === 0 ? 'Du' : BAUERN_BOT_NAME), []);
  const act = (a: BauernAction) => setTable(bauernAct(table, a));
  useBotLoop(table, paused, bauernBotMove, (a) => setTable(bauernAct(table, a)), (t) => bauernDelay(t.game) * tempo);
  useLastCard(table, paused, bauernLastCard, (a) => setTable(bauernAct(table, a)));
  const myTurn = g.turn === 0;
  const legal = myTurn ? legalBauernPlays(g) : [];
  const { plays, last, showingLast } = shownTrick(g);

  let status = '';
  if (g.phase === 'playing') status = showingLast ? `Stich an ${last.winner === 0 ? 'dich' : name(1)} (${last.eyes} Augen). ` : '';
  if (g.phase !== 'finished') status += myTurn ? (g.phase === 'declare' ? 'Du sagst an.' : 'Du bist dran.') : `${name(1)} überlegt …`;

  const contract = g.kind ? (g.kind === 'ramsch' ? 'Ramsch' : `${name(g.declarer!)} ${g.declarer === 0 ? 'spielst' : 'spielt'} ${kindName(g.kind as BauernKind, deck)}`) : '';
  return (
    <main className="layout skat-layout">
      <section className="table bauern" aria-label="Spieltisch">
        <div className="skat-info" aria-live="polite">
          <span>
            {bauernFinished(table) ? `Partie beendet nach ${table.history.length} Spielen` : `Spiel ${table.history.length + 1}${table.games ? ` von ${table.games}` : ''}`}
          </span>
          <UpdateHint />
          <span>
            Stand: Du {minus(table.totals[0])} · {name(1)} {minus(table.totals[1])}
          </span>
          {contract && <span className="contract">{contract}</span>}
          {g.kontra.map((k, i) => (
            <span key={i} className={`badge ${k === 'kontra' ? 'kontra' : 're'}`}>
              {k === 'kontra' ? 'Kontra' : 'Re'}
            </span>
          ))}
        </div>
        <div className="opp top">
          <div className={`seatinfo ${g.turn === 1 ? 'active' : ''}`}>
            <b>{name(1)}</b>
            {/* Neue Stärke gilt erst ab dem nächsten Geben. */}
            <LevelMenu name={BAUERN_BOT_NAME} level={table.level} pending={table.pendingLevel} levels={BAUERN_BOT_LEVELS} labels={BAUERN_LEVEL_LABEL} onPick={(l) => setTable(queueBauernLevel(table, l))} />
            <span className="badges">{bauernVorhand(g) === 1 && <span className="badge quiet">Vorhand</span>}</span>
            <span className="tricks">{g.tricks.filter((t) => t.winner === 1).length} Stiche</span>
          </div>
          <div className="stacks" aria-label={`Stapel von ${name(1)}`}>
            {g.stacks[1]!.map((st, i) => (
              <StackView key={i} st={st} show={visibleTop(g, 1, i)} deck={deck} />
            ))}
          </div>
        </div>
        <TrickZone
          plays={plays}
          showingLast={showingLast}
          best={showingLast ? plays.findIndex((p) => p.seat === last.winner) : null}
          place={(seat) => (seat === 0 ? 'bottom' : 'top')}
          name={name}
          deck={deck}
          className="two"
          status={status}
          trickNo={g.phase === 'playing' ? Math.min(g.tricks.length + 1, 16) : null}
        />
        <div className="me">
          <BauernPanel table={table} act={act} setTable={setTable} deck={deck} name={name} onNew={onNew} />
          <div className="stacks mine" role="group" aria-label="Deine Stapel">
            {g.stacks[0]!.map((st, i) => {
              const open = st.top ?? (st.bottomOpen ? st.bottom : null);
              const playable = !!open && legal.some((c: Card) => sameCard(c, open));
              return (
                <StackView
                  key={i}
                  st={st}
                  show={visibleTop(g, 0, i)}
                  deck={deck}
                  playable={playable}
                  dim={g.phase === 'playing' && myTurn && !playable}
                  onPlay={() => playable && open && act({ type: 'play', seat: 0, card: cardId(open) })}
                />
              );
            })}
          </div>
          <div className={`seatinfo ${myTurn ? 'active' : ''}`}>
            <b>Du</b>
            <span className="badges">{bauernVorhand(g) === 0 && <span className="badge quiet">Vorhand</span>}</span>
            <span className="tricks">{g.tricks.filter((t) => t.winner === 0).length} Stiche</span>
          </div>
        </div>
      </section>
    </main>
  );
}

function BauernPanel({ table, act, setTable, deck, name, onNew }: { table: BauernTable; act: (a: BauernAction) => void; setTable: (t: BauernTable) => void; deck: SkatDeck; name: (s: number) => string; onNew: () => void }) {
  const g = table.game;
  const [more, setMore] = useState(6);
  if (bauernFinished(table)) {
    const [a, b] = table.totals;
    return (
      <div className="panel skat-result" role="status">
        <p>
          <b>{a > b ? 'Du gewinnst die Partie' : a < b ? `${name(1)} gewinnt die Partie` : 'Unentschieden'}: {minus(a)} zu {minus(b)}.</b>
        </p>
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
          <button onClick={() => setTable(bauernPlayOn(table, more))}>Doch weiterspielen</button>
        </div>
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
        <p className="small">Für dich: {signed(r.scores[0])}.</p>
        <div className="row">
          <button className="primary" autoFocus onClick={() => setTable(bauernNextGame(table))}>
            {over ? 'Partie abschließen' : 'Nächstes Spiel'}
          </button>
        </div>
      </div>
    );
  }
  if (g.phase === 'playing') {
    const k = legalBauernKontra(g, 0);
    if (!k.length) return null;
    return (
      <div className="announce">
        {k.map((level) => (
          <button key={level} className={`ann ${level === 'kontra' ? 'kontra' : 're'}`} onClick={() => act({ type: 'kontra', seat: 0, level })}>
            {level === 'kontra' ? 'Kontra' : 'Re'}
          </button>
        ))}
      </div>
    );
  }
  if (g.turn !== 0) return null;
  return (
    <div className="panel declare-panel">
      <p>{g.passed.length ? `${name(1)} hat gepasst. ` : ''}Was spielst du? Du siehst erst vier deiner Karten.</p>
      <div className="row" role="group" aria-label="Spielart">
        {legalBauernDeclarations(g).map((k) => (
          <button key={k} onClick={() => act({ type: 'declare', seat: 0, kind: k })}>
            {kindName(k, deck)}
          </button>
        ))}
        {g.config.rules.passen && <button onClick={() => act({ type: 'pass', seat: 0 })}>Passe</button>}
      </div>
    </div>
  );
}

/** Wie viele Spiele nach diesem gezählt sind (ohne neu zu geben). */
const bauernNextGameDry = (t: BauernTable): BauernTable => ({ ...t, history: [...t.history, { kind: null, declarer: null, won: false, scores: [0, 0] }] });
