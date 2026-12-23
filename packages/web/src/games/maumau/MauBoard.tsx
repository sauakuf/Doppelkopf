/** Der Mau-Mau-Tisch: Anzeige und eigene Züge, ohne Computer und ohne Speichern (gleich am Gerät und online). */
import { type ReactNode, useContext, useEffect, useState } from 'react';
import { LevelMenu } from '../../components/LevelMenu';
import { UpdateHint } from '../../components/UpdateHint';
import { bottomOf, isOpenFor } from '../../components/Watchers';
import type { Look } from '../../net/protocol';
import { PrefsCtx } from '../../prefs-context';
import { backSrc } from '../../table-info';
import { type SkatDeck, skatCardLabel, suitIcon, suitName } from '../skat/cards';
import { minus } from '../skat/labels';
import { CardImg } from '../skat/SkatScreen';
import { type MauAction, type MauCard, type MauSuit, MAU_SUITS, canDraw, canPass, canSayMau, legalMauPlays, mauId, sortMauHand, topCard } from './engine';
import { type MauLevel, MAU_LEVELS } from './bot';
import { type MauTable, gamePoints, mauFinished, mauLeaders } from './mau-table';
import { MAU_LEVEL_LABEL } from './MauSetup';
import { GameCardMark } from '../GameCardMark';
import { TipBar, useTip } from '../TipBar';
import { mauTip } from './mau-tips';
import type { SingleGame } from '../single';
import type { Practice } from '../PracticeParts';
import { useTableFeel } from '../table-feel';
import { useMauNews } from './mau-news';
import { cardCount, eventText } from './mau-text';
import './maumau.css';

/** So viele Ereignisse stehen neben der Ablage. */
const LOG_LINES = 4;

export interface MauBoardProps {
  /** Tisch aus Sicht von `me` (online: nur die eigenen Karten sind echt). */
  table: MauTable;
  me?: number;
  /** Nur Zuschauer am Online-Tisch: wessen Karten offen liegen, und die Auswahl dazu (steht unten am Tisch). */
  look?: Look;
  lookPicker?: ReactNode;
  act: (a: MauAction) => void;
  onNext: () => void;
  /** Online: Man hat schon „weiter“ gedrückt und wartet auf andere. */
  nextLabel?: string;
  deck: SkatDeck;
  /** Knopf „💡 Tipp“ anbieten. */
  tips?: boolean;
  /** Ein Dialog ist offen: nicht erinnern. */
  paused?: boolean;
  /** Gegen Computer: Stärke für das nächste Geben vormerken. */
  onLevel?: (p: number, level: MauLevel) => void;
  /** Knöpfe nach dem Ende der Partie. */
  end: ReactNode;
  /** Weitere Knöpfe nach dem Spiel (Blatt speichern, Revanche). */
  after?: ReactNode;
  /** Ein Spiel für sich (gespeichertes Blatt): eigene Überschrift und eigener Knopf am Ende. */
  single?: SingleGame;
  /** Übungsspiel: Erklärung über der Hand, vorgeschlagene Karte mit Wunschfarbe und eigenes Ende. */
  practice?: Practice & { wish?: MauSuit };
}

export function MauBoard({ table: t, me = 0, look, lookPicker, act, onNext, nextLabel, deck, tips = false, onLevel, end, after, single, practice, paused }: MauBoardProps) {
  const g = t.game;
  const prefs = useContext(PrefsCtx);
  const n = t.players.length;
  const name = (p: number) => (p === me ? 'Du' : t.players[p]!.name);
  const spectator = me < 0;
  const pov = bottomOf(me, look, n);
  const myTurn = g.turn === me;
  const legal = legalMauPlays(g, me);
  const over = g.winner !== null;
  // Nach dem Ende der Partie bleibt das letzte Spiel stehen, obwohl es schon eingetragen ist.
  const gameNo = t.history.length - (mauFinished(t) ? 1 : 0);
  const nudge = useTableFeel({ mine: myTurn, step: `${gameNo}:${g.moves}`, events: { game: gameNo, laid: g.discard.length, over }, paused: paused || !!practice });
  useMauNews(g, gameNo, me, name, deck, prefs);
  const hand = sortMauHand(g.hands[pov]!);
  // Reihum ab dem linken Nachbarn, so wie gespielt wird.
  const others = Array.from({ length: n - 1 }, (_, i) => (pov + 1 + i) % n);
  // Bube angetippt: erst die Farbe wählen. „Karte legen mit Bestätigung“: erster Tipp hebt an.
  const [jack, setJack] = useState<string | null>(null);
  const [lifted, setLifted] = useState<string | null>(null);
  const [tip, setTip] = useTip<MauAction>(`${gameNo}:${g.moves}`);
  useEffect(() => {
    setJack(null);
    setLifted(null);
  }, [g.moves, t.history.length]);

  const onCard = (c: MauCard) => {
    const id = mauId(c);
    if (!legal.some((x) => mauId(x) === id)) return;
    if (c.rank === 'B') return setJack(jack === id ? null : id);
    setJack(null);
    if (prefs.confirmPlay && lifted !== id) return setLifted(id);
    act({ type: 'play', seat: me, card: id });
  };
  const draw = () => act({ type: 'draw', seat: me });
  const drawable = canDraw(g, me);
  const drawLabel = g.penalty > 0 ? `${g.penalty} Karten ziehen` : 'Karte ziehen';

  let status = '';
  if (over) status = '';
  else if (!myTurn) status = `${name(g.turn!)} überlegt …`;
  else if (g.penalty > 0) status = legal.length ? `Lege eine 7 oder zieh ${g.penalty} Karten.` : `Du musst ${g.penalty} Karten ziehen.`;
  else if (g.drawn) status = 'Lege eine Karte oder gib weiter.';
  else status = legal.length ? 'Du bist dran.' : 'Nichts passt, zieh eine Karte.';

  const top = topCard(g);
  return (
    <main className="layout skat-layout">
      <section className={`table maumau ${n > 4 ? 'full' : ''}`} aria-label="Spieltisch">
        <div className="skat-info">
          <span>{single ? single.title : mauFinished(t) ? `Partie beendet nach ${t.history.length} Spielen` : `Spiel ${t.history.length + 1}${t.games ? ` von ${t.games}` : ''}`}</span>
          <UpdateHint />
          {t.again && <span>Revanche: gleiche Karten</span>}
          {g.rules.nineReverses && n > 2 && <span>Richtung: {g.dir === 1 ? 'im Uhrzeigersinn ↻' : 'gegen den Uhrzeigersinn ↺'}</span>}
        </div>
        <div className="mau-opps">
          {others.map((p) => (
            <div key={p} className="opp">
              <div className={`seatinfo ${g.turn === p ? 'active' : ''}`}>
                <b>{name(p)}</b>
                {onLevel && t.players[p]!.computer && (
                  <LevelMenu name={name(p)} level={t.levels[p]!} pending={t.pendingLevels?.[p]} levels={MAU_LEVELS} labels={MAU_LEVEL_LABEL} onPick={(l) => onLevel(p, l)} />
                )}
                <span className="tricks">{cardCount(g.hands[p]!.length)}</span>
                <MinusPoints n={t.totals[p]!} />
              </div>
              {over || (spectator && isOpenFor(look, p)) ? (
                <div className="mau-open" role="group" aria-label={`Karten von ${name(p)}`}>
                  {sortMauHand(g.hands[p]!).map((c) => (
                    <span key={mauId(c)} role="img" aria-label={skatCardLabel(c, deck)}>
                      <CardImg card={c} deck={deck} />
                    </span>
                  ))}
                </div>
              ) : (
                <div className="mau-backs" role="img" aria-label={`${name(p)}: ${cardCount(g.hands[p]!.length)}`}>
                  {g.hands[p]!.map((_, i) => (
                    <img key={i} src={backSrc()} alt="" />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="mau-mid">
          <div className="mau-piles">
            <button className={`mau-stock ${drawable ? 'can' : ''}`} disabled={!drawable} onClick={draw} aria-label={`Stapel, ${cardCount(g.stock.length)}. ${drawLabel}`}>
              {g.stock.length ? <img src={backSrc()} alt="" /> : <span className="mau-empty" />}
              <span className="small">{g.stock.length}</span>
            </button>
            <div className="mau-top" role="img" aria-label={`Oben liegt ${skatCardLabel(top, deck)}${g.wish ? `, gewünscht ist ${suitName(g.wish, deck)}` : ''}`}>
              <span key={`${t.history.length}-${g.discard.length}-${mauId(top)}`} className="mau-landed">
                <CardImg card={top} deck={deck} />
                <GameCardMark card={top} deck={deck} />
              </span>
              {g.wish && (
                <span className="mau-wish">
                  <img src={suitIcon(g.wish, deck)} alt="" />
                  {suitName(g.wish, deck)}
                </span>
              )}
              {g.penalty > 0 && <span className="mau-wish">+{g.penalty}</span>}
            </div>
          </div>
          <ol className="mau-log" aria-live="polite" aria-label="Zuletzt gespielt">
            {g.log.slice(-LOG_LINES).map((e, i, all) => (
              <li key={`${g.moves}-${i}`} className={i === all.length - 1 ? 'new' : ''}>
                {eventText(e, name, deck)}
              </li>
            ))}
          </ol>
        </div>
        <div className={`me ${spectator ? 'watching' : ''} ${nudge ? 'nudge' : ''}`}>
          {practice?.hint}
          {over ? (
            <MauResult t={t} me={me} name={name} onNext={onNext} nextLabel={nextLabel ?? single?.endLabel} blocked={!!nextLabel} end={end} after={after} practiceEnd={practice?.end} />
          ) : (
              <div className="mau-act">
                <p className="status" role="status">
                  {jack ? 'Welche Farbe wünschst du dir?' : status}
                </p>
                {jack ? (
                  <WishPicker deck={deck} tip={tip?.action.type === 'play' && tip.action.card === jack ? tip.action.wish : practice?.wish} onPick={(wish) => act({ type: 'play', seat: me, card: jack, wish })} onCancel={() => setJack(null)} />
                ) : (
                  <div className="mau-buttons">
                    {drawable && <button onClick={draw}>{drawLabel}</button>}
                    {canPass(g, me) && <button onClick={() => act({ type: 'pass', seat: me })}>Weitergeben</button>}
                    {canSayMau(g, me) && (
                      <button className={`ann re ${g.mauOpen === me ? 'nudge-weiter' : ''}`} onClick={() => act({ type: 'mau', seat: me })}>
                        Mau!
                      </button>
                    )}
                    {myTurn && g.mauSaid && <span className="badge said">„Mau“ gesagt</span>}
                  </div>
                )}
              </div>
          )}
          {tips && myTurn && !over && <TipBar tip={tip} onAsk={() => setTip(mauTip(g, me, deck))} />}
          {spectator && !over && (
            <div className="openhand fan" role="group" aria-label={`Karten von ${name(pov)}`}>
              {hand.map((c) => (
                <span key={mauId(c)} role="img" aria-label={skatCardLabel(c, deck)}>
                  <CardImg card={c} deck={deck} />
                </span>
              ))}
            </div>
          )}
          {!spectator && !over && (
            <div className={`mau-hand ${hand.length > 9 ? 'many' : ''}`} role="group" aria-label="Deine Karten">
              {hand.map((c) => {
                const id = mauId(c);
                const ok = legal.some((x) => mauId(x) === id);
                return (
                  <button key={id} className={`card ${ok ? 'playable' : myTurn ? 'dim' : ''} ${lifted === id || jack === id ? 'lifted' : ''} ${(tip ?? practice)?.cards.includes(id) ? 'tip' : ''}`} disabled={!ok} aria-label={skatCardLabel(c, deck)} onClick={() => onCard(c)}>
                    <CardImg card={c} deck={deck} />
                    <GameCardMark card={c} deck={deck} />
                  </button>
                );
              })}
            </div>
          )}
          <div className={`seatinfo ${g.turn === pov ? 'active' : ''}`}>
            <b>{name(pov)}</b>
            <span className="tricks">{cardCount(g.hands[pov]!.length)}</span>
            <MinusPoints n={t.totals[pov]!} />
          </div>
          {spectator && <div className="sitout">{lookPicker}</div>}
        </div>
      </section>
    </main>
  );
}

function WishPicker({ deck, tip, onPick, onCancel }: { tip?: MauSuit; deck: SkatDeck; onPick: (s: MauSuit) => void; onCancel: () => void }) {
  return (
    <div className="mau-buttons mau-picker" role="group" aria-label="Farbe wünschen">
      {MAU_SUITS.map((s) => (
        <button key={s} className={tip === s ? 'primary' : ''} onClick={() => onPick(s)}>
          <img src={suitIcon(s, deck)} alt="" />
          {suitName(s, deck)}
        </button>
      ))}
      <button onClick={onCancel} aria-label="Abbrechen">
        ✕
      </button>
    </div>
  );
}

/** Minuspunkte bisher in der Partie. */
function MinusPoints({ n }: { n: number }) {
  return (
    <span className="tricks" title="Minuspunkte in dieser Partie">
      <span aria-hidden="true">{minus(-n)}</span>
      <span className="sr-only">{n} Minuspunkte</span>
    </span>
  );
}

function MauResult({ t, me, name, onNext, nextLabel, blocked, end, after, practiceEnd }: { practiceEnd?: ReactNode; blocked: boolean; after?: ReactNode; t: MauTable; me: number; name: (p: number) => string; onNext: () => void; nextLabel?: string; end: ReactNode }) {
  const done = mauFinished(t);
  const w = t.game.winner!;
  // Vor „Nächstes Spiel“ stehen die Punkte dieses Spiels noch nicht in den Summen.
  const points = gamePoints(t.game);
  const total = (p: number) => t.totals[p]! + (done ? 0 : points[p]!);
  const order = t.players.map((_, p) => p).sort((a, b) => total(a) - total(b));
  const lead = mauLeaders(t);
  const title = done
    ? lead.length > 1
      ? `Unentschieden zwischen ${lead.map((p) => (p === me ? 'dir' : name(p))).join(' und ')}`
      : `${name(lead[0]!)} ${lead[0] === me ? 'gewinnst' : 'gewinnt'} die Partie`
    : `Mau-Mau! ${name(w)} ${w === me ? 'gewinnst' : 'gewinnt'} das Spiel`;
  const last = !done && t.games > 0 && t.history.length + 1 >= t.games;
  return (
    <div className="panel skat-result" role="status">
      <p>
        <b>{title}.</b>
      </p>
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
        me >= 0 && <div className="row">
          <button className="primary" autoFocus disabled={blocked} onClick={onNext}>
            {nextLabel ?? (last ? 'Partie abschließen' : 'Nächstes Spiel')}
          </button>
          {after}
        </div>
      )}
    </div>
  );
}
