/** Der Dog-Tisch: Brett, Mitspieler, die letzten Züge und die eigene Hand mit allem, was man damit tun kann. */
import { type ReactNode, useContext, useState } from 'react';
import { UpdateHint } from '../../components/UpdateHint';
import { bottomOf, isOpenFor } from '../../components/Watchers';
import type { Look } from '../../net/protocol';
import { PrefsCtx } from '../../prefs-context';
import { TipBar, useTip } from '../TipBar';
import { useTableFeel, useTableNews } from '../table-feel';
import { DogCard } from './DogCard';
import { type Choice, DogBoardView, SeatIcon, type Trail } from './DogBoardView';
import { type Action, type DogState, type Hop, type PawnRef, type Rank, afterHops, boardAfter, canPlay, canPlayCard, canPlayRank, goalsOf, hopsFor, inGoal, moverOf, partnerOf, rankOf, ranksOf, receiverOf, swapsFor, trackLength } from './engine';
import { hitHint, hitsOf, previewOf } from './preview';
import { RANK_NAME, cardText, dogNews, dogTip, hitNames, hopText, logLine, rankSign, resultText } from './text';

/** Was man gerade zusammenstellt; gilt nur für den Schritt, in dem es begonnen wurde. */
interface Draft {
  step: string;
  card?: string;
  rank?: Rank;
  /** Teilzüge der 7. */
  done: Hop[];
  pawn?: PawnRef;
}

const sorted = (cards: readonly string[]) => [...cards].sort((a, b) => ORDER.indexOf(rankOf(a)) - ORDER.indexOf(rankOf(b)) || a.localeCompare(b));
const same = (a: PawnRef, b: PawnRef) => a.seat === b.seat && a.pawn === b.pawn;
/** Reihenfolge auf der Hand: von 1/11 bis 13, dann Tauschkarte und Joker. */
const ORDER: readonly (Rank | null)[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'D', 'K', 'B', null];

export interface BoardProps {
  s: DogState;
  /** Eigener Platz, -1: Zuschauer. */
  me: number;
  /** Zuschauer: wessen Karten offen liegen (Platz), und die Auswahl dazu. */
  look?: Look;
  lookPicker?: ReactNode;
  /** Online: Nummer der Partie (der Zufall bleibt am Server). */
  no?: number;
  tips: boolean;
  /** Ein Dialog ist offen: nicht erinnern. */
  paused: boolean;
  act: (a: Action) => void;
  /** Knöpfe nach der Partie. */
  end: ReactNode;
  /** Tutorial: Erklärung über der Hand, hervorgehobene Karten; `done`: Der Zug ist gemacht. */
  practice?: { hint: ReactNode; cards: string[]; done: boolean };
}

/** Für Zuschauer: offene Hände, je Spieler eine Zeile. */
const OpenHands = ({ s, seats }: { s: DogState; seats: number[] }) => (
  <div className="dog-open">
    {seats.map((seat) => (
      <div key={seat} role="group" aria-label={`Karten von ${s.players[seat]!.name}`}>
        <SeatIcon seat={seat} />
        <b>{s.players[seat]!.name}</b>
        <span className="dog-open-cards">
          {sorted(s.hands[seat]!).map((c) => (
            <span key={c} role="img" aria-label={cardText(c)}>
              <DogCard card={c} />
            </span>
          ))}
        </span>
      </div>
    ))}
  </div>
);

export function DogBoard({ s, me, look, lookPicker, no, tips, paused, act, end, practice }: BoardProps) {
  const n = s.players.length;
  const watching = me < 0;
  // Wer unten sitzt.
  const pov = bottomOf(me, look, n);
  const L = trackLength(n);
  const prefs = useContext(PrefsCtx);
  const hand = watching ? [] : sorted(s.hands[me]!);
  const giving = s.phase === 'give' && !watching && s.gives[me] === null;
  const myTurn = s.phase === 'play' && s.turn === me;
  const mine = giving || myTurn;
  const stuck = myTurn && !canPlay(s, me);
  const partner = watching ? null : partnerOf(s, me);
  const name = (seat: number) => (seat === me ? 'Du' : s.players[seat]!.name);
  const game = s.id ?? String(s.seed);
  // Weitergegeben wird gleichzeitig: Was die anderen dabei tun, ändert an der eigenen Wahl nichts.
  const now = `${game}:${s.phase === 'give' ? `geben ${s.round}` : s.step}`;

  const nudge = useTableFeel({ mine, declaring: giving, step: now, events: { game, laid: s.discard.length, over: s.phase === 'finished' }, paused });
  const news = useTableNews(s, no ?? s.seed, s.step, (before) => dogNews(s, before, me), prefs);
  const [tip, setTip] = useTip<Action>(now);

  const [saved, setDraft] = useState<Draft>({ step: now, done: [] });
  const draft: Draft = saved.step === now ? saved : { step: now, done: [] };
  const change = (d: Partial<Draft>) => setDraft({ ...draft, ...d });
  const { card, rank, done } = draft;
  const playing = myTurn && !stuck && !!card && !!rank;

  // Bei der 7 zeigt das Brett schon die gezogenen Teilstücke.
  const pawns = playing && done.length ? afterHops(s.pawns, done, true).pawns : s.pawns;
  const hops = playing ? hopsFor(s, me, rank!, done) : [];
  const swaps = playing && rank === 'B' ? swapsFor(s, me) : [];
  const movable: PawnRef[] = [];
  for (const r of [...hops, ...swaps.map((x) => x.own)]) if (!movable.some((m) => same(m, r))) movable.push({ seat: r.seat, pawn: r.pawn });
  // Geht nur eine Figur, ist sie gleich gewählt.
  const pawn = draft.pawn ?? (movable.length === 1 ? movable[0]! : null);
  const targets = pawn ? hops.filter((h) => same(h, pawn)) : [];
  const partners = pawn ? swaps.filter((x) => same(x.own, pawn)).map((x) => x.other) : [];
  const left = 7 - done.reduce((x, h) => x + h.by, 0);

  const pickCard = (c: string) => {
    if (c === card) return setDraft({ step: now, done: [] });
    setDraft({ step: now, done: [], card: c, rank: rankOf(c) ?? undefined });
  };
  const goHop = (h: Hop) => {
    const next = [...done, { seat: h.seat, pawn: h.pawn, to: h.to, by: h.by }];
    if (rank === '7' && next.reduce((x, y) => x + y.by, 0) < 7) change({ done: next, pawn: undefined });
    else act({ type: 'play', seat: me, card: card!, rank: rank!, move: { hops: next } });
  };
  const pickPawn = (r: PawnRef) => {
    if (pawn && partners.some((o) => same(o, r))) act({ type: 'play', seat: me, card: card!, rank: 'B', move: { swap: { own: { seat: pawn.seat, pawn: pawn.pawn }, other: { seat: r.seat, pawn: r.pawn } } } });
    else change({ pawn: { seat: r.seat, pawn: r.pawn } });
  };

  const hopLabel = (h: Hop) => {
    const hit = hitNames(s, hitsOf(pawns, h, rank!), me);
    return `${hopText({ ...h, from: pawns[h.seat]![h.pawn]! }, L)}${hit ? `, schickt ${hit} heim` : ''}`;
  };
  // Zugvorschau: erst für alle Figuren, dann für die gewählte.
  const shown = pawn ? targets : hops;
  const preview = playing && shown.length ? previewOf(pawns, shown, rank!, !!pawn) : undefined;
  // Bei der 7 wären es zu viele Züge zum Vorlesen, sie stehen an den Zielfeldern der gewählten Figur.
  const movesOf = (r: PawnRef) => (pawn || rank === '7' ? '' : hops.filter((h) => same(h, r)).map(hopLabel).join(' oder '));
  const choices: Choice[] = [...movable.map((ref) => ({ ref, label: `, ziehen${movesOf(ref) && `: ${movesOf(ref)}`}` })), ...partners.map((ref) => ({ ref, label: ', mit dieser tauschen' }))];
  const lastPlay = [...s.log].reverse().find((e) => e.type === 'play');
  const trails: Trail[] = done.length
    ? done.map((h) => ({ ...h, from: s.pawns[h.seat]![h.pawn]! }))
    : !lastPlay || preview || (playing && pawn)
      ? []
      : lastPlay.swap
        ? [{ ...lastPlay.swap.own, from: s.pawns[lastPlay.swap.other.seat]![lastPlay.swap.other.pawn]!, to: s.pawns[lastPlay.swap.own.seat]![lastPlay.swap.own.pawn]!, by: 1, swap: true }]
        : lastPlay.hops;
  const hint: Trail[] =
    tip?.action.type !== 'play' || done.length || (card && card !== tip.action.card)
      ? []
      : tip.action.move.swap
        ? [{ ...tip.action.move.swap.own, from: s.pawns[tip.action.move.swap.own.seat]![tip.action.move.swap.own.pawn]!, to: s.pawns[tip.action.move.swap.other.seat]![tip.action.move.swap.other.pawn]!, by: 1, swap: true }]
        : tip.action.move.hops.map((h) => ({ ...h, from: s.pawns[h.seat]![h.pawn]! }));

  // Ohne gewählte Karte zeigt der Tipp, wen er heimschickt.
  const tipHits = hint.length && !card && tip?.action.type === 'play' ? boardAfter(s.pawns, tip.action.rank, tip.action.move).hit : [];

  let status = '';
  if (giving) status = `Gib ${partner !== null ? `deinem Partner ${name(partner)}` : `${name(receiverOf(s, me))} links von dir`} eine Karte.`;
  else if (s.phase === 'give') status = `${watching ? 'Alle' : 'Die anderen'} geben noch Karten weiter …`;
  else if (stuck) status = s.teams ? 'Du kannst mit keiner Karte ziehen.' : s.drew ? 'Es geht immer noch nichts. Wirf eine Karte ab.' : 'Du kannst nicht ziehen. Tausche eine Karte gegen eine neue.';
  else if (myTurn) {
    if (!card) status = moverOf(s, s.pawns, me) === me ? 'Du bist dran. Wähle eine Karte.' : `Du bist dran und ziehst jetzt für ${name(partner!)}. Wähle eine Karte.`;
    else if (!rank) status = 'Welche Karte soll der Joker sein?';
    else if (rank === '7') status = `${done.length ? 'Noch' : 'Verteile'} ${left} ${left === 1 ? 'Feld' : 'Felder'}: ${pawn ? 'Wohin?' : 'Welche Figur?'}`;
    else if (rank === 'B') status = pawn ? 'Mit welcher Figur tauschen?' : 'Welche deiner Figuren tauschst du?';
    else status = pawn ? 'Wohin?' : 'Welche Figur?';
    if (preview) status += hitHint(s, preview, me, shown.length);
  } else if (s.phase === 'play') status = `${name(s.turn)} überlegt …${partner !== null && !hand.length ? ' Du bist erst beim nächsten Geben wieder dabei.' : ''}`;

  const others = s.players.map((_, i) => (pov + i) % n);
  const log = s.log.flatMap((e) => logLine(s, e, me) ?? []).slice(-8).reverse();
  return (
    <main className="layout skat-layout">
      <section className={`table dog n${n} ${practice ? 'practice' : ''}`} aria-label="Spieltisch">
        <div className="dog-players">
          {others.map((seat) => (
            <div key={seat} className={`seatinfo ${s.phase === 'play' && s.turn === seat ? 'active' : ''}`}>
              <SeatIcon seat={seat} />
              <b>{name(seat)}</b>
              {seat === partner && <span className="badge quiet">Partner</span>}
              <span className="tricks" role="img" aria-label={`${s.hands[seat]!.length} Karten, ${goals(s, seat)} von ${goalsOf(s)} im Ziel`}>
                🂠 {s.hands[seat]!.length} · ⚑ {goals(s, seat)}/{goalsOf(s)}
              </span>
            </div>
          ))}
        </div>
        <div className="dog-mid">
          <DogBoardView
            names={s.players.map((p) => p.name)}
            pawns={pawns}
            goals={goalsOf(s)}
            pov={pov}
            active={s.phase === 'play' ? s.turn : null}
            choices={choices}
            picked={pawn}
            onPick={pickPawn}
            targets={targets.map((hop) => ({ hop, label: hopLabel(hop) }))}
            onTarget={goHop}
            trails={trails}
            hint={hint}
            preview={preview ?? { paths: [], spots: [], hits: tipHits }}
          />
        </div>
        <div className="dog-side">
          <UpdateHint />
          <p className="dog-last">
            {lastPlay ? (
              <>
                <span className="dog-last-card">
                  <DogCard card={lastPlay.card} />
                </span>
                <span>
                  <SeatIcon seat={lastPlay.seat} /> <b>{name(lastPlay.seat)}</b> {logLine(s, lastPlay, me)!.text}
                </span>
              </>
            ) : (
              <span className="small">Noch keine Karte gespielt.</span>
            )}
          </p>
          <ol className="dog-log" aria-label="Letzte Züge">
            {log.map((l, i) => (
              <li key={i}>
                {l.who && <b>{l.who} </b>}
                {l.text}
              </li>
            ))}
          </ol>
        </div>
        <div className={`me ${watching ? 'watching' : ''} ${nudge ? 'nudge' : ''}`}>
          {s.phase === 'finished' ? (
            <div className="panel skat-result" role="status">
              <h2>{resultText(s, me)}</h2>
              <div className="row">{end}</div>
            </div>
          ) : watching ? (
            <>
              <p className="status">{status}</p>
              <OpenHands s={s} seats={others.filter((seat) => isOpenFor(look, seat))} />
            </>
          ) : (
            <>
              {practice?.hint}
              {!practice?.done && (
                <p className="status" aria-live="polite">
                  {status}
                </p>
              )}
              <div className="dog-actions" role="group" aria-label="Dein Zug">
                {giving && (
                  <button className="primary" disabled={!card} onClick={() => act({ type: 'give', seat: me, card: card! })}>
                    {card ? `${cardText(card)} weitergeben` : 'Karte wählen'}
                  </button>
                )}
                {stuck && s.teams && (
                  <button className="primary" onClick={() => act({ type: 'fold', seat: me })}>
                    Alle Karten abgeben
                  </button>
                )}
                {stuck && !s.teams && (
                  <button className="primary" disabled={!card} onClick={() => act({ type: 'discard', seat: me, card: card! })}>
                    {!card ? 'Karte wählen' : s.drew ? `${cardText(card)} abwerfen` : `${cardText(card)} tauschen`}
                  </button>
                )}
                {myTurn && !stuck && card && !rankOf(card) && !done.length && (
                  <div className="dog-ranks" role="group" aria-label="Joker als">
                    {[...ranksOf(card)].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).map((r) => (
                      <button key={r} aria-label={RANK_NAME[r]} aria-pressed={rank === r} disabled={!canPlayRank(s, me, r)} onClick={() => change({ rank: r, pawn: undefined })}>
                        {rankSign(r)}
                      </button>
                    ))}
                  </div>
                )}
                {done.length > 0 && <button onClick={() => change({ done: done.slice(0, -1), pawn: undefined })}>Teilzug zurück</button>}
                {tips && mine && !(stuck && s.teams) && <TipBar tip={tip} onAsk={() => setTip(dogTip(s, me))} />}
              </div>
              <div className="dog-hand" role="group" aria-label="Deine Karten">
                {hand.map((c) => {
                  const usable = giving || (myTurn && (stuck ? !s.teams : canPlayCard(s, me, c)));
                  return (
                    <button key={c} className={`card ${card === c ? 'picked' : ''} ${usable ? 'playable' : ''} ${myTurn && !usable ? 'dim' : ''} ${(tip ?? practice)?.cards.includes(c) ? 'tip' : ''}`} disabled={!usable} aria-pressed={usable ? card === c : undefined} aria-label={cardText(c)} onClick={() => pickCard(c)}>
                      <DogCard card={c} />
                    </button>
                  );
                })}
              </div>
            </>
          )}
          {watching && <div className="sitout">{lookPicker}</div>}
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

const goals = (s: DogState, seat: number): number => s.pawns[seat]!.filter((p) => inGoal(p, s.players.length)).length;
