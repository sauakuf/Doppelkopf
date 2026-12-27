/** Mitglieder eines Stammtischs: wem er gehört, übergeben, per Abstimmung entfernen, verlassen (server/mitglieder.ts). */
import { useEffect, useState } from 'react';
import { type MemberList, type MyTable, removalVotes } from '../stammtisch';
import { Select } from './Field';
import { LostCodeVote } from './NewCode';

type Asking = { kind: 'remove'; id: string; name: string } | { kind: 'owner' } | { kind: 'leave' } | null;

export function Mitglieder({ call, table, me, onChange, onLeft }: { call: <T>(op: string, body?: Record<string, unknown>) => Promise<T>; table: MyTable; me: string; onChange: () => void; onLeft: () => void }) {
  const [list, setList] = useState<MemberList | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<Asking>(null);
  const [heir, setHeir] = useState('');
  // Neu laden, wenn sich in der Übersicht etwas an den Mitgliedern geändert hat.
  const version = `${table.members.join('|')}:${table.voting}`;
  useEffect(() => {
    call<MemberList>('mitglieder', { group: table.id }).then(setList, (e: Error) => setError(e.message));
  }, [call, table.id, version]);
  if (!list) return <p className="small">{error || 'Lade die Mitglieder …'}</p>;

  const act = async (op: string, body: Record<string, unknown>, done: (r: MemberList) => string) => {
    setBusy(true);
    setError('');
    setNote('');
    try {
      const r = await call<MemberList>(op, { group: table.id, ...body });
      setList(r);
      setNote(done(r));
      setAsking(null);
      onChange();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  const leave = async () => {
    setBusy(true);
    setError('');
    try {
      await call('gruppe-verlassen', { group: table.id });
      onLeft();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const nameOf = (id: string) => list.members.find((m) => m.id === id)?.name ?? '?';
  const needed = removalVotes(list.members.length);
  const others = list.members.filter((m) => m.id !== me);
  const mine = list.owner === me;
  const vote = (id: string, name: string, yes: boolean) =>
    act('mitglied-entfernen', { member: id, vote: yes }, (r) => (!yes ? 'Deine Stimme ist zurückgenommen.' : r.members.some((m) => m.id === id) ? 'Deine Stimme zählt.' : `${name} ist nicht mehr dabei.`));
  const cancel = (
    <button disabled={busy} onClick={() => setAsking(null)}>
      Abbrechen
    </button>
  );

  return (
    <div className="stammtisch-members">
      <p className="small">{list.owner ? `Der Stammtisch gehört ${mine ? 'dir' : nameOf(list.owner)}.` : 'Der Stammtisch gehört allen Mitgliedern gemeinsam.'}</p>
      <ul>
        {list.members.map((m) => (
          <li key={m.id}>
            <div className="member">
              <span>
                {m.name}
                {m.id === me && ' (du)'}
              </span>
              {m.id !== me && needed !== null && !m.against.length && (
                <button disabled={busy} aria-label={`${m.name} entfernen`} onClick={() => setAsking({ kind: 'remove', id: m.id, name: m.name })}>
                  Entfernen …
                </button>
              )}
            </div>
            {m.against.length > 0 && needed !== null && (
              <div className="proposal" role="status">
                <b>{m.id === me ? 'Abstimmung: Sollst du entfernt werden?' : `Abstimmung: ${m.name} entfernen?`}</b>
                <p className="small">
                  Dafür: {m.against.map(nameOf).join(', ')} ({m.against.length} von {needed} nötigen Stimmen).
                </p>
                {m.id !== me && (
                  <div className="row">
                    {m.against.includes(me) ? (
                      <button disabled={busy} onClick={() => void vote(m.id, m.name, false)}>
                        Stimme zurücknehmen
                      </button>
                    ) : (
                      <button disabled={busy} onClick={() => setAsking({ kind: 'remove', id: m.id, name: m.name })}>
                        Dafür stimmen …
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
            {m.lost && <LostCodeVote member={m} lost={m.lost} mine={m.id === me} nameOf={nameOf} me={me} busy={busy} act={act} />}
            {asking?.kind === 'remove' && asking.id === m.id && (
              <div className="ask" role="group" aria-label={`${m.name} entfernen`}>
                <p className="small">
                  Entfernt wird {m.name} erst, wenn {needed} von {others.length} Mitgliedern dafür stimmen. Alle sehen, wer dafür ist, auch {m.name}. Eine Stimme gilt 14 Tage.
                </p>
                <div className="row">
                  {cancel}
                  <button className="danger" disabled={busy} onClick={() => void vote(m.id, m.name, true)}>
                    Für das Entfernen stimmen
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      {list.removed.length > 0 && (
        <>
          <p className="small">Entfernt, Beitreten mit dem Code geht nicht mehr:</p>
          <ul>
            {list.removed.map((r) => (
              <li key={r.id} className="member">
                <span>{r.name}</span>
                <button disabled={busy} aria-label={`${r.name} wieder zulassen`} onClick={() => void act('mitglied-zulassen', { member: r.id }, () => `${r.name} kann mit dem Code wieder beitreten.`)}>
                  Wieder zulassen
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {asking?.kind === 'owner' ? (
        <div className="ask" role="group" aria-label="Stammtisch übergeben">
          <label className="field">
            Übergeben an
            <Select value={heir} options={[['', 'alle gemeinsam'] as const, ...others.map((m) => [m.id, m.name] as const)]} onChange={setHeir} />
          </label>
          <p className="small">
            {heir ? `Danach legt ${nameOf(heir)} die Startwerte der Rangliste fest.` : 'Danach darf jedes Mitglied die Startwerte der Rangliste festlegen.'} Zurückholen kannst du ihn dir nicht selbst.
          </p>
          <div className="row">
            {cancel}
            <button className="primary" disabled={busy} onClick={() => void act('mitglied-besitz', { member: heir }, () => (heir ? `Der Stammtisch gehört jetzt ${nameOf(heir)}.` : 'Der Stammtisch gehört jetzt allen.'))}>
              Übergeben
            </button>
          </div>
        </div>
      ) : asking?.kind === 'leave' ? (
        <div className="ask" role="group" aria-label="Stammtisch verlassen">
          <p className="small">
            „{table.name}“ verlassen? {mine && others.length > 0 && 'Danach gehört er allen gemeinsam. Soll ihn jemand Bestimmtes bekommen, übergib ihn vorher. '}
            Deine Punkte bleiben in der Statistik stehen. {table.closed ? 'Wieder beitreten kannst du erst, wenn er nicht mehr geschlossen ist.' : 'Mit dem Code kannst du wieder beitreten.'}
          </p>
          <div className="row">
            {cancel}
            <button className="danger" disabled={busy} onClick={() => void leave()}>
              Verlassen
            </button>
          </div>
        </div>
      ) : (
        <div className="row">
          {mine && others.length > 0 && (
            <button
              disabled={busy}
              onClick={() => {
                setHeir('');
                setAsking({ kind: 'owner' });
              }}
            >
              Stammtisch übergeben …
            </button>
          )}
          <button disabled={busy} onClick={() => setAsking({ kind: 'leave' })}>
            Stammtisch verlassen …
          </button>
        </div>
      )}
      {note && (
        <p className="small" role="status">
          {note}
        </p>
      )}
      {error && (
        <p className="small share-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
