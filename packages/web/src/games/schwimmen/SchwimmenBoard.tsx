/** Der Schwimmen-Tisch: Mitspieler oben, die drei Karten in der Mitte, die eigene Hand unten. Für lokal und online gleich. */
import { DoneButton } from '../../components/StartPage';
import { NeueErfolgeButton } from '../../components/ErfolgeButton';
import { type ReactNode, useContext, useEffect, useState } from 'react';
import { type Card, cardId } from '@doppelkopf/skat-engine';
import { UpdateHint } from '../../components/UpdateHint';
import { bottomOf, isOpenFor } from '../../components/Watchers';
import type { Look } from '../../net/protocol';
import { PrefsCtx } from '../../prefs-context';
import { backSrc } from '../../table-info';
import { GameCardMark } from '../GameCardMark';
import { TipBar, useTip } from '../TipBar';
import { schwimmenTip } from './tips';
import type { SingleGame } from '../single';
import type { Practice } from '../PracticeParts';
import { type NewsLine, useTableFeel, useTableNews } from '../table-feel';
import { type SkatDeck, skatCardLabel, skatCardSrc } from '../skat/cards';
import { type Action, type LogEntry, type Match, isAlive, points } from './engine';
import { places } from './table';

const pts = (n: number) => String(n).replace('.', ',');
const list = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} und ${names[names.length - 1]}` : (names[0] ?? ''));

/** Was ein Spieler zuletzt getan hat, als kurzer Text unter seinem Namen. */
function actionText(e: LogEntry, deck: SkatDeck): string {
  const knock = 'knock' in e && e.knock ? ', klopft' : '';
  switch (e.type) {
    case 'swap':
      return `${skatCardLabel(e.gave!, deck)} → ${skatCardLabel(e.took!, deck)}${knock}`;
    case 'all':
      return `tauscht alle drei${knock}`;
    case 'pass':
      return 'schiebt';
    case 'knock':
      return 'klopft';
    case 'keep':
      return 'behält das Blatt';
    case 'other':
      return 'nimmt das zweite Päckchen';
    case 'renew':
      return '';
  }
}

function Lives({ m, seat }: { m: Match; seat: number }) {
  const n = m.players[seat]!.lives;
  if (n < 0) {
    const place = places(m)[seat];
    return <span className="badge quiet">{place ? `raus, Platz ${place}` : 'raus'}</span>;
  }
  if (n === 0) return <span className="badge re">schwimmt</span>;
  return (
    <span className="sw-lives" role="img" aria-label={n === 1 ? '1 Leben' : `${n} Leben`}>
      {'●'.repeat(n)}
      <span className="gone">{'○'.repeat(Math.max(0, m.rules.lives - n))}</span>
    </span>
  );
}

function Seat({ m, seat, me, bottom = me, open = false, deck, tools }: { m: Match; seat: number; me: number; /** Wer unten sitzt (Zuschauer: nicht man selbst). */ bottom?: number; /** Zuschauer: Karten offen zeigen. */ open?: boolean; deck: SkatDeck; tools?: ReactNode }) {
  const r = m.round;
  const own = seat === bottom;
  const p = m.players[seat]!;
  const last = [...r.log].reverse().find((e) => e.seat === seat);
  const lost = !!r.result?.losers.includes(seat);
  const played = r.hands[seat]!.length > 0;
  return (
    <div className={`sw-seat ${own ? 'own' : ''} ${isAlive(p) || played ? '' : 'out'} ${lost ? 'lost' : ''}`}>
      <div className={`seatinfo ${r.turn === seat ? 'active' : ''}`}>
        <b>{seat === me ? 'Du' : p.name}</b>
        {r.dealer === seat && (
          <span className="dealer" title="Geber" aria-label="Geber">
            G
          </span>
        )}
        <Lives m={m} seat={seat} />
        {r.knockedBy === seat && <span className="badge kontra">geklopft</span>}
        {tools}
      </div>
      {!own && played && (
        <div className="sw-cards" role="group" aria-label={`Karten von ${p.name}`}>
          {r.hands[seat]!.map((c, i) => (open || r.phase === 'finished' ? <img key={i} src={skatCardSrc(c, deck)} alt={skatCardLabel(c, deck)} /> : <img key={i} src={backSrc()} alt="" />))}
        </div>
      )}
      {!own && (
        <span className="sw-last small">
          {r.phase === 'finished' ? played && <b>{pts(r.result!.points[seat]!)} Punkte</b> : last && isAlive(p) ? actionText(last, deck) : ''}
        </span>
      )}
    </div>
  );
}

function resultText(m: Match, me: number): string {
  const r = m.round.result!;
  const name = (s: number) => (s === me ? 'du' : m.players[s]!.name);
  const by = name(r.by);
  const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
  const end = r.kind === 'feuer' ? `Feuer! ${cap(by)} ${r.by === me ? 'hast' : 'hat'} drei Asse.` : r.kind === '31' ? `${cap(by)} ${r.by === me ? 'hast' : 'hat'} 31.` : '';
  if (r.replay) return `${end} Gleichstand unter allen, die noch schwimmen. Niemand verliert ein Leben, es wird neu gegeben.`.trim();
  const lost = r.losers.filter((s) => !r.out.includes(s));
  const verb = (ss: number[], du: string, er: string, sie: string) => (ss.length > 1 ? sie : ss[0] === me ? du : er);
  const parts = [end];
  if (lost.length) parts.push(`${cap(list(lost.map(name)))} ${verb(lost, 'verlierst', 'verliert', 'verlieren')} ein Leben.`);
  if (r.out.length) parts.push(`${cap(list(r.out.map(name)))} ${verb(r.out, 'bist', 'ist', 'sind')} raus.`);
  return parts.filter(Boolean).join(' ');
}

/** Was seit `from` Einträgen im Protokoll passiert ist, zum Vorlesen. */
export function schwimmenNews(m: Match, from: number, me: number, deck: SkatDeck): NewsLine[] {
  const r = m.round;
  const name = (s: number) => (s === me ? 'Du' : m.players[s]!.name);
  const out = r.log.slice(from).map((e): NewsLine => {
    if (e.type === 'renew') return { kind: 'info', text: 'Alle haben geschoben, neue Karten in der Mitte.' };
    const du = e.seat === me;
    const knock = 'knock' in e && e.knock ? (du ? ' und klopfst' : ' und klopft') : '';
    const what: Record<Exclude<LogEntry['type'], 'renew'>, string> = {
      swap: `${du ? 'tauschst' : 'tauscht'} ${e.gave ? skatCardLabel(e.gave, deck) : ''} gegen ${e.took ? skatCardLabel(e.took, deck) : ''}${knock}`,
      all: `${du ? 'tauschst' : 'tauscht'} alle drei${knock}`,
      pass: du ? 'schiebst' : 'schiebt',
      knock: du ? 'klopfst' : 'klopft',
      keep: `${du ? 'behältst' : 'behält'} das Blatt`,
      other: `${du ? 'nimmst' : 'nimmt'} das zweite Päckchen`,
    };
    return { kind: du ? 'own-card' : e.type === 'swap' && !knock ? 'card' : 'info', text: `${name(e.seat)} ${what[e.type]}.` };
  });
  if (r.phase === 'finished') out.push({ kind: 'info', text: resultText(m, me) });
  else if (r.turn === me) out.push({ kind: 'info', text: r.phase === 'choose' ? 'Du gibst: Blatt behalten oder das zweite Päckchen nehmen?' : `Du bist dran${r.knockedBy !== null ? ', dein letzter Zug' : ''}. In der Mitte: ${r.middle.map((c) => skatCardLabel(c, deck)).join(', ')}.` });
  return out;
}

export interface BoardProps {
  m: Match;
  /** Eigener Sitz (nur Zuschauer -1). */
  me: number;
  /** Nur Zuschauer am Online-Tisch: wessen Karten offen liegen, und die Auswahl dazu (steht unten am Tisch). */
  look?: Look;
  lookPicker?: ReactNode;
  deck: SkatDeck;
  /** Knopf „💡 Tipp“ anbieten. */
  tips?: boolean;
  /** Ein Dialog ist offen: nicht erinnern. */
  paused?: boolean;
  act: (a: Action) => void;
  onNext: () => void;
  /** Online: Man hat schon „weiter“ gedrückt und wartet auf andere. */
  nextLabel?: string;
  /** Weitere Knöpfe nach dem Spiel bzw. für Ausgeschiedene. */
  extra?: ReactNode;
  /** Muss dieser Spieler „weiter“ drücken? (Ausgeschiedene warten online nur.) */
  canNext?: boolean;
  /** Weitere Knöpfe nach dem Spiel (Blatt speichern, Revanche). */
  after?: ReactNode;
  /** Ein Spiel für sich (gespeichertes Blatt): eigene Überschrift und eigener Knopf am Ende. */
  single?: SingleGame;
  /** Übungsspiel: Erklärung über der Hand, vorgeschlagene Karten und eigenes Ende. `other`: Der Geber soll das zweite Päckchen nehmen. */
  practice?: Practice & { other: boolean };
}

export function SchwimmenBoard({ m, me, look, lookPicker, deck, act, onNext, nextLabel, extra, canNext = true, tips = false, after, single, practice, paused }: BoardProps) {
  const r = m.round;
  const spectator = me < 0;
  const pov = bottomOf(me, look, m.players.length);
  const hand = r.hands[pov]!;
  const myTurn = r.turn === me;
  const playing = myTurn && r.phase === 'playing';
  const prefs = useContext(PrefsCtx);
  // Mit dem letzten Zug kann auch das Spiel enden: Die Phase zählt als eigener Schritt.
  const step = r.log.length * 2 + (r.phase === 'finished' ? 1 : 0);
  const nudge = useTableFeel({ mine: myTurn, step: `${m.no}:${step}`, events: { game: m.no, laid: r.log.filter((e) => 'gave' in e && e.gave).length, over: r.phase === 'finished' }, paused: paused || !!practice });
  const news = useTableNews(m, m.no, step, (before) => schwimmenNews(m, before?.round.log.length ?? 0, me, deck), prefs);
  const [tip, setTip] = useTip<Action>(`${m.no}:${step}`);
  const [pick, setPick] = useState<{ hand?: string; middle?: string; all?: boolean }>({});
  // Nach jedem Zug und in jedem neuen Spiel ist die Auswahl wieder leer.
  useEffect(() => setPick({}), [m.no, r.log.length, r.phase]);
  const alive = isAlive(m.players[pov]!);
  // Reihenfolge am Tisch: ab dem linken Nachbarn, so läuft der Zug von links nach rechts.
  const others = m.players.map((_, i) => (pov + 1 + i) % m.players.length).filter((s) => s !== pov);

  const swapped = pick.all ? r.middle : pick.hand && pick.middle ? hand.map((c) => (cardId(c) === pick.hand ? r.middle.find((x) => cardId(x) === pick.middle)! : c)) : null;
  const canKnock = r.knockedBy === null;
  const swap = (knock: boolean) => {
    const k = knock ? { knock: true } : {};
    if (pick.all) act({ type: 'all', seat: me, ...k });
    else act({ type: 'swap', seat: me, hand: pick.hand!, middle: pick.middle!, ...k });
  };

  const card = (c: Card, where: 'hand' | 'middle') => {
    const id = cardId(c);
    const on = pick.all || pick[where] === id;
    return (
      <button
        key={id}
        className={`card ${on ? 'picked' : ''} ${(tip ?? practice)?.cards.includes(id) ? 'tip' : ''}`}
        disabled={!playing}
        aria-pressed={playing ? on : undefined}
        aria-label={skatCardLabel(c, deck)}
        onClick={() => setPick((p) => ({ ...(p.all ? {} : p), [where]: !p.all && p[where] === id ? undefined : id }))}
      >
        <img src={skatCardSrc(c, deck)} alt="" draggable={false} />
        <GameCardMark card={c} deck={deck} />
      </button>
    );
  };

  const turnName = r.turn === null ? '' : m.players[r.turn]!.name;
  const knocker = r.knockedBy === null ? '' : r.knockedBy === me ? 'Du hast geklopft. ' : `${m.players[r.knockedBy]!.name} hat geklopft. `;
  const renewed = r.log.length > 0 && r.log[r.log.length - 1]!.type === 'renew' ? 'Alle haben geschoben, neue Karten in der Mitte. ' : '';
  let status = '';
  if (r.phase === 'choose') status = myTurn ? '' : `${turnName} gibt und wählt ein Blatt …`;
  else if (r.phase === 'playing') status = renewed + knocker + (myTurn ? (r.knockedBy !== null ? 'Dein letzter Zug.' : 'Du bist dran.') : `${turnName} überlegt …`);

  // Ergebnis und Wahl des Gebers stehen in der Mitte statt der Karten, so verdecken sie auch zu neunt nichts.
  const panel =
    r.phase === 'finished' ? (
      <div className="panel skat-result" role="status">
        {!single && m.winner !== null && <h2>{m.winner === me ? 'Du gewinnst die Partie!' : `${m.players[m.winner]!.name} gewinnt die Partie`}</h2>}
        <p>
          <b>{resultText(m, me)}</b>
        </p>
        {!single && !spectator && m.winner !== null && m.winner !== me && <p className="small">Du bist auf Platz {places(m)[me]}.</p>}
        {practice ? practice.end : <div className="row">
          {!single && !spectator && m.winner !== null && <NeueErfolgeButton />}
          {canNext ? (
            <button className="primary" autoFocus disabled={!!nextLabel} onClick={onNext}>
              {nextLabel ?? single?.endLabel ?? (m.winner !== null ? 'Revanche' : 'Nächstes Spiel')}
            </button>
          ) : (
            !spectator && <span className="small">Die anderen spielen weiter.</span>
          )}
          {after}
          {extra}
          {!single && m.winner !== null && <DoneButton />}
        </div>}
      </div>
    ) : r.phase === 'choose' && myTurn ? (
      <div className="panel declare-panel">
        <p>Du gibst. Behältst du dein Blatt, oder nimmst du ungesehen das zweite Päckchen? Das andere kommt offen in die Mitte.</p>
        <div className="row">
          <button className={practice?.other ? '' : 'primary'} onClick={() => act({ type: 'keep', seat: me })}>
            Behalten
          </button>
          <button className={practice?.other ? 'primary' : ''} onClick={() => act({ type: 'other', seat: me })}>Zweites Päckchen</button>
        </div>
      </div>
    ) : null;

  return (
    <main className="layout skat-layout">
      <section className={`table schwimmen n${m.players.length}`} aria-label="Spieltisch">
        <div className="skat-info">
          <span>{single ? single.title : `Spiel ${m.no}`}</span>
          <UpdateHint />
          {m.again && <span>Revanche: gleiche Karten</span>}
          {!single && m.winner === null && <span>noch {m.players.filter(isAlive).length} im Spiel</span>}
        </div>
        <div className="sw-others">
          {others.map((s) => (
            <Seat key={s} m={m} seat={s} me={me} bottom={pov} open={spectator && isOpenFor(look, s)} deck={deck} />
          ))}
        </div>
        <div className="sw-mid">
          {panel ?? (
            <div className="sw-row" role="group" aria-label="Mitte">
              {r.phase === 'choose' ? r.extra.map((_, i) => <img key={i} className="sw-back" src={backSrc()} alt={i ? '' : 'zweites Päckchen, verdeckt'} />) : r.middle.map((c) => card(c, 'middle'))}
            </div>
          )}
          <p className="status" aria-live="polite">
            {status}
          </p>
        </div>
        <div className={`me ${spectator ? 'watching' : ''} ${nudge ? 'nudge' : ''}`}>
          {practice?.hint}
          {spectator || r.phase === 'finished' || (r.phase === 'choose' && myTurn) ? null : !alive ? (
            <div className="panel skat-result">
              <p>Du bist raus und schaust zu.</p>
              {extra && <div className="row">{extra}</div>}
            </div>
          ) : (
            <div className="announce sw-actions" role="group" aria-label="Dein Zug">
              {playing && swapped ? (
                <>
                  <button className="primary" onClick={() => swap(false)}>
                    Tauschen ({pts(points(swapped, m.rules.fire))})
                  </button>
                  {canKnock && <button onClick={() => swap(true)}>Tauschen und klopfen</button>}
                  <button onClick={() => setPick({})}>Doch nicht</button>
                </>
              ) : (
                <>
                  <button disabled={!playing} onClick={() => setPick({ all: true })}>
                    Alle drei
                  </button>
                  <button disabled={!playing} onClick={() => act({ type: 'pass', seat: me })}>
                    Schieben
                  </button>
                  {canKnock && (
                    <button disabled={!playing} onClick={() => act({ type: 'knock', seat: me })}>
                      Klopfen
                    </button>
                  )}
                </>
              )}
            </div>
          )}
          {tips && myTurn && <TipBar tip={tip} onAsk={() => setTip(schwimmenTip(m, me, deck))} />}
          {hand.length > 0 && (
            <div className="sw-row mine" role="group" aria-label={spectator ? `Karten von ${m.players[pov]!.name}` : 'Deine Karten'}>
              {hand.map((c) => card(c, 'hand'))}
            </div>
          )}
          <Seat m={m} seat={pov} me={me} bottom={pov} deck={deck} tools={hand.length > 0 && <span className="tricks">{pts(points(hand, m.rules.fire))} Punkte</span>} />
          {playing && !swapped && <p className="small sw-hint">{pick.hand ? 'Jetzt eine Karte aus der Mitte.' : pick.middle ? 'Jetzt eine deiner Karten.' : 'Zum Tauschen eine deiner Karten und eine aus der Mitte auswählen.'}</p>}
          {spectator && <div className="sitout">{lookPicker}</div>}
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
