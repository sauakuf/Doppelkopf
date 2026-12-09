import { useCallback, useEffect, useState } from 'react';
import { RATING_START } from '@doppelkopf/engine';
import { type Account, liga, loadAccount, login, loginLink, saveAccount } from '../account';
import { RatingChart } from './RatingView';

const fmt = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const date = (iso: string) => new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });

/** Feste Reihenfolge der Linienfarben (nach Beitritt zur Gruppe, nicht nach Platz). */
const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];

interface Member {
  id: string;
  name: string;
  start: number | null;
  games: number;
}
interface Group {
  id: string;
  name: string;
  code: string;
  season: number;
  owner: string;
  members: Member[];
  votes: string[];
}
interface Standing {
  id: string;
  name: string;
  rating: number;
  games: number;
  computer?: boolean;
}
interface Board {
  scope: string;
  players: Standing[];
  history: Record<string, { t: string; r: number }[]>;
  season?: number;
}

/** Online-Rangliste mit Spielerkonto: global, je Gruppe, je Saison und als Dauerwertung. */
export function LeagueView({ serverUrl, suggestedName }: { serverUrl: string; suggestedName: string }) {
  const [account, setAccount] = useState<Account | null>(() => loadAccount(serverUrl));
  if (!account) return <AccountSetup serverUrl={serverUrl} suggestedName={suggestedName} onDone={setAccount} />;
  return (
    <LoggedIn
      account={account}
      onLogout={() => {
        saveAccount(null);
        setAccount(null);
      }}
    />
  );
}

function AccountSetup({ serverUrl, suggestedName, onDone }: { serverUrl: string; suggestedName: string; onDone: (a: Account) => void }) {
  const [name, setName] = useState(suggestedName);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<Account>) => {
    setBusy(true);
    setError('');
    try {
      onDone(await f());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="league-setup">
      <p className="small">
        Für die Online-Rangliste brauchst du ein Spielerkonto. Es hat kein Passwort: Du bekommst einen Anmeldecode, mit dem du dich auch auf anderen Geräten anmeldest. Gewertet
        werden beendete Runden an Server-Tischen („Server spielt“).
      </p>
      <h3 className="sub">Neues Konto</h3>
      <div className="row">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Dein Name" maxLength={20} aria-label="Name für das Konto" />
        <button className="primary" disabled={busy || !name.trim()} onClick={() => run(async () => {
          const a = await liga<{ id: string; name: string; secret: string }>(serverUrl, 'konto-neu', { name });
          const acc = { server: serverUrl, ...a };
          saveAccount(acc);
          return acc;
        })}>
          Konto anlegen
        </button>
      </div>
      <h3 className="sub">Schon ein Konto?</h3>
      <div className="row">
        <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Anmeldecode, z. B. ABCD-EFGH-…" aria-label="Anmeldecode" autoCapitalize="characters" />
        <button disabled={busy || code.trim().length < 8} onClick={() => run(() => login(serverUrl, code))}>
          Anmelden
        </button>
      </div>
      {error && <p className="small error">{error}</p>}
    </div>
  );
}

function LoggedIn({ account, onLogout }: { account: Account; onLogout: () => void }) {
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [error, setError] = useState('');
  const [view, setView] = useState<string>('global');
  const [season, setSeason] = useState<number | 'dauer' | null>(null);
  const [showCode, setShowCode] = useState(false);
  const call = useCallback(<T,>(op: string, body: Record<string, unknown> = {}) => liga<T>(account.server, op, { secret: account.secret, ...body }), [account]);
  const reload = useCallback(() => {
    call<{ groups: Group[] }>('konto')
      .then((r) => setGroups(r.groups))
      .catch((e: Error) => setError(e.message));
  }, [call]);
  useEffect(reload, [reload]);
  const group = groups?.find((g) => g.id === view) ?? null;
  const updateGroup = (g: Group) => setGroups((gs) => (gs ?? []).map((x) => (x.id === g.id ? g : x)));

  return (
    <div className="league">
      <div className="row league-head">
        <span className="small">
          Angemeldet als <b>{account.name}</b>
        </span>
        <button className="link" onClick={() => setShowCode((x) => !x)}>
          {showCode ? 'Anmeldecode ausblenden' : 'Anmeldecode zeigen'}
        </button>
      </div>
      {showCode && (
        <div className="league-code small">
          <p>
            Anmeldecode: <code>{account.secret}</code>. Damit meldest du dich auf einem anderen Gerät an (Statistik → Rangliste → Online). Gib ihn niemandem, sonst spielt er unter
            deinem Namen.
          </p>
          <div className="row">
            <button onClick={() => void navigator.clipboard?.writeText(loginLink(account))}>Anmeldelink kopieren</button>
            <button onClick={onLogout}>Auf diesem Gerät abmelden</button>
          </div>
        </div>
      )}
      {error && <p className="small error">{error}</p>}
      <div className="row league-pick">
        <label className="field">
          Wertung
          <select
            value={view}
            onChange={(e) => {
              setView(e.target.value);
              setSeason(null);
            }}
          >
            <option value="global">Global (alle Konten)</option>
            {groups?.map((g) => (
              <option key={g.id} value={g.id}>
                Gruppe {g.name}
              </option>
            ))}
          </select>
        </label>
        {group && (
          <label className="field">
            Zeitraum
            <select value={String(season ?? group.season)} onChange={(e) => setSeason(e.target.value === 'dauer' ? 'dauer' : Number(e.target.value))}>
              {Array.from({ length: group.season }, (_, i) => group.season - i).map((n) => (
                <option key={n} value={n}>
                  Saison {n}
                  {n === group.season ? ' (läuft)' : ''}
                </option>
              ))}
              <option value="dauer">Dauerwertung</option>
            </select>
          </label>
        )}
      </div>
      {group ? (
        <GroupBoard key={`${group.id}:${season}:${group.season}:${group.members.map((m) => `${m.id}=${m.start}`).join()}`} call={call} group={group} season={season} me={account.id} />
      ) : (
        <GlobalBoard call={call} me={account.id} />
      )}
      {group && <GroupAdmin group={group} me={account.id} call={call} onChange={updateGroup} onLeft={() => (setView('global'), reload())} />}
      <GroupJoin
        call={call}
        onJoined={(g) => {
          setGroups((gs) => [...(gs ?? []).filter((x) => x.id !== g.id), g]);
          setView(g.id);
          setSeason(null);
        }}
      />
    </div>
  );
}

function useBoard(load: () => Promise<Board>) {
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    load()
      .then(setBoard)
      .catch((e: Error) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { board, error };
}

function GlobalBoard({ call, me }: { call: <T>(op: string, body?: Record<string, unknown>) => Promise<T>; me: string }) {
  const { board, error } = useBoard(() => call<Board>('rangliste', { scope: 'global' }));
  if (error) return <p className="small error">{error}</p>;
  if (!board) return <p className="small">Lade die Rangliste …</p>;
  const humans = board.players.filter((p) => !p.computer);
  return (
    <>
      <RatingChart points={board.history[me] ?? []} label="Dein globaler Rangwert" />
      {humans.length ? <StandingTable rows={board.players} me={me} /> : <p className="small">Noch keine Runde an Server-Tischen gewertet.</p>}
    </>
  );
}

function GroupBoard({ call, group, season, me }: { call: <T>(op: string, body?: Record<string, unknown>) => Promise<T>; group: Group; season: number | 'dauer' | null; me: string }) {
  const { board, error } = useBoard(() => call<Board>('rangliste', { scope: 'gruppe', group: group.id, ...(season !== null ? { season } : {}) }));
  if (error) return <p className="small error">{error}</p>;
  if (!board) return <p className="small">Lade die Rangliste …</p>;
  const colorOf = new Map(group.members.map((m, i) => [m.id, SERIES[i % SERIES.length]!]));
  const series = group.members.map((m) => ({ id: m.id, name: m.name, color: colorOf.get(m.id)!, points: board.history[m.id] ?? [] })).filter((s) => s.points.length > 0);
  return (
    <>
      {series.length ? <MultiChart series={series} /> : <p className="small">In diesem Zeitraum noch keine gewertete Runde. Die Gruppe wertet, wenn mindestens 4 Mitglieder und sonst niemand am Server-Tisch sitzen.</p>}
      <StandingTable rows={board.players} me={me} colorOf={colorOf} />
    </>
  );
}

function StandingTable({ rows, me, colorOf }: { rows: Standing[]; me: string; colorOf?: Map<string, string> }) {
  return (
    <div className="stats-scroll">
      <table>
        <thead>
          <tr>
            <th className="num">Platz</th>
            <th>Spieler</th>
            <th className="num">Rangpunkte</th>
            <th className="num">Runden</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id} className={r.id === me ? 'mine' : ''}>
              <td className="num">{i + 1}.</td>
              <td>
                {colorOf?.get(r.id) && <span className="swatch" style={{ background: colorOf.get(r.id) }} aria-hidden="true" />}
                {r.name}
              </td>
              <td className="num">{fmt(r.rating)}</td>
              <td className="num">{r.games}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Mehrere Verläufe übereinander (je Mitglied eine Linie); x = gewertete Runden der Gruppe in zeitlicher Folge. */
function MultiChart({ series }: { series: { id: string; name: string; color: string; points: { t: string; r: number }[] }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const times = [...new Set(series.flatMap((s) => s.points.map((p) => p.t)))].sort();
  const at = new Map(times.map((t, i) => [t, i]));
  const W = 360;
  const H = 180;
  const pad = { l: 34, r: 8, t: 10, b: 10 };
  const ys = series.flatMap((s) => s.points.map((p) => p.r));
  const lo = Math.min(RATING_START, ...ys);
  const hi = Math.max(RATING_START, ...ys);
  const span = Math.max(hi - lo, 4);
  const top = hi + (span - (hi - lo)) / 2;
  const sx = (i: number) => pad.l + (times.length > 1 ? i / (times.length - 1) : 0.5) * (W - pad.l - pad.r);
  const sy = (y: number) => pad.t + ((top - y) / span) * (H - pad.t - pad.b);
  const step = niceStep(span / 4);
  const ticks: number[] = [];
  for (let t = Math.ceil((top - span) / step) * step; t <= top; t += step) ticks.push(t);
  const valueAt = (s: (typeof series)[number], i: number) => {
    let v: number | null = null;
    for (const p of s.points) if (at.get(p.t)! <= i) v = p.r;
    return v;
  };
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((x - pad.l) / (W - pad.l - pad.r)) * (times.length - 1));
    setHover(Math.max(0, Math.min(times.length - 1, i)));
  };
  return (
    <>
      <ul className="chart-legend small">
        {series.map((s) => (
          <li key={s.id}>
            <span className="swatch" style={{ background: s.color }} aria-hidden="true" />
            {s.name}
          </li>
        ))}
      </ul>
      <div className="chart-wrap">
        <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Rangwerte der Gruppe im Verlauf" onPointerMove={move} onPointerLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={sy(t)} y2={sy(t)} className="axis" />
              <text x={pad.l - 6} y={sy(t) + 4} textAnchor="end" className="tick">
                {t}
              </text>
            </g>
          ))}
          <line x1={pad.l} x2={W - pad.r} y1={sy(RATING_START)} y2={sy(RATING_START)} className="axis zero" strokeDasharray="4 3" />
          {hover !== null && <line x1={sx(hover)} x2={sx(hover)} y1={pad.t} y2={H - pad.b} className="cross" />}
          {series.map((s) => {
            const d = s.points.map((p, i) => `${i ? 'L' : 'M'}${sx(at.get(p.t)!).toFixed(1)},${sy(p.r).toFixed(1)}`).join('');
            const v = hover !== null ? valueAt(s, hover) : null;
            return (
              <g key={s.id}>
                <path d={d} className="line" style={{ stroke: s.color }} />
                {s.points.length === 1 && <circle cx={sx(at.get(s.points[0]!.t)!)} cy={sy(s.points[0]!.r)} r={4} style={{ fill: s.color }} />}
                {v !== null && <circle cx={sx(hover!)} cy={sy(v)} r={4.5} className="dot" style={{ fill: s.color }} />}
              </g>
            );
          })}
        </svg>
        {hover !== null && (
          <div className="chart-tip" style={{ left: `${(sx(hover) / W) * 100}%` }}>
            Runde {hover + 1} ({date(times[hover]!)})
            {series
              .map((s) => ({ s, v: valueAt(s, hover) }))
              .filter((x) => x.v !== null)
              .sort((a, b) => b.v! - a.v!)
              .map(({ s, v }) => (
                <div key={s.id}>
                  <span className="swatch" style={{ background: s.color }} aria-hidden="true" />
                  {s.name}: <b>{fmt(v!)}</b>
                </div>
              ))}
          </div>
        )}
      </div>
    </>
  );
}

function GroupAdmin({ group, me, call, onChange, onLeft }: { group: Group; me: string; call: <T>(op: string, body?: Record<string, unknown>) => Promise<T>; onChange: (g: Group) => void; onLeft: () => void }) {
  const [error, setError] = useState('');
  const owner = group.owner === me;
  const voted = group.votes.includes(me);
  const act = (f: Promise<Group | unknown>, done?: (r: unknown) => void) =>
    f.then((r) => (done ? done(r) : onChange(r as Group))).catch((e: Error) => setError(e.message));
  return (
    <details className="league-admin">
      <summary>Gruppe {group.name} verwalten</summary>
      <p className="small">
        Einladungscode: <code>{group.code}</code>. Wer ihn unter „Gruppe beitreten“ eingibt, ist dabei. Gewertet wird für die Gruppe, wenn mindestens 4 Mitglieder und sonst niemand
        am Server-Tisch sitzen.
      </p>
      <h3 className="sub">Startwerte (Saison {group.season})</h3>
      <p className="small">
        {owner
          ? 'Für Mitglieder, die in dieser Saison noch nicht gespielt haben, kannst du einen Startwert festlegen, etwa wenn ihr mitten in einer Saison einsteigt. Leer heißt 120.'
          : 'Startwerte legt fest, wer die Gruppe angelegt hat.'}
      </p>
      <table className="league-members">
        <tbody>
          {group.members.map((m) => (
            <tr key={m.id}>
              <td>
                {m.name}
                {m.id === group.owner ? ' (angelegt)' : ''}
              </td>
              <td className="num">
                {owner && m.games === 0 ? (
                  <input
                    type="number"
                    inputMode="decimal"
                    defaultValue={m.start ?? ''}
                    placeholder="120"
                    aria-label={`Startwert ${m.name}`}
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v === String(m.start ?? '')) return;
                      act(call<Group>('startwert', { group: group.id, member: m.id, start: v === '' ? null : Number(v.replace(',', '.')) }));
                    }}
                  />
                ) : (
                  <span className="small">{m.games ? `${m.games} Runden` : `Start ${fmt(m.start ?? RATING_START)}`}</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3 className="sub">Saison beenden</h3>
      <p className="small">
        Stimmen 4 Mitglieder dafür, endet Saison {group.season}. In der nächsten fangen alle wieder bei 120 an; die Dauerwertung läuft weiter. Bisher dafür: {group.votes.length} von 4
        {group.votes.length ? ` (${group.members.filter((m) => group.votes.includes(m.id)).map((m) => m.name).join(', ')})` : ''}.
      </p>
      <div className="row">
        <button onClick={() => act(call<Group>('saison-ende', { group: group.id, vote: !voted }))}>{voted ? 'Stimme zurücknehmen' : `Für das Ende von Saison ${group.season} stimmen`}</button>
        <button className="link" onClick={() => act(call('gruppe-verlassen', { group: group.id }), onLeft)}>
          Gruppe verlassen
        </button>
      </div>
      {error && <p className="small error">{error}</p>}
    </details>
  );
}

function GroupJoin({ call, onJoined }: { call: <T>(op: string, body?: Record<string, unknown>) => Promise<T>; onJoined: (g: Group) => void }) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const go = (p: Promise<Group>) =>
    p
      .then((g) => {
        setName('');
        setCode('');
        setError('');
        onJoined(g);
      })
      .catch((e: Error) => setError(e.message));
  return (
    <details className="league-admin">
      <summary>Gruppe anlegen oder beitreten</summary>
      <div className="row">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name der Gruppe" maxLength={20} aria-label="Name der neuen Gruppe" />
        <button disabled={!name.trim()} onClick={() => go(call<Group>('gruppe-neu', { name }))}>
          Anlegen
        </button>
      </div>
      <div className="row">
        <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Einladungscode" aria-label="Einladungscode" autoCapitalize="characters" maxLength={8} />
        <button disabled={code.trim().length < 6} onClick={() => go(call<Group>('gruppe-beitreten', { code }))}>
          Beitreten
        </button>
      </div>
      {error && <p className="small error">{error}</p>}
    </details>
  );
}

function niceStep(raw: number): number {
  const p = 10 ** Math.floor(Math.log10(Math.max(raw, 1)));
  const m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}
