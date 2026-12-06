import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  type Card,
  type GameState,
  type AnnouncementLevel,
  type Party,
  type Seat,
  SEATS,
  cardId,
  cardLabel,
  currentWinningPlayIndex,
  isTrump,
  knownParty,
  legalAnnouncements,
  legalPlays,
  legalReservations,
  nextGame,
  recordGame,
  sortHand,
  totalDeals,
  trumpScheme,
} from '@doppelkopf/engine';
import { type Speed, type Table, actorOf, newTable, useTable } from './useTable';
import { DEFAULT_PREFS, type Prefs, THEMES, usePrefs } from './prefs';

const PrefsCtx = createContext<Prefs>(DEFAULT_PREFS);
import { announcementLabel, contractLabel as rawContractLabel, itemLabel, partyLabel, reservationLabel } from './labels';

/** Vertragsbezeichnung mit „dir“ statt „Du“, wo es grammatisch nötig ist. */
const contractLabel: typeof rawContractLabel = (c, name) =>
  rawContractLabel(c, name).replace('von Du', 'von dir').replace('Du hat', 'Du hast').replace('mit Du', 'mit dir');

const BASE = import.meta.env.BASE_URL;
const cardSrc = (c: Card) => `${BASE}cards/${cardId(c)}.webp`;
const BACK = `${BASE}cards/back.webp`;

/** Bildschirmposition eines Sitzes aus Sicht des Menschen: 0 unten, 1 links, 2 oben, 3 rechts. */
const posOf = (seat: Seat, human: Seat) => (seat - human + 4) % 4;
const POS = ['bottom', 'left', 'top', 'right'] as const;

/** Name eines Tischspielers (Index in `players`); der Mensch ist immer Index 0. */
const playerName = (t: Table, p: number) => (p === 0 ? 'Du' : t.session.players[p]!.name);
const verb = (who: string, du: string, er: string) => `${who} ${who === 'Du' ? du : er}`;

/** Wer im laufenden und im nächsten Spiel gibt und die erste Karte legt. */
function dealInfo(t: Table): { now: string; next: string | null } {
  const g = t.game;
  const sp = t.next.seatPlayers;
  const c = g.contract;
  const leadSeat = c?.type === 'solo' && c.pflicht ? c.soloist : ((g.config.dealer + 1) % 4);
  const now = `${verb(playerName(t, sp[g.config.dealer]!), 'gibst', 'gibt')}, ${verb(playerName(t, sp[leadSeat]!), 'kommst', 'kommt')} raus.`;
  let next: string | null = null;
  if (g.phase === 'finished') {
    const n = nextGame(recordGame(t.session, g, t.next));
    if (n) next = `${verb(playerName(t, n.seatPlayers[3]), 'gibst', 'gibt')}, ${verb(playerName(t, n.seatPlayers[n.config.forcedSoloist ?? 0]), 'kommst', 'kommt')} raus.`;
  } else if (!t.session.finished) {
    const n = t.session.players.length;
    const d = (t.session.dealer + 1) % n;
    next = `${verb(playerName(t, d), 'gibst', 'gibt')}, ${verb(playerName(t, (d + 1) % n), 'kommst', 'kommt')} raus.`;
  }
  return { now, next };
}

function nameOf(t: Table, seat: number): string {
  const p = t.session.players[t.next.seatPlayers[seat]!]!;
  return seat === t.human ? 'Du' : p.name;
}

export default function App() {
  const { table, act, error, setError, speed, setSpeed, continueSession, restart } = useTable(() => newTable('Du', 4));
  const { prefs, update } = usePrefs();
  const [setupOpen, setSetupOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const g = table.game;
  const h = table.human;
  const actor = actorOf(g);
  const name = (s: number) => nameOf(table, s);

  const scheme = g.contract ? trumpScheme(g) : 'karo';
  const hand = useMemo(() => sortHand(g.hands[h]!, scheme, g.schweine), [g, h, scheme]);
  const legal = useMemo(() => new Set(actor === h && g.phase === 'playing' ? legalPlays(g).map(cardId) : []), [g, actor, h]);

  const selecting =
    actor === h && (g.phase === 'armut-geben' || g.phase === 'armut-rueckgabe') ? (g.contract?.type === 'armut' ? g.contract.cardCount : 0) : 0;
  // Beim Abgeben der Armut sind alle Trümpfe Pflicht: vorauswählen.
  const sel = selecting && g.phase === 'armut-geben' && selected.length === 0
    ? hand.filter((c) => isTrump(c, 'karo')).map(cardId)
    : selected;

  const onCard = (c: Card) => {
    const id = cardId(c);
    if (selecting) {
      setSelected(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
      return;
    }
    if (legal.has(id)) act({ type: 'play', seat: h, card: id });
  };

  const myParty = g.parties[h] ?? null;
  const announcements = g.phase === 'playing' ? legalAnnouncements(g, h) : [];
  const gameNo = Math.min(table.session.games.length + 1, totalDeals(table.session));

  const ask =
    g.phase === 'reservations' && actor === h ? (
      <Reservations table={table} onPick={(r) => act({ type: 'declare', seat: h, reservation: r })} />
    ) :    g.phase === 'armut-angebot' && actor === h && g.contract?.type === 'armut' ? (
        <div className="panel" role="dialog" aria-label="Armut mitnehmen?">
          <h2>Armut mitnehmen?</h2>
          <p>
            {name(g.contract.poor)} hat Armut und gibt {g.contract.cardCount} Karten ab. Wer mitnimmt, spielt mit {name(g.contract.poor)} als Re und
            gibt {g.contract.cardCount} Karten zurück.
          </p>
          <div className="row">
            <button className="primary" onClick={() => act({ type: 'armut-answer', seat: h, accept: true })}>
              Mitnehmen
            </button>
            <button onClick={() => act({ type: 'armut-answer', seat: h, accept: false })}>Ablehnen</button>
          </div>
        </div>
      ) : null;

  return (
    <PrefsCtx.Provider value={prefs}>
    <div className="app">
      <header className="bar">
        <h1>Doppelkopf</h1>
        <div className="info">
          <span>
            Spiel {gameNo} von {totalDeals(table.session)}
          </span>
          <span className="contract">{contractLabel(g.contract, name)}</span>
          {g.schweine.length > 0 && <span>Schweine: {g.schweine.map((s) => `${name(s.holder)} (Karo ${s.rank === 'A' ? 'Ass' : s.rank === 'K' ? 'König' : s.rank})`).join(', ')}</span>}
        </div>
        <div className="tools">
          <label>
            <span className="lbl">Tempo </span>
            <select value={speed} onChange={(e) => setSpeed(e.target.value as Speed)}>
              <option value="langsam">langsam</option>
              <option value="normal">normal</option>
              <option value="schnell">schnell</option>
            </select>
          </label>
          <button onClick={() => setSettingsOpen(true)}>Einstellungen</button>
          <button className="ghost" onClick={() => setSetupOpen(true)}>
            Neue Runde
          </button>
        </div>
      </header>

      <main className="layout">
        <section className="table" aria-label="Spieltisch">
          {SEATS.filter((s) => s !== h).map((s) => (
            <Opponent key={s} table={table} seat={s} active={actor === s} />
          ))}
          <Trick table={table} highlight={prefs.highlightHighest}>
            {ask}
          </Trick>
          <div className="me">
            <SeatInfo table={table} seat={h} active={actor === h} />
            {announcements.length > 0 && myParty && (
              <AnnounceBar
                mode={prefs.announceMode}
                levels={announcements}
                party={myParty}
                onAnnounce={(l) => act({ type: 'announce', seat: h, level: l })}
              />
            )}
            {selecting > 0 && (
              <div className="selectbar">
                <span>
                  {g.phase === 'armut-geben'
                    ? `Armut: Wähle ${selecting} Karten zum Abgeben, alle Trümpfe müssen dabei sein.`
                    : `Gib ${selecting} ${g.contract?.type === 'armut' && g.contract.cardCount === 4 ? 'Trümpfe' : 'Karten'} an ${name(g.contract?.type === 'armut' ? g.contract.poor : 0)} zurück.`}
                </span>
                <button
                  className="primary"
                  disabled={sel.length !== selecting}
                  onClick={() => {
                    act(g.phase === 'armut-geben' ? { type: 'armut-give', seat: h, cards: sel } : { type: 'armut-return', seat: h, cards: sel });
                    setSelected([]);
                  }}
                >
                  {sel.length}/{selecting} {g.phase === 'armut-geben' ? 'abgeben' : 'zurückgeben'}
                </button>
              </div>
            )}
            <div className="hand" style={{ ['--n' as string]: hand.length }}>
              {hand.map((c) => {
                const id = cardId(c);
                const playable = legal.has(id);
                const picked = selecting > 0 && sel.includes(id);
                const dim = actor === h && g.phase === 'playing' && !playable;
                return (
                  <button
                    key={id}
                    className={`card ${playable ? 'playable' : ''} ${picked ? 'picked' : ''} ${dim ? 'dim' : ''}`}
                    onClick={() => onCard(c)}
                    disabled={!(playable || selecting > 0)}
                    aria-label={cardLabel(c)}
                  >
                    <img src={cardSrc(c)} alt="" draggable={false} />
                  </button>
                );
              })}
            </div>
          </div>
          {error && (
            <div className="error" role="alert" onClick={() => setError(null)}>
              {error}
            </div>
          )}
        </section>

        <Scores table={table} myParty={myParty} />
      </main>

      {g.phase === 'finished' && !table.session.finished && <Result table={table} onNext={continueSession} />}
      {table.session.finished && <Final table={table} onRestart={() => setSetupOpen(true)} />}
      {settingsOpen && <Settings prefs={prefs} update={update} onClose={() => setSettingsOpen(false)} />}
      {setupOpen && (
        <Setup
          onCancel={() => setSetupOpen(false)}
          onStart={(n, r) => {
            restart(n, r);
            setSelected([]);
            setSetupOpen(false);
          }}
        />
      )}
    </div>
    </PrefsCtx.Provider>
  );
}

function AnnounceBar({
  mode,
  levels,
  party,
  onAnnounce,
}: {
  mode: Prefs['announceMode'];
  levels: AnnouncementLevel[];
  party: Party;
  onAnnounce: (l: AnnouncementLevel) => void;
}) {
  const [open, setOpen] = useState(false);
  const row = (
    <div className="announce" role="group" aria-label="Ansagen">
      {levels.map((l) => (
        <button
          key={l}
          className={`ann ${l === 're-kontra' ? party : ''}`}
          onClick={() => {
            onAnnounce(l);
            setOpen(false);
          }}
        >
          {announcementLabel(l, party)}
        </button>
      ))}
      {mode === 'klappe' && <button onClick={() => setOpen(false)}>Abbrechen</button>}
    </div>
  );
  if (mode === 'zeile' || open) return row;
  return (
    <div className="announce">
      <button className="annopen" onClick={() => setOpen(true)} aria-expanded={false}>
        An- und Absagen
      </button>
    </div>
  );
}

function Badges({ g, seat, viewer }: { g: GameState; seat: Seat; viewer: Seat }) {
  const party = knownParty(g, viewer, seat);
  const anns = g.announcements.filter((a) => a.seat === seat);
  const res = g.phase === 'reservations' ? g.reservations[seat] : null;
  const c = g.contract;
  const leadSeat = c?.type === 'solo' && c.pflicht ? c.soloist : (g.config.dealer + 1) % 4;
  const beforeFirstCard = g.tricks.length === 0 && (g.currentTrick?.plays.length ?? 0) === 0 && g.phase !== 'finished';
  return (
    <span className="badges">
      {party && g.phase !== 'reservations' && !anns.some((a) => a.level === 're-kontra') && <span className={`badge ${party}`}>{partyLabel(party)}</span>}
      {anns.map((a, i) => (
        <span key={i} className="badge said">
          {announcementLabel(a.level, a.party)}!
        </span>
      ))}
      {beforeFirstCard && seat === leadSeat && <span className="badge lead">kommt raus</span>}
      {res && <span className="badge quiet">{res.type === 'gesund' ? 'gesund' : 'Vorbehalt'}</span>}
    </span>
  );
}

function SeatInfo({ table, seat, active }: { table: Table; seat: Seat; active: boolean }) {
  const g = table.game;
  const won = g.tricks.filter((t) => t.winner === seat);
  const prefs = useContext(PrefsCtx);
  return (
    <div className={`seatinfo ${active ? 'active' : ''}`}>
      <strong>{nameOf(table, seat)}</strong>
      {g.config.dealer === seat && <span className="dealer" title="Geber">G</span>}
      {(prefs.showTricks || (prefs.showEyes && seat === table.human && won.length > 0)) && (
        <span className="tricks">
          {prefs.showTricks && `${won.length} ${won.length === 1 ? 'Stich' : 'Stiche'}`}
          {prefs.showTricks && prefs.showEyes && seat === table.human && won.length > 0 && ' · '}
          {prefs.showEyes && seat === table.human && won.length > 0 && `${won.reduce((s, t) => s + t.eyes, 0)} Augen`}
        </span>
      )}
      <Badges g={g} seat={seat} viewer={table.human} />
    </div>
  );
}

function Opponent({ table, seat, active }: { table: Table; seat: Seat; active: boolean }) {
  const n = table.game.hands[seat]!.length;
  return (
    <div className={`opp ${POS[posOf(seat, table.human)]}`}>
      <SeatInfo table={table} seat={seat} active={active} />
      <div className="backs" aria-label={`${n} Karten`}>
        {Array.from({ length: n }, (_, i) => (
          <img key={i} src={BACK} alt="" />
        ))}
      </div>
    </div>
  );
}

function Trick({ table, highlight, children }: { table: Table; highlight: boolean; children?: React.ReactNode }) {
  const g = table.game;
  const current = g.currentTrick?.plays ?? [];
  const last = g.tricks[g.tricks.length - 1];
  const [peek, setPeek] = useState(false);
  // Beim nächsten Stich wieder den laufenden zeigen.
  useEffect(() => setPeek(false), [g.tricks.length]);
  const autoLast = current.length === 0 && !!last;
  const showingLast = !!last && (autoLast || peek);
  const plays = showingLast ? last!.plays : current;
  const best = showingLast ? plays.findIndex((p) => p.seat === last!.winner) : highlight ? currentWinningPlayIndex(g) : null;
  const actor = actorOf(g);
  const name = (s: number) => nameOf(table, s);

  let status = '';
  if (g.phase === 'reservations') status = actor === table.human ? 'Dein Vorbehalt?' : `${name(actor!)} überlegt …`;
  else if (g.phase.startsWith('armut')) status = actor === table.human ? '' : `${name(actor!)} ist bei der Armut dran …`;
  else if (g.phase === 'playing') {
    const who = actor === table.human ? 'Du spielst' : `${name(actor!)} spielt`;
    status = peek && !autoLast ? `Letzter Stich: an ${last!.winner === table.human ? 'dich' : name(last!.winner)} (${last!.eyes} Augen).` : showingLast ? `Stich an ${last.winner === table.human ? 'dich' : name(last.winner)} (${last.eyes} Augen). ${who} aus.` : actor === table.human ? 'Du bist am Zug' : '';
  } else if (g.phase === 'finished' && last) status = `Letzter Stich an ${last.winner === table.human ? 'dich' : name(last.winner)}`;

  return (
    <div className="trickzone">
      {children}
      <div hidden={!!children} className={`trick ${showingLast ? 'done' : ''}`}>
        {plays.map((p, i) => (
          <img
            key={cardId(p.card)}
            src={cardSrc(p.card)}
            alt={`${name(p.seat)}: ${cardLabel(p.card)}`}
            className={`tc ${POS[posOf(p.seat, table.human)]} ${i === best ? 'best' : ''}`}
            style={{ zIndex: i + 1 }}
          />
        ))}
      </div>
      <p className="status" aria-live="polite">
        {status}
        {g.phase === 'playing' && <span className="trickno"> Stich {Math.min(g.tricks.length + 1, 12)}</span>}
      </p>
      {!children && last && !autoLast && (
        <button className="peek" onClick={() => setPeek(!peek)} aria-pressed={peek}>
          {peek ? 'Zurück zum Stich' : 'Letzten Stich ansehen'}
        </button>
      )}
    </div>
  );
}

function Scores({ table, myParty }: { table: Table; myParty: Party | null }) {
  const prefs = useContext(PrefsCtx);
  const info = dealInfo(table);
  const g = table.game;
  const h = table.human;
  const s = table.session;
  const partners = SEATS.filter((x) => knownParty(g, h, x) === myParty);
  const partyEyes = g.tricks.filter((t) => partners.includes(t.winner)).reduce((a, t) => a + t.eyes, 0);
  const myEyes = g.tricks.filter((t) => t.winner === h).reduce((a, t) => a + t.eyes, 0);
  const soli = s.players.map((_, i) =>
    s.games.filter((sg) => sg.report.contract.type === 'solo' && sg.seatPlayers[(sg.report.contract as { soloist: number }).soloist] === i).length,
  );
  const order = s.players.map((p, i) => ({ name: i === 0 ? 'Du' : p.name, total: s.totals[i]!, me: i === 0, soli: soli[i]! }));
  return (
    <aside className="scores">
      {prefs.showEyes && g.phase !== 'reservations' && myParty && (
        <div className="eyes">
          <h2>Dieses Spiel</h2>
          <p>
            Du bist <b className={myParty}>{partyLabel(myParty)}</b>
            {partners.length > 1 ? ` mit ${partners.filter((x) => x !== h).map((x) => nameOf(table, x)).join(', ')}` : ''}.
          </p>
          <div className="meter" aria-label={`${partyEyes} von 240 Augen`}>
            <i style={{ width: `${(partyEyes / 240) * 100}%` }} />
            <em style={{ left: `${(121 / 240) * 100}%` }} />
          </div>
          <p className="small">
            {partners.length > 1 ? `Eure Partei: ${partyEyes}` : `Deine Stiche: ${myEyes}`} Augen, {myParty === 're' ? '121' : '120'} zum Sieg
          </p>
        </div>
      )}
      <h2>{prefs.showTotals ? 'Punktestand' : 'Spieler'}</h2>
      <table>
        <thead>
          <tr>
            <th>Spieler</th>
            <th className="solo">Solo</th>
            {prefs.showTotals && <th className="num">Punkte</th>}
          </tr>
        </thead>
        <tbody>
          {order.map((p) => (
            <tr key={p.name} className={p.me ? 'mine' : ''}>
              <td>{p.name}</td>
              <td className="solo">{p.soli > 0 ? (p.soli > 1 ? `${p.soli}×` : 'gespielt') : '–'}</td>
              {prefs.showTotals && <td className="num">{p.total > 0 ? `+${p.total}` : p.total}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="next">
        Dieses Spiel: {info.now}
        {info.next && (
          <>
            <br />
            Nächstes Spiel: {info.next}
          </>
        )}
      </p>
      {s.games.length > 0 && (
        <details>
          <summary>Bisherige Spiele ({s.games.length})</summary>
          <ol className="history">
            {s.games
              .slice()
              .reverse()
              .map((sg, i) => {
                const seat = sg.seatPlayers.indexOf(0);
                const pts = sg.report.result.scores[seat]!;
                return (
                  <li key={i} value={s.games.length - i}>
                    {contractLabel(sg.report.contract, (x) => (x === seat ? 'Du' : s.players[sg.seatPlayers[x]!]!.name))}
                    {prefs.showTotals && <span className={`num ${pts > 0 ? 'plus' : pts < 0 ? 'minus' : ''}`}>{pts > 0 ? `+${pts}` : pts}</span>}
                  </li>
                );
              })}
          </ol>
        </details>
      )}
    </aside>
  );
}

function Dialog({ title, children, wide }: { title: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="scrim">
      <div className={`dialog ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

function Reservations({ table, onPick }: { table: Table; onPick: (r: ReturnType<typeof legalReservations>[number]) => void }) {
  const g = table.game;
  const options = legalReservations(g, table.human);
  const plain = options.filter((r) => r.type !== 'solo');
  const soli = options.filter((r) => r.type === 'solo');
  const before = SEATS.filter((s) => g.reservations[s] !== null);
  return (
    <div className="panel" role="dialog" aria-label="Vorbehalt">
      <div>
        <h2>Gesund oder Vorbehalt?</h2>
        {before.length > 0 && (
          <p className="small">{before.map((s) => `${nameOf(table, s)}: ${g.reservations[s]!.type === 'gesund' ? 'gesund' : 'Vorbehalt'}`).join(' · ')}</p>
        )}
        <div className="res">
          {plain.map((r) => (
            <button key={r.type} onClick={() => onPick(r)}>
              {reservationLabel(r)}
            </button>
          ))}
        </div>
        {soli.length > 0 && (
          <details>
            <summary>Solo spielen</summary>
            <div className="row soli">
              {soli.map((r) => (
                <button key={reservationLabel(r)} onClick={() => onPick(r)}>
                  {reservationLabel(r)}
                </button>
              ))}
            </div>
          </details>
        )}
      </div>
    </div>
  );
}

function Result({ table, onNext }: { table: Table; onNext: () => void }) {
  const g = table.game;
  const r = g.result!;
  const h = table.human;
  const name = (s: number) => nameOf(table, s);
  const mine = r.scores[h]!;
  const none = r.scoring === 'kein-spiel';
  const title = none ? 'Kein Spiel' : r.winner ? `${partyLabel(r.winner)} gewinnt` : 'Keine Partei gewinnt';
  const members = (p: Party) => SEATS.filter((s) => r.parties[s] === p).map(name).join(', ');
  return (
    <Dialog title={title} wide>
      {none ? (
        <p>{contractLabel(g.contract, name)}. Es wird neu gegeben.</p>
      ) : (
        <>
          <p className={`big ${mine > 0 ? 'plus' : mine < 0 ? 'minus' : ''}`}>
            {mine > 0 ? `+${mine}` : mine} für dich
          </p>
          <div className="sides">
            {(['re', 'kontra'] as const).map((p) => (
              <div key={p} className={`side ${p} ${r.winner === p ? 'won' : ''}`}>
                <b>{partyLabel(p)}</b>
                <span>{members(p)}</span>
                <span className="eyesbig">{r.eyes[p]} Augen</span>
                <span className="small">{r.tricks[p]} {r.tricks[p] === 1 ? 'Stich' : 'Stiche'}</span>
              </div>
            ))}
          </div>
          <table className="items">
            <tbody>
              {r.items.map((it, i) => (
                <tr key={i}>
                  <td>{itemLabel(it)}</td>
                  <td>{partyLabel(it.party)}</td>
                  <td className="num">{it.points}</td>
                </tr>
              ))}
              <tr className="sum">
                <td>Spielwert{r.scoring === 'solo' ? ' (Solist dreifach)' : ''}</td>
                <td />
                <td className="num">{Math.abs(r.reValue)}</td>
              </tr>
            </tbody>
          </table>
        </>
      )}
      {dealInfo(table).next && <p className="small">Nächstes Spiel: {dealInfo(table).next}</p>}
      <div className="row end">
        <button className="primary" autoFocus onClick={onNext}>
          Nächstes Spiel
        </button>
      </div>
    </Dialog>
  );
}

function Final({ table, onRestart }: { table: Table; onRestart: () => void }) {
  const s = table.session;
  const rows = s.players.map((p, i) => ({ name: i === 0 ? 'Du' : p.name, total: s.totals[i]! })).sort((a, b) => b.total - a.total);
  return (
    <Dialog title="Rundenende">
      <ol className="final">
        {rows.map((r) => (
          <li key={r.name}>
            <span>{r.name}</span>
            <span className="num">{r.total > 0 ? `+${r.total}` : r.total}</span>
          </li>
        ))}
      </ol>
      <div className="row end">
        <button className="primary" onClick={onRestart}>
          Neue Runde
        </button>
      </div>
    </Dialog>
  );
}

function Setup({ onStart, onCancel }: { onStart: (name: string, rounds: number) => void; onCancel: () => void }) {
  const [rounds, setRounds] = useState(4);
  return (
    <Dialog title="Neue Runde">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onStart('Du', rounds);
        }}
      >
        <p>Du spielst gegen drei Computergegner. Eine Runde heißt: jeder gibt einmal, also 4 Spiele je Runde.</p>
        <label className="field">
          Runden
          <select value={rounds} onChange={(e) => setRounds(Number(e.target.value))}>
            {[4, 8, 16].map((n) => (
              <option key={n} value={n}>
                {n} ({n * 4} Spiele)
              </option>
            ))}
          </select>
        </label>
        <div className="row end">
          <button type="button" onClick={onCancel}>
            Abbrechen
          </button>
          <button className="primary" type="submit">
            Mischen und geben
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function Settings({ prefs, update, onClose }: { prefs: Prefs; update: (p: Partial<Prefs>) => void; onClose: () => void }) {
  const toggles: { key: 'showTricks' | 'showEyes' | 'showTotals' | 'highlightHighest'; label: string }[] = [
    { key: 'showTricks', label: 'Anzahl der Stiche anzeigen' },
    { key: 'showEyes', label: 'Augen im laufenden Spiel anzeigen' },
    { key: 'showTotals', label: 'Punktestand anzeigen' },
    { key: 'highlightHighest', label: 'Höchste Karte im Stich einrahmen' },
  ];
  return (
    <Dialog title="Einstellungen" wide>
      <h3 className="sub">Hintergrund</h3>
      <div className="themes">
        {THEMES.map((th) => (
          <button key={th.id} aria-pressed={prefs.theme === th.id} onClick={() => update({ theme: th.id })}>
            <i style={{ background: th.bg }} />
            {th.name}
          </button>
        ))}
      </div>
      <h3 className="sub">Gelegte Karten</h3>
      <div className="choices">
        {[true, false].map((on) => (
          <button key={String(on)} className="choice" aria-pressed={prefs.animate === on} onClick={() => update({ animate: on })}>
            <DemoTrick animate={on} />
            {on ? 'Mit Legeanimation' : 'Karte liegt sofort'}
          </button>
        ))}
      </div>
      <h3 className="sub">An- und Absagen</h3>
      <div className="choices">
        {(['klappe', 'zeile'] as const).map((m) => (
          <button key={m} className="choice" aria-pressed={prefs.announceMode === m} onClick={() => update({ announceMode: m })}>
            <DemoAnnounce mode={m} />
            {m === 'klappe' ? 'Aufklappen über Knopf' : 'Immer als Zeile'}
          </button>
        ))}
      </div>
      <h3 className="sub">Anzeige</h3>
      {toggles.map((x) => (
        <label key={x.key} className="check">
          <input type="checkbox" checked={prefs[x.key]} onChange={(e) => update({ [x.key]: e.target.checked })} />
          {x.label}
        </label>
      ))}
      <div className="row end">
        <button className="primary" autoFocus onClick={onClose}>
          Fertig
        </button>
      </div>
    </Dialog>
  );
}

/** Takt für die Vorschauen in den Einstellungen. */
function useTick(ms: number): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setN((x) => x + 1), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return n;
}

const DEMO_CARDS = ['kreuz-D-1', 'herz-10-1', 'karo-A-1'];

/** Kleine Vorschau: Karten fallen nacheinander in den Stich, mit oder ohne Animation. */
function DemoTrick({ animate }: { animate: boolean }) {
  const n = useTick(900) % (DEMO_CARDS.length + 2);
  return (
    <span className={`demo ${animate ? '' : 'still'}`} aria-hidden="true">
      {DEMO_CARDS.slice(0, Math.min(n, DEMO_CARDS.length)).map((id, i) => (
        <img key={id} src={`${BASE}cards/${id}.webp`} alt="" style={{ left: `${14 + i * 26}%`, rotate: `${(i - 1) * 6}deg` }} />
      ))}
    </span>
  );
}

/** Kleine Vorschau der beiden Ansage-Varianten. */
function DemoAnnounce({ mode }: { mode: Prefs['announceMode'] }) {
  const tick = useTick(1400);
  const open = mode === 'zeile' || tick % 2 === 1;
  return (
    <span className="demo ann-demo" aria-hidden="true">
      {open ? (
        <>
          <i className="pill re">Re</i>
          <i className="pill">keine 90</i>
          {mode === 'klappe' && <i className="pill">Abbrechen</i>}
        </>
      ) : (
        <i className="pill">An- und Absagen</i>
      )}
    </span>
  );
}
