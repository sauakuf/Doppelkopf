/** Stammtischkasse: wer wie viel in die Kasse zahlt, eingetragene Zahlungen und die Regeln. Die App führt nur Buch. */
import { Fragment, useCallback, useEffect, useState } from 'react';
import { type Account, liga } from '../account';
import { shortDate, shortDateTime } from '../format';
import { TABLE_GAMES, hasPoints, tableGameName } from '../net/stammtisch';
import { type KassePlayer, type KasseSetup, type KasseView, LIMIT_MAX, PAYMENT_MAX, RATE_MAX, cleanKasse, euro, kasseLines, parseEuro, sameKasse } from '../stammtisch-kasse';
import { Dialog } from './Dialog';
import { Check, Select } from './Field';

/** `onPropose`: Am Tisch lassen sich neue Regeln zur Abstimmung vorschlagen, in der Übersicht nicht. */
export function StammtischKasse({ account, group, name, onClose, onPropose }: { account: Account; group: string; name: string; onClose: () => void; onPropose?: (setup: KasseSetup) => void }) {
  const [view, setView] = useState<KasseView | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const call = useCallback(
    (op: string, body: Record<string, unknown> = {}) =>
      liga<KasseView>(account.server, op, { secret: account.secret, group, ...body }).then(
        (v) => {
          setView(v);
          setError('');
          return true;
        },
        (e: Error) => {
          setError(e.message);
          return false;
        },
      ),
    [account, group],
  );
  useEffect(() => void call('stammtisch-kasse'), [call]);

  if (editing && view && onPropose)
    return (
      <KasseEditor
        setup={view.setup}
        onCancel={() => setEditing(false)}
        onPropose={(s) => {
          onPropose(s);
          onClose();
        }}
      />
    );
  return (
    <Dialog title="Stammtischkasse" wide onClose={onClose}>
      <p className="small">{name}</p>
      {!view && !error && <p className="small">Lade die Kasse …</p>}
      {view && <Book view={view} me={account.id} call={call} />}
      {error && <p className="small share-error" role="alert">{error}</p>}
      {view && !onPropose && <p className="small">Einschalten und Regeln ändern könnt ihr im Warteraum am Stammtisch per Abstimmung, solange dort kein anderer Vorschlag läuft.</p>}
      <div className="row end">
        {view && onPropose && <button onClick={() => setEditing(true)}>{view.setup.on ? 'Regeln ändern' : 'Kasse einschalten'}</button>}
        <button className="primary" onClick={onClose}>
          Schließen
        </button>
      </div>
    </Dialog>
  );
}

function Book({ view, me, call }: { view: KasseView; me: string; call: (op: string, body?: Record<string, unknown>) => Promise<boolean> }) {
  const [paying, setPaying] = useState<string | null>(null);
  const { setup, players, recent, payments } = view;
  const sum = (f: (p: KassePlayer) => number) => players.reduce((a, p) => a + f(p), 0);
  return (
    <div className="kasse">
      {!setup.on && (
        <p>
          {players.length ? 'Die Kasse ist ausgeschaltet, neue Partien kosten nichts. Was bisher zusammenkam, bleibt stehen.' : 'Die Kasse ist aus. Eingeschaltet rechnet sie nach jeder Partie die Punkte in Cent um und schreibt auf, wer wie viel in eure Kasse zahlt.'}
        </p>
      )}
      {setup.on && !players.length && <p>Noch ist nichts zusammengekommen. Gezählt wird ab der nächsten Partie.</p>}
      {players.length > 0 && (
        <>
          <p>
            Eingezahlt: <b>{euro(sum((p) => p.paid))}</b> · Noch offen: <b>{euro(sum((p) => Math.max(0, p.owed - p.paid)))}</b>
          </p>
          <ul className="kasse-list">
            {players.map((p) => {
              const open = p.owed - p.paid;
              return (
                <li key={p.id} className={p.id === me ? 'mine' : ''}>
                  <span className="who">
                    <span>
                      {p.id === me ? 'Du' : p.name}
                      {p.guest && ' (Gast)'}
                    </span>
                    <b>{open > 0 ? `${euro(open)} offen` : open < 0 ? `${euro(-open)} Guthaben` : 'alles bezahlt'}</b>
                  </span>
                  <span className="small">
                    {euro(p.owed)} aus {p.rounds} {p.rounds === 1 ? 'Partie' : 'Partien'}, {euro(p.paid)} eingezahlt
                  </span>
                  {paying === p.id ? (
                    <PayForm open={open} onCancel={() => setPaying(null)} onPay={async (cents) => (await call('stammtisch-kasse-zahlung', { who: p.id, cents })) && setPaying(null)} />
                  ) : (
                    <button aria-label={`Zahlung eintragen: ${p.id === me ? 'Du' : p.name}`} onClick={() => setPaying(p.id)}>
                      Zahlung eintragen
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {payments.length > 0 && (
        <details>
          <summary>Letzte Zahlungen</summary>
          <ul className="small kasse-log">
            {payments.map((z) => (
              <li key={z.id}>
                <span>
                  <span className={z.void ? 'void' : undefined}>
                    {shortDateTime(z.t)}: {z.name} {euro(z.cents)}
                  </span>
                  , eingetragen von {z.by}
                  {z.void && `, gestrichen von ${z.void}`}
                </span>
                {!z.void && (
                  <button aria-label={`Zahlung streichen: ${z.name} ${euro(z.cents)}`} onClick={() => void call('stammtisch-kasse-streichen', { id: z.id })}>
                    Streichen
                  </button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      {recent.length > 0 && (
        <details>
          <summary>Letzte Partien</summary>
          <ul className="small">
            {recent.map((r) => (
              <li key={r.t}>
                {shortDate(r.t)}, {tableGameName(r.game)}: {r.players.map((p) => `${p.name} ${euro(p.cents)}`).join(', ')}
              </li>
            ))}
          </ul>
        </details>
      )}
      {setup.on && (
        <>
          <h3 className="sub">Regeln</h3>
          <ul className="small">
            {kasseLines(setup).map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </>
      )}
      <p className="small">Die App führt nur Buch, bezahlt wird unter euch. Computer zahlen nie, und Partien mit nur einem Menschen zählen nicht.</p>
    </div>
  );
}

function PayForm({ open, onPay, onCancel }: { open: number; onPay: (cents: number) => Promise<unknown>; onCancel: () => void }) {
  const [text, setText] = useState(open > 0 ? euro(open).replace(' €', '').replace('.', '') : '');
  const [busy, setBusy] = useState(false);
  const cents = parseEuro(text);
  const ok = cents !== null && cents > 0 && cents <= PAYMENT_MAX;
  return (
    <form
      className="row"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok || busy) return;
        setBusy(true);
        void onPay(cents).finally(() => setBusy(false));
      }}
    >
      <label className="field">
        Betrag in Euro
        <input value={text} onChange={(e) => setText(e.target.value)} inputMode="decimal" maxLength={8} autoFocus />
      </label>
      <button className="primary" disabled={!ok || busy}>
        Eintragen
      </button>
      <button type="button" onClick={onCancel}>
        Abbrechen
      </button>
    </form>
  );
}

const num = (t: string): number => (t.trim() === '' ? 0 : /^\d+([.,]\d)?$/.test(t.trim()) ? Number(t.trim().replace(',', '.')) : NaN);

/** Regeln einstellen; heraus kommt ein Vorschlag zur Abstimmung. */
export function KasseEditor({ setup, onPropose, onCancel }: { setup: KasseSetup; onPropose: (s: KasseSetup) => void; onCancel: () => void }) {
  // Wer die ausgeschaltete Kasse öffnet, will sie einschalten.
  const [on, setOn] = useState(true);
  const [mode, setMode] = useState(setup.rules.mode);
  const [guests, setGuests] = useState(setup.rules.guests);
  const [cents, setCents] = useState(() => Object.fromEntries(TABLE_GAMES.map((g) => [g, String(setup.rules.cents[g] ?? 0).replace('.', ',')])));
  const [max, setMax] = useState(() => (setup.rules.max ? euro(setup.rules.max).replace(' €', '').replace('.', '') : ''));
  const limit = max.trim() ? parseEuro(max) : 0;
  const next = limit === null ? null : cleanKasse({ on, rules: { mode, guests, max: limit, cents: Object.fromEntries(TABLE_GAMES.map((g) => [g, num(cents[g]!)])) } });
  return (
    <Dialog title="Regeln der Kasse" onClose={onCancel}>
      <label className="toggle">
        <span>Kasse eingeschaltet</span>
        <input type="checkbox" role="switch" checked={on} onChange={(e) => setOn(e.target.checked)} />
      </label>
      {on && (
        <>
          <label className="field">
            Wer zahlt
            <Select
              value={mode}
              options={[
                ['minus', 'Jeder seine Minuspunkte'],
                ['abstand', 'Jeder seinen Abstand zum Besten'],
              ]}
              onChange={setMode}
            />
          </label>
          {[true, false].map((points) => (
            <Fragment key={String(points)}>
              <h3 className="sub">{points ? 'Cent je Punkt' : 'Cent je verlorener Partie'}</h3>
              <div className="kasse-rates">
                {TABLE_GAMES.filter((g) => hasPoints(g) === points).map((g) => (
                  <label key={g}>
                    {tableGameName(g)}
                    <input value={cents[g]} onChange={(e) => setCents({ ...cents, [g]: e.target.value })} inputMode="decimal" maxLength={6} />
                  </label>
                ))}
              </div>
            </Fragment>
          ))}
          <p className="small">0 heißt: Das Spiel zählt nicht für die Kasse. Bei „Stiche ansagen“ gilt immer der Abstand zum Besten.</p>
          <label className="field kasse-max">
            Höchstens je Person und Partie, in Euro (leer: ohne Grenze)
            <input value={max} onChange={(e) => setMax(e.target.value)} inputMode="decimal" maxLength={8} />
          </label>
          <Check checked={guests} onChange={setGuests}>
            Gäste zahlen mit
          </Check>
        </>
      )}
      {!next && <p className="small share-error">Bitte Zahlen eingeben: höchstens {RATE_MAX} Cent je Punkt mit einer Nachkommastelle und höchstens {euro(LIMIT_MAX)} je Partie.</p>}
      <p className="small">Neue Regeln gelten erst nach der Abstimmung und nur für künftige Partien.</p>
      <div className="row end sticky-foot">
        <button onClick={onCancel}>Abbrechen</button>
        <button className="primary" disabled={!next || sameKasse(next, setup)} onClick={() => next && onPropose(next)}>
          Vorschlagen
        </button>
      </div>
    </Dialog>
  );
}
