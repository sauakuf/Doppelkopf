import { useAutoPlay } from '../../auto-play';
import { DoneButton } from '../../components/StartPage';
import { AfterGame } from '../../components/AfterGame';
import { schafkopfHand } from '../saved/from-table';
import { type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { type Card, RANKS, cardId, parseCardId, sameCard } from '@doppelkopf/skat-engine';
import {
  type Contract, type GameAction, type SchafkopfLevel,
  HAND_SIZE, SCHAFKOPF_LEVELS, callableSuits, currentWinningIndex, forehandOf, isTrump, knownPartner, legalDeclarations, legalKontra, legalPlays, modeOf, sameContract, sortHand, totalDeals,
} from '@doppelkopf/schafkopf-engine';
import { computeSchafkopfMove } from '../../bot-client';
import { Check } from '../../components/Field';
import { LevelMenu } from '../../components/LevelMenu';
import { PlayOn } from '../../components/PlayOn';
import { UpdateHint } from '../../components/UpdateHint';
import { bottomOf, isOpenFor } from '../../components/Watchers';
import { signed } from '../../format';
import type { Look } from '../../net/protocol';
import { PrefsCtx } from '../../prefs-context';
import { useSpeaking } from '../../speech';
import { backSrc } from '../../table-info';
import type { SkatDeck } from '../skat/cards';
import { shownTrick } from '../skat/TrickZone';
import type { SingleGame } from '../single';
import { useBotLoop, useLastCard } from '../skat/useBotLoop';
import { cardSrc } from './card-src';
import { LEVEL_LABEL, LEVEL_TEXT, cardLabel, contractLabel, highNames, resultText, valueText } from './labels';
import { sideByValue } from '../../sort';
import { GameCardMark } from '../GameCardMark';
import { KontraBanner } from '../KontraBanner';
import { kontraPause, useKontra, useTableFeel } from '../table-feel';
import { useNews } from './news';
import { type SchafkopfTable, act, botDelay, botJob, canRematch, isSlowJob, lastCard, nextGame, playOn, queueLevel, rememberLevel, runBotJob } from './table';

const POS = ['bottom', 'left', 'top', 'right'] as const;
const posOf = (seat: number, me: number) => POS[(seat - me + 4) % 4]!;

export const CardImg = ({ card, deck }: { card: Card; deck: SkatDeck }) => <img src={cardSrc(card, deck)} alt="" draggable={false} />;

export const slowTable = (t: SchafkopfTable) => {
  const job = botJob(t);
  return !!job && isSlowJob(job);
};
export const moveOf = (t: SchafkopfTable) => {
  const job = botJob(t);
  return job && (isSlowJob(job) ? computeSchafkopfMove(job) : runBotJob(job));
};

/** Schafkopf gegen Computer an diesem Gerät. */
export function SchafkopfScreen({ table, setTable, paused, tempo, ...board }: { table: SchafkopfTable; setTable: (t: SchafkopfTable) => void; paused: boolean; tempo: number } & Pick<BoardProps, 'deck' | 'tips' | 'onSheet' | 'onNew'>) {
  const prefs = useContext(PrefsCtx);
  const speaking = useSpeaking();
  // Mit „Vorlesen“ und „Computer warten“: erst weiter, wenn fertig vorgelesen ist.
  const waiting = paused || (prefs.speech && prefs.speechWait && speaking);
  const apply = (a: GameAction) => setTable(act(table, a));
  const changeLevel = (s: number, l: SchafkopfLevel) => {
    setTable(queueLevel(table, s, l));
    rememberLevel(s, l);
  };
  useBotLoop(table, waiting, moveOf, apply, (t) => kontraPause(t.game.actions, prefs.blockSeconds, botDelay(t.game) * tempo), slowTable);
  useLastCard(table, waiting, lastCard, apply);
  return <SchafkopfBoard {...board} paused={paused} table={table} me={0} act={apply} onNext={() => setTable(nextGame(table))} after={<AfterGame hand={schafkopfHand(table, 0, board.deck)} round={{ party: table.id, no: table.session.games.length + 1 }} me={0} name={(p) => table.session.players[p]!.name} onRematch={canRematch(table) ? () => setTable(nextGame(table, true)) : undefined} />} onMore={(n) => setTable(playOn(table, n))} onLevel={changeLevel} />;
}

export interface BoardProps {
  /** Tisch aus Sicht von `me` (online: nur die eigenen Karten sind echt). */
  table: SchafkopfTable;
  /** Eigener Platz (nur Zuschauer -1). */
  me: number;
  /** Nur Zuschauer am Online-Tisch: wessen Karten offen liegen, und die Auswahl dazu (steht unten am Tisch). */
  look?: Look;
  lookPicker?: ReactNode;
  act: (a: GameAction) => void;
  /** Nach dem Spiel: weiter (lokal sofort, online sobald alle bereit sind). */
  onNext: () => void;
  /** Nach dem Ende: noch so viele Runden (online: dafür stimmen, 0 = doch nicht). */
  onMore: (rounds: number) => void;
  /** Online: Man hat schon „weiter“ gedrückt und wartet auf andere. */
  nextLabel?: string;
  deck: SkatDeck;
  tips: boolean;
  onSheet: () => void;
  /** Ein Dialog ist offen: nicht erinnern. */
  paused?: boolean;
  /** Neue Runde nach dem Ende (nur lokal). */
  onNew?: () => void;
  /** Gegen Computer: Stärke für das nächste Geben vormerken. */
  onLevel?: (seat: number, level: SchafkopfLevel) => void;
  /** Übungsspiel: Erklärung über der Hand, vorgeschlagene Karte und das Ende statt „Nächstes Spiel“. */
  practice?: { hint: ReactNode; card: string | null; end: ReactNode };
  /** Weitere Knöpfe nach dem Spiel (Blatt speichern, Revanche). */
  after?: ReactNode;
  /** Ein Spiel für sich (gespeichertes Blatt): eigene Überschrift und eigener Knopf am Ende. */
  single?: SingleGame;
}

/** Der Tisch selbst: Anzeige und eigene Züge, ohne Computer und ohne Speichern. */
export function SchafkopfBoard({ table, me, look, lookPicker, act, onNext, onMore, nextLabel, deck, tips, onSheet, onNew, onLevel, practice, after, single, paused }: BoardProps) {
  const { game: g, session } = table;
  const prefs = useContext(PrefsCtx);
  const name = useCallback((s: number) => (s === me ? 'Du' : session.players[s]!.name), [me, session]);
  const gameNo = session.finished ? session.games.length - 1 : session.games.length;
  const news = useNews(g, gameNo, me, name, deck, prefs);
  const [picked, setPicked] = useState<Contract | null>(null);
  // „Karte legen mit Bestätigung“: erster Tipp hebt die Karte an, zweiter legt sie.
  const [lifted, setLifted] = useState<string | null>(null);
  const [tip, setTip] = useState<{ text: string; card?: string } | null>(null);
  const [thinking, setThinking] = useState(false);
  // Zählt mit jedem Zug hoch: Ein Tipp, der erst danach fertig wird, gilt nicht mehr.
  const moment = useRef(0);
  useEffect(() => {
    moment.current++;
    setLifted(null);
    setTip(null);
    setThinking(false);
    setPicked(null);
  }, [g.actions.length, session.games.length]);

  const spectator = me < 0;
  const pov = bottomOf(me, look, session.players.length);
  const myTurn = g.turn === me;
  const legal = myTurn ? legalPlays(g) : [];
  // Beim Ansagen liegt die Hand schon so, wie sie im gewählten Spiel sortiert wäre.
  const mode = modeOf(g.phase === 'bidding' && myTurn ? (picked ?? g.contract) : g.contract);
  const sorted = sortHand(g.hands[me] ?? [], mode);
  const hand = prefs.sideSort === 'wert' ? sideByValue(sorted, (c) => isTrump(c, mode), RANKS) : sorted;
  const lastKontra = g.kontra[g.kontra.length - 1];
  const { banner, locked } = useKontra(gameNo, g.kontra.length, lastKontra ? { text: `${name(lastKontra.seat)}: ${lastKontra.level === 're' ? 'Re' : 'Kontra'}!`, party: lastKontra.level } : null);
  // Im Übungsspiel darf man sich Zeit lassen.
  const nudge = useTableFeel({ mine: myTurn && g.phase !== 'finished', declaring: g.phase === 'bidding', step: `${gameNo}:${g.actions.length}`, won: g.tricks.filter((t) => t.winner === me).length, events: { game: gameNo, laid: g.tricks.reduce((n, t) => n + t.plays.length, g.currentTrick?.plays.length ?? 0), tricks: g.tricks.length, over: g.phase === 'finished' }, paused: paused || !!practice });
  const { plays, last, showingLast } = shownTrick(g);
  const best = showingLast ? plays.findIndex((p) => p.seat === last.winner) : prefs.highlightHighest ? currentWinningIndex(g) : null;
  // Zuschauer wissen so viel wie der, dem sie zusehen; mit allen Karten sehen sie den Partner gleich.
  const partner = look === 'all' ? ([0, 1, 2, 3].map((s) => knownPartner(g, s)).find((p) => p !== null) ?? null) : knownPartner(g, spectator ? pov : me);
  const tricksOf = (s: number) => g.tricks.filter((t) => t.winner === s).length;

  const askTip = () => {
    const at = moment.current;
    setThinking(true);
    void computeSchafkopfMove({ game: g, seat: me, level: 'schwer', seed: 1 + g.actions.length }).then((a) => {
      if (moment.current !== at) return;
      setThinking(false);
      if (!a) return;
      if (a.type === 'declare') setPicked(a.contract);
      setTip(
        a.type === 'play' ? { text: `Ich würde ${cardLabel(parseCardId(a.card), deck)} legen.`, card: a.card }
        : a.type === 'declare' ? { text: `Ich würde ${contractLabel(a.contract, deck)} ansagen.` }
        : { text: a.type === 'pass' ? 'Ich würde „weiter“ sagen.' : `Ich würde ${a.level === 're' ? 'Re' : 'Kontra'} sagen.` },
      );
    });
  };

  useAutoPlay({ prefs, turn: `${gameNo}:${g.actions.length - g.kontra.length}`, legal: g.phase === 'playing' && !practice ? legal.map(cardId) : [], handSize: hand.length, paused: !!paused || locked, play: (card) => act({ type: 'play', seat: me, card }) });
  const onCard = (c: Card) => {
    if (locked) return;
    const id = cardId(c);
    if (prefs.confirmPlay && lifted !== id) return setLifted(id);
    act({ type: 'play', seat: me, card: id });
  };

  let status = '';
  if (g.phase === 'playing') status = `${showingLast ? `Stich an ${last.winner === me ? 'dich' : name(last.winner)} (${last.eyes} Augen). ` : ''}${myTurn ? 'Du bist dran' : `${name(g.turn!)} spielt …`}`;
  else if (g.phase === 'bidding' && !myTurn) status = `${name(g.turn!)} überlegt …`;

  const said = (s: number): string => (g.phase !== 'bidding' ? '' : g.passed.includes(s) ? 'weiter' : g.actions.some((a) => a.type === 'declare' && a.seat === s) ? (g.declarer === s ? 'spielt' : 'überboten') : '');
  const seatBox = (s: number, tools?: ReactNode) => (
    <div className={`seatinfo ${g.turn === s ? 'active' : ''}`}>
      <b>{name(s)}</b>
      {tools}
      <span className="badges">
        {forehandOf(g) === s && <span className="badge quiet">{s === me ? 'kommst raus' : 'kommt raus'}</span>}
        {g.config.dealer === s && <span className="badge quiet">{s === me ? 'gibst' : 'gibt'}</span>}
        {said(s) && <span className="badge said">{s === me && said(s) === 'spielt' ? 'spielst' : said(s)}</span>}
        {g.declarer === s && g.phase !== 'bidding' && <span className="badge lead">{g.contract!.type === 'ruf' ? 'Spieler' : 'Alleinspieler'}</span>}
        {partner === s && <span className="badge lead">Partner</span>}
      </span>
      <span className="tricks">{tricksOf(s)} Stiche</span>
    </div>
  );

  const handOf = (s: number, fan = false) =>
    spectator && isOpenFor(look, s) ? (
      <div className={fan ? 'openhand fan' : 'open-hand'} role="group" aria-label={`Karten von ${name(s)}`}>
        {sortHand(g.hands[s]!, modeOf(g.contract)).map((c) => (
          <span key={cardId(c)} role="img" aria-label={cardLabel(c, deck)}>
            <CardImg card={c} deck={deck} />
          </span>
        ))}
      </div>
    ) : (
      <div className="backs" role="img" aria-label={`${g.hands[s]!.length} Karten`}>
        {g.hands[s]!.map((_, i) => (
          <img key={i} src={backSrc()} alt="" />
        ))}
      </div>
    );

  const kontra = spectator ? undefined : legalKontra(g, me)[0];
  const deals = totalDeals(session);
  return (
    <main className="layout skat-layout">
      <section className={`table skat4 schafkopf ${practice ? `practice ${g.phase}` : ''}`} aria-label="Spieltisch">
        <KontraBanner banner={banner} />
        <div className="skat-info" aria-live="polite">
          <span>{single ? single.title : practice ? 'Übungsspiel' : session.finished ? `Runde beendet nach ${session.games.length} Spielen` : `Spiel ${session.games.length + 1} von ${deals}`}</span>
          <UpdateHint />
          {table.again && <span>Revanche: gleiche Karten</span>}
          {g.contract && (
            <span className="contract">
              {name(g.declarer!)} {g.declarer === me ? 'spielst' : 'spielt'} {contractLabel(g.contract, deck)}
            </span>
          )}
          {g.ramsch && <span className="contract">Ramsch: Wer die meisten Augen hat, verliert</span>}
          {!spectator && partner === me && g.phase !== 'finished' && <span className="contract">Du bist der Partner</span>}
          {g.kontra.map((k) => (
            <span key={k.level} className={`badge ${k.level}`}>
              {name(k.seat)}: {k.level === 're' ? 'Re' : 'Kontra'}
            </span>
          ))}
        </div>
        {[1, 2, 3].map((i) => (pov + i) % 4).map((s) => (
          <div key={s} className={`opp ${posOf(s, pov)}`}>
            {seatBox(
              s,
              onLevel && session.players[s]!.computer && (
                <LevelMenu name={name(s)} level={table.levels[s - 1]!} pending={table.pendingLevels?.[s]} levels={SCHAFKOPF_LEVELS} labels={LEVEL_LABEL} hints={LEVEL_TEXT} onPick={(l) => onLevel(s, l)} />
              ),
            )}
            {handOf(s)}
          </div>
        ))}
        <div className="trickzone">
          <div className={`trick four ${showingLast ? 'done' : ''}`} role="group" aria-label={showingLast ? 'Letzter Stich' : 'Stich'}>
            {plays.map((p, i) => (
              <span
                key={cardId(p.card)}
                role="img"
                aria-label={`${name(p.seat)}: ${cardLabel(p.card, deck)}${i === best ? (showingLast ? ', gewinnt den Stich' : ', liegt vorn') : ''}`}
                className={`tc ${posOf(p.seat, pov)} ${i === best ? 'best' : ''}`}
                style={{ zIndex: i + 1 }}
              >
                <CardImg card={p.card} deck={deck} />
                <GameCardMark card={p.card} deck={deck} />
              </span>
            ))}
          </div>
          <p className="status">
            {status}
            {g.phase === 'playing' && <span className="trickno"> Stich {Math.min(g.tricks.length + 1, HAND_SIZE)}</span>}
          </p>
        </div>
        <div className={`me ${spectator ? 'watching' : ''} ${nudge ? 'nudge' : ''}`}>
          {seatBox(pov)}
          {spectator && handOf(pov, true)}
          {spectator && <div className="sitout">{lookPicker}</div>}
          {tips && myTurn && (
            <div className="tipbar">
              <button disabled={thinking} onClick={askTip}>💡 Tipp</button>
              {thinking && <span className="small">Ich rechne …</span>}
              {tip && <span className="small" role="status">{tip.text}</span>}
            </div>
          )}
          {practice?.hint}
          {g.phase === 'finished' && <ResultPanel {...{ table, me, name, deck, onNext, onMore, nextLabel, onSheet, onNew, after, single }} end={practice?.end} />}
          {g.phase === 'bidding' && myTurn && <BidPanel table={table} me={me} deck={deck} name={name} picked={picked} setPicked={setPicked} act={act} />}
          {kontra && (
            <div className="announce">
              <button className={`ann ${kontra}`} onClick={() => act({ type: 'kontra', seat: me, level: kontra })}>
                {kontra === 're' ? 'Re' : 'Kontra'}
              </button>
            </div>
          )}
          {locked && myTurn && <p className="blocked">Nach der Ansage kurz gesperrt</p>}
          {!spectator && <div className="hand skat-hand" role="group" aria-label="Deine Karten">
            {hand.map((c) => {
              const id = cardId(c);
              const playable = legal.some((x) => sameCard(x, c));
              const up = lifted === id && playable;
              return (
                <button
                  key={id}
                  className={`card ${playable && !locked ? 'playable' : ''} ${up ? 'lifted' : ''} ${(tip?.card ?? practice?.card) === id ? 'tip' : ''} ${g.phase === 'playing' && myTurn && !playable ? 'dim' : ''}`}
                  aria-label={`${cardLabel(c, deck)}${up ? ', angehoben: noch einmal wählen zum Legen' : ''}`}
                  disabled={!playable}
                  onClick={() => onCard(c)}
                >
                  <CardImg card={c} deck={deck} />
                  <GameCardMark card={c} deck={deck} />
                </button>
              );
            })}
          </div>}
        </div>
      </section>
      <div className="sr-only" aria-live="polite" aria-relevant="additions">
        {news.map((l) => (
          <p key={l.id}>{l.text}</p>
        ))}
      </div>
    </main>
  );
}

const withTout = (c: Contract, tout: boolean): Contract => (c.type === 'ruf' ? c : tout ? { ...c, tout } : c);

/** Ansagen: erst das Spiel wählen, dann bestätigen, oder „Weiter“. */
function BidPanel({ table: { game: g }, me, deck, name, picked, setPicked, act }: Pick<BoardProps, 'table' | 'me' | 'deck' | 'act'> & { name: (s: number) => string; picked: Contract | null; setPicked: (c: Contract | null) => void }) {
  const [tout, setTout] = useState(false);
  const legal = legalDeclarations(g);
  const isTout = (c: Contract) => c.type !== 'ruf' && !!c.tout;
  // Nach einem fremden Solo bleibt nur noch ein Tout.
  const onlyTout = legal.length > 0 && legal.every(isTout);
  const on = onlyTout || tout || (!!picked && isTout(picked));
  const options = legal.filter((c) => c.type === 'ruf' || isTout(c) === on);
  const hand = g.hands[me]!;
  const { ass } = highNames(deck);
  const short = (c: Contract) => (c.type === 'ruf' ? `Ruf ${cardLabel({ suit: c.suit, rank: 'A' }, deck)}` : contractLabel(withTout(c, false), deck).replace(' Tout', ''));
  return (
    <div className="panel bid-panel">
      <p>{g.contract ? `${name(g.declarer!)} spielt ${contractLabel(g.contract, deck)}. Überbietest du?` : 'Spielst du?'}</p>
      {options.length > 0 && (
        <div className="row bid-values" role="group" aria-label="Spielart">
          {options.map((c) => {
            const sel = !!picked && sameContract(picked, c);
            return (
              <button key={contractLabel(c, deck)} aria-pressed={sel} className={sel ? 'primary' : ''} onClick={() => setPicked(sel ? null : c)}>
                {short(c)}
              </button>
            );
          })}
        </div>
      )}
      {!g.contract && callableSuits(hand).length === 0 && <p className="small">Rufen kannst du nicht: Dafür brauchst du eine Karte einer Farbe außer Herz, deren {ass} dir fehlt.</p>}
      <div className="row">
        {legal.some(isTout) && (
          <Check
            checked={on}
            disabled={onlyTout}
            hint="alle Stiche, zählt doppelt"
            onChange={(v) => {
              setTout(v);
              if (picked && picked.type !== 'ruf') {
                const c = legal.find((x) => sameContract(x, withTout({ ...picked, tout: false }, v)));
                setPicked(c ?? null);
              }
            }}
          >
            Tout
          </Check>
        )}
        <button className="primary" disabled={!picked} onClick={() => picked && act({ type: 'declare', seat: me, contract: picked })}>
          {picked ? `${contractLabel(picked, deck)} ansagen` : 'Spiel ansagen'}
        </button>
        <button onClick={() => act({ type: 'pass', seat: me })}>Weiter</button>
      </div>
    </div>
  );
}

function ResultPanel({ table, me, name, deck, onNext, onMore, nextLabel, onSheet, onNew, after, single, end }: Pick<BoardProps, 'table' | 'me' | 'deck' | 'onNext' | 'onMore' | 'nextLabel' | 'onSheet' | 'onNew' | 'after' | 'single'> & { name: (s: number) => string; end?: ReactNode }) {
  const { game, session } = table;
  const r = game.result!;
  return (
    <div className="panel skat-result" role="status">
      <p>
        <b>{resultText(r, name, deck)}</b>
      </p>
      {r.type !== 'eingepasst' && (
        <p className="small">
          {valueText(r, game.config.rules.soloValue)}. {me >= 0 && `Für dich: ${signed(r.scores[me]!)}.`}
        </p>
      )}
      {end ?? (session.finished ? (
        <>
          <p>
            <b>Die Runde ist beendet.</b> {session.players.map((_, i) => `${name(i)} ${signed(session.totals[i]!)}`).join(' · ')}
          </p>
          <div className="row">
            <button className="primary" autoFocus onClick={onSheet}>
              Spielliste
            </button>
            {onNew && <button onClick={onNew}>Neue Runde</button>}
            <DoneButton />
          </div>
          {me >= 0 && <PlayOn compact players={session.players} me={me} more={session.more} onMore={onMore} />}
        </>
      ) : (
        <div className="row">
          {me >= 0 && (
            <button className="primary" autoFocus disabled={!!nextLabel} onClick={onNext}>
              {nextLabel ?? single?.endLabel ?? (session.games.length + 1 >= totalDeals(session) ? 'Runde abschließen' : 'Nächstes Spiel')}
            </button>
          )}
          {!single && <button onClick={onSheet}>Spielliste</button>}
          {after}
        </div>
      ))}
    </div>
  );
}
