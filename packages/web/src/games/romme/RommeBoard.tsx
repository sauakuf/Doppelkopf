/** Der Rommé-Tisch: Anzeige und eigene Züge, ohne Computer und ohne Speichern (gleich am Gerät und online). */
import { type ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { LevelMenu } from '../../components/LevelMenu';
import { UpdateHint } from '../../components/UpdateHint';
import { bottomOf, isOpenFor } from '../../components/Watchers';
import type { Look } from '../../net/protocol';
import { PrefsCtx } from '../../prefs-context';
import { readText, writeText } from '../../storage';
import { backSrc } from '../../table-info';
import type { Practice } from '../PracticeParts';
import type { SingleGame } from '../single';
import { minus } from '../skat/labels';
import { useTableFeel } from '../table-feel';
import { TipBar, useTip } from '../TipBar';
import { ROMME_LEVEL_LABEL } from './RommeSetup';
import { type RommeLevel, ROMME_LEVELS } from './bot';
import { CardImg, MarkedCard } from './card-src';
import { type RommeAction, type RommeState, canDraw, canPlay, canTake, fitsAt, gamePoints, meldChoice, topCard } from './engine';
import { type Meld, type RCard, cardId, isJoker, jokerFor, label, sortHand } from './melds';
import { useRommeNews } from './romme-news';
import { type RommeTable, rommeFinished, rommeLeaders } from './romme-table';
import { cardCount, eventText } from './romme-text';
import { rommeTip } from './romme-tips';
import '../maumau/maumau.css';
import './romme.css';

/** So viele Ereignisse stehen neben der Ablage. */
const LOG_LINES = 4;
type SortBy = 'farbe' | 'wert';
const SORT_KEY = 'romme.sort.v1';

export interface RommeBoardProps {
  /** Tisch aus Sicht von `me` (online: nur die eigenen Karten sind echt). */
  table: RommeTable;
  me?: number;
  /** Nur Zuschauer am Online-Tisch: wessen Karten offen liegen, und die Auswahl dazu (steht unten am Tisch). */
  look?: Look;
  lookPicker?: ReactNode;
  act: (a: RommeAction) => void;
  onNext: () => void;
  /** Online: Man hat schon „weiter“ gedrückt und wartet auf andere. */
  nextLabel?: string;
  /** Knopf „💡 Tipp“ anbieten. */
  tips?: boolean;
  /** Ein Dialog ist offen: nicht erinnern. */
  paused?: boolean;
  /** Gegen Computer: Stärke für das nächste Geben vormerken. */
  onLevel?: (p: number, level: RommeLevel) => void;
  /** Knöpfe nach dem Ende der Partie. */
  end: ReactNode;
  /** Weitere Knöpfe nach dem Spiel (Blatt speichern, Revanche). */
  after?: ReactNode;
  /** Ein Spiel für sich (gespeichertes Blatt): eigene Überschrift und eigener Knopf am Ende. */
  single?: SingleGame;
  /** Übungsspiel: Erklärung über der Hand, vorgeschlagene Karten und eigenes Ende. */
  practice?: Practice;
}

/** Karten offen nebeneinander, z. B. fremde Hände am Ende. */
function OpenCards({ cards, name, className }: { cards: readonly RCard[]; name: string; className: string }) {
  return (
    <div className={className} role="group" aria-label={`Karten von ${name}`}>
      {sortHand(cards, 'farbe').map((c) => (
        <span key={cardId(c)} role="img" aria-label={label(c)}>
          <CardImg card={c} />
        </span>
      ))}
    </div>
  );
}

export function RommeBoard({ table: t, me = 0, look, lookPicker, act, onNext, nextLabel, tips = false, onLevel, end, after, single, practice, paused }: RommeBoardProps) {
  const g = t.game;
  const prefs = useContext(PrefsCtx);
  const n = t.players.length;
  const name = (p: number) => (p === me ? 'Du' : t.players[p]!.name);
  const spectator = me < 0;
  const pov = bottomOf(me, look, n);
  const myTurn = g.turn === me;
  const over = g.winner !== null;
  // Nach dem Ende der Partie bleibt das letzte Spiel stehen, obwohl es schon eingetragen ist.
  const gameNo = t.history.length - (rommeFinished(t) ? 1 : 0);
  const nudge = useTableFeel({ mine: myTurn, step: `${gameNo}:${g.moves}`, events: { game: gameNo, laid: g.discard.length, over }, paused: paused || !!practice });
  useRommeNews(g, gameNo, me, name, prefs);
  const [by, setBy] = useState<SortBy>(() => (readText(SORT_KEY) === 'wert' ? 'wert' : 'farbe'));
  const hand = sortHand(g.hands[pov]!, by);
  // Reihum ab dem linken Nachbarn, so wie gespielt wird.
  const others = Array.from({ length: n - 1 }, (_, i) => (pov + 1 + i) % n);

  // Auswählen darf man auch, während die anderen spielen. Was nicht mehr auf der Hand ist, fällt von selbst heraus.
  const [chosen, setChosen] = useState<string[]>([]);
  // Passt eine Karte an beide Enden einer Folge, wird erst gefragt.
  const [ends, setEnds] = useState<RommeAction[] | null>(null);
  const [tip, setTip] = useTip<RommeAction>(`${gameNo}:${g.moves}`);
  useEffect(() => setChosen([]), [gameNo]);
  useEffect(() => setEnds(null), [gameNo, g.moves, chosen]);
  const picked = hand.filter((c) => chosen.includes(cardId(c)));
  const choice = useMemo(() => (spectator ? null : meldChoice(g, me, picked)), [g, me, picked.map(cardId).join()]);
  const only = picked.length === 1 ? picked[0]! : null;
  const playing = canPlay(g, me);
  const drawing = canDraw(g, me);
  const top = topCard(g);
  // Die eben gezogene Karte steht hinten auf der Hand.
  const last = g.log.at(-1);
  const fresh = playing && last?.seat === me && (last.type === 'draw' || last.type === 'take') ? cardId(g.hands[me]!.at(-1)!) : null;

  const send = (a: RommeAction) => {
    setChosen([]);
    act(a);
  };
  const toggle = (id: string) => setChosen((old) => (old.includes(id) ? old.filter((x) => x !== id) : [...old, id]));
  const draw = () => send({ type: 'draw', seat: me, from: 'stock' });
  const take = () => send({ type: 'draw', seat: me, from: 'discard' });
  const useMeld = (moves: RommeAction[]) => (moves.length === 1 ? send(moves[0]!) : setEnds(moves));
  const sort = (next: SortBy) => {
    setBy(next);
    writeText(SORT_KEY, next);
  };

  const blocked = only && cardId(only) === g.taken && g.hands[me]!.length > 1;
  let status = '';
  if (over) status = '';
  else if (!myTurn) status = `${name(g.turn!)} ${g.drawn ? 'spielt' : 'zieht'} …`;
  else if (drawing) status = 'Zieh eine Karte.';
  else if (ends) status = 'An welches Ende?';
  else if (choice) status = choice.problem ?? `${choice.melds.length > 1 ? `${choice.melds.length} Meldungen` : choice.melds[0]!.type === 'set' ? 'Ein Satz' : 'Eine Folge'}, ${choice.points} Punkte.`;
  else if (blocked) status = 'Die eben genommene Karte darfst du nicht gleich abwerfen.';
  else if (only) status = g.melds.some((_, i) => fitsAt(g, me, i, only).length) ? 'Abwerfen, oder tippe auf eine umrandete Meldung.' : `${label(only)} abwerfen?`;
  else if (picked.length) status = 'Das ist noch kein Satz und keine Folge.';
  else status = 'Wähle Karten zum Auslegen oder eine zum Abwerfen.';

  return (
    <main className="layout skat-layout">
      <section className={`table maumau romme ${n > 4 ? 'full' : ''}`} aria-label="Spieltisch">
        <div className="skat-info">
          <span>{single ? single.title : rommeFinished(t) ? `Partie beendet nach ${t.history.length} Spielen` : `Spiel ${t.history.length + 1}${t.games ? ` von ${t.games}` : ''}`}</span>
          <UpdateHint />
          {t.again && <span>Revanche: gleiche Karten</span>}
          {!spectator && !over && !g.out[me] && g.rules.first > 0 && <span>Erstes Auslegen ab {g.rules.first} Punkten</span>}
        </div>
        <div className="mau-opps">
          {others.map((p) => (
            <div key={p} className="opp">
              <div className={`seatinfo ${g.turn === p ? 'active' : ''}`}>
                <b>{name(p)}</b>
                {onLevel && t.players[p]!.computer && (
                  <LevelMenu name={name(p)} level={t.levels[p]!} pending={t.pendingLevels?.[p]} levels={ROMME_LEVELS} labels={ROMME_LEVEL_LABEL} onPick={(l) => onLevel(p, l)} />
                )}
                <span className="tricks">{cardCount(g.hands[p]!.length)}</span>
                <MinusPoints n={t.totals[p]!} />
              </div>
              {(over || (spectator && isOpenFor(look, p))) && <OpenCards className="mau-open" cards={g.hands[p]!} name={name(p)} />}
            </div>
          ))}
        </div>
        <div className="mau-mid">
          <div className="mau-piles">
            <button className={`mau-stock ${drawing ? 'can' : ''}`} disabled={!drawing} onClick={draw} aria-label={`Stapel, ${cardCount(g.stock.length)}. Vom Stapel ziehen`}>
              {g.stock.length ? <img src={backSrc()} alt="" /> : <span className="mau-empty" />}
              <span className="small">{g.stock.length}</span>
            </button>
            <button className={`mau-stock ${canTake(g, me) ? 'can' : ''}`} disabled={!canTake(g, me)} onClick={take} aria-label={top ? `Ablage, oben liegt ${label(top)}. Nehmen` : 'Ablage, leer'}>
              {top ? (
                <span key={`${gameNo}-${g.discard.length}-${cardId(top)}`} className="mau-landed">
                  <MarkedCard card={top} />
                </span>
              ) : (
                <span className="mau-empty" />
              )}
              <span className="small">Ablage</span>
            </button>
          </div>
          <ol className="mau-log" aria-live="polite" aria-label="Zuletzt gespielt">
            {g.log.slice(-LOG_LINES).map((e, i, all) => (
              <li key={`${g.moves}-${i}`} className={i === all.length - 1 ? 'new' : ''}>
                {eventText(e, name)}
              </li>
            ))}
          </ol>
        </div>
        <div className="romme-melds" role="group" aria-label="Ausgelegt">
          {g.melds.map((m, i) => (
            <MeldView key={i} meld={m} by={name(m.by)} moves={only && !over ? fitsAt(g, me, i, only) : []} hint={tip?.action.type === 'add' || tip?.action.type === 'swap' ? tip.action.meld === i : false} onUse={useMeld} />
          ))}
          {!g.melds.length && !over && <p className="small">Hier liegt, was ausgelegt wird.</p>}
        </div>
        <div className={`me ${spectator ? 'watching' : ''} ${nudge ? 'nudge' : ''}`}>
          {practice?.hint}
          {over ? (
            <RommeResult t={t} me={me} name={name} onNext={onNext} nextLabel={nextLabel ?? single?.endLabel} blocked={!!nextLabel} end={end} after={after} practiceEnd={practice?.end} />
          ) : (
            <div className="mau-act">
              <p className="status" role="status">
                {status}
              </p>
              {myTurn && (
                <div className="mau-buttons">
                  {drawing && <button onClick={draw}>Vom Stapel ziehen</button>}
                  {canTake(g, me) && <button onClick={take}>{label(top!)} nehmen</button>}
                  {ends?.map((a) => (
                    <button key={(a as { end: string }).end} onClick={() => send(a)}>
                      {(a as { end: string }).end === 'low' ? 'Vorn anlegen' : 'Hinten anlegen'}
                    </button>
                  ))}
                  {playing && !ends && (
                    <>
                      <button className="primary" disabled={!choice || !!choice.problem} onClick={() => choice && send({ type: 'meld', seat: me, melds: choice.melds.map((m) => m.cards.map(cardId)) })}>
                        Auslegen
                      </button>
                      <button disabled={!only || !!blocked} onClick={() => only && send({ type: 'discard', seat: me, card: cardId(only) })}>
                        Abwerfen
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
          {tips && myTurn && !over && <TipBar tip={tip} onAsk={() => setTip(rommeTip(g, me))} />}
          {spectator && !over && <OpenCards className="openhand fan" cards={hand} name={name(pov)} />}
          {!spectator && !over && (
            <>
              <div className="mau-hand many romme-hand" role="group" aria-label="Deine Karten">
                {hand.map((c) => {
                  const id = cardId(c);
                  const on = chosen.includes(id);
                  return (
                    <button key={id} className={`card ${on ? 'picked' : ''} ${id === fresh ? 'fresh' : ''} ${(tip ?? practice)?.cards.includes(id) ? 'tip' : ''}`} aria-pressed={on} aria-label={label(c)} onClick={() => toggle(id)}>
                      <MarkedCard card={c} />
                    </button>
                  );
                })}
              </div>
            </>
          )}
          <div className="romme-foot">
            {!spectator && !over && (
              <div className="romme-sort" role="group" aria-label="Karten ordnen">
                <span className="small">Ordnen:</span>
                <button aria-pressed={by === 'farbe'} onClick={() => sort('farbe')}>
                  Farbe
                </button>
                <button aria-pressed={by === 'wert'} onClick={() => sort('wert')}>
                  Wert
                </button>
              </div>
            )}
            <div className={`seatinfo ${g.turn === pov ? 'active' : ''}`}>
              <b>{name(pov)}</b>
              <span className="tricks">{cardCount(g.hands[pov]!.length)}</span>
              <MinusPoints n={t.totals[pov]!} />
            </div>
          </div>
          {spectator && <div className="sitout">{lookPicker}</div>}
        </div>
      </section>
    </main>
  );
}

/** Eine Meldung auf dem Tisch; passt die ausgewählte Karte, wird sie zum Knopf. Unter einem Joker in der Folge steht, wofür er liegt. */
function MeldView({ meld: m, by, moves, hint, onUse }: { meld: RommeState['melds'][number]; by: string; moves: RommeAction[]; hint: boolean; onUse: (moves: RommeAction[]) => void }) {
  const stands = (i: number) => (m.type === 'run' ? label({ suit: m.suit, rank: jokerFor(m, i).rank }) : '');
  const text = `${meldName(m)} von ${by}: ${m.cards.map((c, i) => (isJoker(c) && m.type === 'run' ? `Joker für ${stands(i)}` : label(c))).join(', ')}`;
  const cards = m.cards.map((c, i) => (
    <span key={cardId(c)} className="romme-laid">
      <MarkedCard card={c} />
      {isJoker(c) && m.type === 'run' && <i aria-hidden="true">{jokerFor(m, i).rank}</i>}
    </span>
  ));
  const className = `romme-meld ${hint ? 'tip' : ''}`;
  if (!moves.length)
    return (
      <div className={className} role="img" aria-label={text}>
        {cards}
      </div>
    );
  return (
    <button className={`${className} can`} aria-label={`${moves[0]!.type === 'swap' ? 'Joker tauschen' : 'Anlegen'}: ${text}`} onClick={() => onUse(moves)}>
      {cards}
    </button>
  );
}
const meldName = (m: Meld) => (m.type === 'set' ? 'Satz' : 'Folge');

/** Minuspunkte bisher in der Partie. */
function MinusPoints({ n }: { n: number }) {
  return (
    <span className="tricks" title="Minuspunkte in dieser Partie">
      <span aria-hidden="true">{minus(-n)}</span>
      <span className="sr-only">{n} Minuspunkte</span>
    </span>
  );
}

function RommeResult({ t, me, name, onNext, nextLabel, blocked, end, after, practiceEnd }: { practiceEnd?: ReactNode; blocked: boolean; after?: ReactNode; t: RommeTable; me: number; name: (p: number) => string; onNext: () => void; nextLabel?: string; end: ReactNode }) {
  const done = rommeFinished(t);
  const w = t.game.winner!;
  // Vor „Nächstes Spiel“ stehen die Punkte dieses Spiels noch nicht in den Summen.
  const points = gamePoints(t.game);
  const total = (p: number) => t.totals[p]! + (done ? 0 : points[p]!);
  const order = t.players.map((_, p) => p).sort((a, b) => total(a) - total(b));
  const lead = rommeLeaders(t);
  const title = done
    ? lead.length > 1
      ? `Unentschieden zwischen ${lead.map((p) => (p === me ? 'dir' : name(p))).join(' und ')}`
      : `${name(lead[0]!)} ${lead[0] === me ? 'gewinnst' : 'gewinnt'} die Partie`
    : `Rommé! ${name(w)} ${w === me ? 'gewinnst' : 'gewinnt'} das Spiel`;
  const last = !done && t.games > 0 && t.history.length + 1 >= t.games;
  return (
    <div className="panel skat-result" role="status">
      <p>
        <b>{title}.</b>
      </p>
      {t.game.hand && t.game.rules.handDouble && <p className="small">Alles in einem Zug ausgelegt: Die Minuspunkte zählen doppelt.</p>}
      <table className="mau-score">
        <thead>
          <tr>
            <th scope="col">Minuspunkte</th>
            <th scope="col">Spiel</th>
            <th scope="col">Gesamt</th>
          </tr>
        </thead>
        <tbody>
          {order.map((p) => (
            <tr key={p}>
              <th scope="row">{name(p)}</th>
              <td>{points[p]}</td>
              <td>{total(p)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {practiceEnd ? (
        practiceEnd
      ) : done ? (
        end
      ) : (
        me >= 0 && (
          <div className="row">
            <button className="primary" autoFocus disabled={blocked} onClick={onNext}>
              {nextLabel ?? (last ? 'Partie abschließen' : 'Nächstes Spiel')}
            </button>
            {after}
          </div>
        )
      )}
    </div>
  );
}
