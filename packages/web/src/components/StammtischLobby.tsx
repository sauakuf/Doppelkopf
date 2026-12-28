/** Warteraum am Stammtisch: Wer ist da, welches Spiel und welche Hausregeln gelten, Änderungen per Abstimmung, Start. */
import { type ComponentType, useContext, useEffect, useMemo, useState } from 'react';
import { type Account, liga, loadAccount } from '../account';
import { rulesSummary, sanitizeRules } from '../rules';
import { CARD_GAMES, type StammtischProposal, type StammtischView, type TableGame, type TableSetup, type ToHost, type WatchInfo } from '../net/protocol';
import { TABLE_GAMES, defaultSetup, hasPoints, startProblem, tableGameName } from '../net/stammtisch';
import { SKAT_LEVEL_LABEL } from '../games/skat/SkatSetup';
import { type RuleSetEntry, matchingSet, useRuleSets } from '../rule-sets';
import { tableLink } from '../table-link';
import { friendsServer } from '../friends';
import { Crest } from './Crest';
import { askAccountDue } from '../konto-frage';
import { Dialog } from './Dialog';
import { AskAccount } from './KontoFrage';
import { Select } from './Field';
import { FriendsDialog } from './Friends';
import { LEVEL_LABEL } from './Setup';
import { type LobbyMode, LobbyModeCtx } from './LobbyMode';
import type { OnlineSession } from './Online';
import { RuleSetChips } from './RuleSetBar';
import { StammtischDay } from './StammtischDay';
import { StammtischRekorde } from './StammtischRekorde';
import { TableLookDialog } from './TableLookDialog';
import { TextShareButton } from './Share';
import { LobbyWatchers } from './Watchers';

type ClientSession = Extract<OnlineSession, { kind: 'client' }>;
type Editors = Record<TableGame, ComponentType<{ s: ClientSession; names: string[]; watch: WatchInfo; onLeave: () => void }>>;

/** Regeln als Zeilen, soweit es dafür Texte gibt (Doppelkopf). */
const ruleLines = (game: TableGame, s?: TableSetup | null): string[] => (game === 'doppelkopf' ? rulesSummary(sanitizeRules(s?.rules)) : []);

/** Namen der Computerstufen, wie das jeweilige Spiel sie zeigt. */
const levelLabels = (game: TableGame): Record<string, string> =>
  game === 'doppelkopf' ? LEVEL_LABEL : game === 'skat' ? SKAT_LEVEL_LABEL : game === 'schafkopf' || game === 'schwimmen' || game === 'dog' ? { leicht: 'Einsteiger', mittel: 'Könner', schwer: 'Meister' } : { leicht: 'Leicht', mittel: 'Mittel', schwer: 'Schwer' };

/** Eckdaten einer Einstellung in einer Zeile. */
function setupText(game: TableGame, s?: TableSetup | null): string {
  if (!s) return 'Standardregeln';
  const games = game === 'bauernskat' || game === 'maumau' || game === 'romme';
  const level = levelLabels(game)[s.level];
  // Beim Doppelkopf ist eine Runde einmal Geben, gespeichert sind Umläufe.
  const rounds = game === 'doppelkopf' ? s.rounds * (s.seats ?? 4) : s.rounds;
  return [
    // „Stiche ansagen“, Schwimmen und Dog haben keine Rundenzahl.
    ...(game === 'stiche' || !hasPoints(game) ? [] : [s.rounds === 0 ? 'ohne Ende' : `${rounds} ${games ? 'Spiele' : rounds === 1 ? 'Runde' : 'Runden'}`]),
    ...(s.seats ? [`${s.seats} am Tisch`] : []),
    ...(level && game !== 'bauernskat' ? [`Computer: ${level}`] : []),
    ...(s.moveTime ? [`${s.moveTime} s je Zug`] : []),
    ...(game !== 'doppelkopf' && s.tips.length ? ['Tipps erlaubt'] : []),
    s.rulesName ? `Hausregeln „${s.rulesName}“` : 'eigene Hausregeln',
  ].join(' · ');
}

/** Regeln für den Stammtisch: ohne die Nummer des eigenen Sets, die sonst als Set des Gastgebers gelesen würde. */
function tableRules(rules: unknown): unknown {
  const { customSet: _, ...rest } = (rules ?? {}) as Record<string, unknown>;
  return rest;
}

/** Die geltenden Einstellungen mit den Regeln eines eigenen Sets. */
export function withRuleSet(game: TableGame, setup: TableSetup | undefined, set: RuleSetEntry): TableSetup {
  const base = setup ?? defaultSetup(game);
  // „Stiche ansagen“ führt auch Plätze und Computerstärke in den Regeln; die bleiben.
  const rules = game === 'stiche' ? { ...(base.rules as object | undefined), ...(set.rules as object) } : tableRules(set.rules);
  return { ...base, rules, rulesName: set.name };
}

/** Was sich gegenüber den jetzigen Einstellungen ändert. */
function changes(view: StammtischView, p: StammtischProposal): string[] {
  if (p.turnOn === 'free') return ['Künftig ohne Abstimmung: Jedes Mitglied ändert Spiel und Hausregeln sofort'];
  const before = view.setups[p.game];
  const after = p.setup ?? before;
  const out: string[] = p.game !== view.game ? [`Spiel: ${tableGameName(p.game)} statt ${tableGameName(view.game)}`] : [];
  if (!p.setup) return [...out, before ? 'mit euren gespeicherten Hausregeln' : 'mit den Standardregeln'];
  if (setupText(p.game, before) !== setupText(p.game, after)) out.push(setupText(p.game, after));
  const old = ruleLines(p.game, before);
  const now = ruleLines(p.game, after);
  const fresh = now.filter((l) => !old.includes(l));
  out.push(...fresh);
  if (!fresh.length && JSON.stringify(before?.rules ?? null) !== JSON.stringify(after?.rules ?? null) && (now.length === 0 || now.length !== old.length)) out.push('Regeln geändert (siehe „Vorschlag ansehen“)');
  return out;
}

export function StammtischLobby({ s, view, names, me, watch, reconnecting, lobbies, onLeave }: { s: ClientSession; view: StammtischView; names: string[]; me: number; watch: WatchInfo; reconnecting: boolean; lobbies: Editors; onLeave: () => void }) {
  const [edit, setEdit] = useState<{ game: TableGame; setup?: TableSetup | null; readOnly: boolean } | null>(null);
  const [other, setOther] = useState<TableGame>(view.game);
  useEffect(() => setOther(view.game), [view.game]);
  const send = (m: ToHost) => s.link.send(m);
  const p = view.proposal;
  const member = view.present.includes(me);
  const setup = view.setups[view.game];
  const free = view.switches?.includes('free');
  const problem = startProblem(view.game, names.length, setup);
  const link = tableLink(s.code, s.cfg);
  const friendsAt = friendsServer(s.cfg);
  const [inviting, setInviting] = useState(false);
  // Als Gast kann man sich hier im Warteraum anmelden.
  const account = useMemo<Account | null>(() => loadAccount(s.cfg.serverUrl), [s.cfg.serverUrl, s.cfg.account]);
  const [open, setOpen] = useState<'tag' | 'rekorde' | null>(null);
  const [styling, setStyling] = useState(false);
  const mySets = useRuleSets(view.game);
  const activeSet = setup?.rules ? matchingSet(view.game, setup.rules, mySets) : null;

  if (edit) {
    const Editor = lobbies[edit.game];
    const shown = names.slice(0, edit.game === 'doppelkopf' ? 7 : CARD_GAMES[edit.game].maxPlayers);
    const mode: LobbyMode = { me, title: `${edit.readOnly ? 'Ansehen' : 'Hausregeln'}: ${tableGameName(edit.game)}`, setup: edit.setup ?? undefined, readOnly: edit.readOnly, direct: free };
    // Der Editor ist der Warteraum des Spiels; seine Startnachricht wird hier zum Vorschlag.
    const propose = (m: unknown) => {
      const x = m as ToHost;
      if (x.t !== 'start') return;
      const byName = (list: number[] | undefined) => (list ?? []).flatMap((i) => shown[i] ?? []);
      send({ t: 'propose', game: edit.game, setup: { rounds: x.rounds, level: x.level, seats: x.seats, style: x.style, moveTime: x.moveTime, variant: x.variant, rules: tableRules(x.rules), rulesName: matchingSet(edit.game, x.rules)?.name, tips: byName(x.tips), winChance: byName(x.winChance) } });
      setEdit(null);
    };
    return (
      <LobbyModeCtx.Provider value={mode}>
        <div className={edit.readOnly ? 'lobby-view' : undefined}>
          <Editor key={edit.game} s={{ ...s, link: { ...s.link, send: propose } }} names={shown} watch={watch} onLeave={() => setEdit(null)} />
        </div>
      </LobbyModeCtx.Provider>
    );
  }
  if (open && account) {
    const View = open === 'tag' ? StammtischDay : StammtischRekorde;
    return (
      <div className="app">
        <View account={account} group={view.id} name={view.name} onClose={() => setOpen(null)} />
      </div>
    );
  }
  const mine = p?.by === names[me];
  return (
    <div className="app">
      <Dialog title={view.name} badge={view.look && <Crest look={view.look} name={view.name} />}>
        <p>{reconnecting ? 'Verbindung unterbrochen, verbinde neu …' : view.closed ? 'Der Stammtisch ist geschlossen, nur Mitglieder kommen herein. Warte hier auf die anderen.' : 'Der Tisch ist immer offen. Warte hier auf die anderen, sie kommen mit demselben Link oder Code dazu.'}</p>
        <h3 className="sub">Am Tisch ({names.length})</h3>
        <ol className="lobby">
          {names.map((n, i) => (
            <li key={n + i}>
              {n}
              {i === me ? ' (du)' : view.present.includes(i) ? '' : ' (Gast)'}
            </li>
          ))}
        </ol>
        <LobbyWatchers info={watch} />
        {member && account && (
          <div className="row">
            <button onClick={() => setOpen('tag')}>Tagesrückblick</button>
            <button onClick={() => setOpen('rekorde')}>Bestenliste</button>
            <button onClick={() => setStyling(true)}>Aussehen</button>
          </div>
        )}
        {me >= 0 && !member && (view.closed ? <p className="small">Du bist als Gast hier. Der Stammtisch ist geschlossen, neue Mitglieder kommen gerade nicht dazu.</p> : <BecomeMember s={s} name={view.name} />)}
        <h3 className="sub">Spiel und Hausregeln</h3>
        <p>
          <b>{tableGameName(view.game)}</b>
          <br />
          <span className="small">{setupText(view.game, setup)}</span>
        </p>
        <div className="row">
          <button onClick={() => setEdit({ game: view.game, setup, readOnly: !member || !!p })}>{member && !p ? 'Einstellungen ändern' : 'Einstellungen ansehen'}</button>
        </div>
        {member && !p && mySets.length > 0 && (
          <>
            <p className="small">Meine Regeln {free ? 'übernehmen' : 'vorschlagen'}:</p>
            <RuleSetChips sets={mySets} active={activeSet} label={free ? 'Meine Regeln übernehmen' : 'Meine Regeln vorschlagen'} onPick={(x) => x !== activeSet && send({ t: 'propose', game: view.game, setup: withRuleSet(view.game, setup, x) })} />
          </>
        )}
        {member && !p && (
          <div className="row">
            <label className="field">
              Anderes Spiel
              <Select value={other} options={TABLE_GAMES.map((g) => [g, tableGameName(g)] as const)} onChange={setOther} />
            </label>
            <button disabled={other === view.game} onClick={() => send({ t: 'propose', game: other })}>
              {free ? 'Wechseln' : 'Vorschlagen'}
            </button>
          </div>
        )}
        {member && !p && (
          <>
            <label className="toggle">
              <span>Änderungen ohne Abstimmung</span>
              <input type="checkbox" role="switch" checked={!!free} onChange={(e) => send({ t: 'switch', what: 'free', on: e.target.checked })} />
            </label>
            <p className="small">
              {free
                ? 'Jedes Mitglied ändert Spiel und Hausregeln sofort. Ausschalten kann das jedes Mitglied, dann wird wieder abgestimmt.'
                : 'Änderungen gelten, sobald alle anwesenden Mitglieder zustimmen, mindestens zwei. Auch das Einschalten wird abgestimmt.'}{' '}
              Alles bleibt für die nächsten Abende gespeichert.
            </p>
          </>
        )}
        {p && (
          <div className="proposal" role="status">
            <b>{mine ? 'Dein Vorschlag' : `Vorschlag von ${p.by}`}</b>
            <ul className="small">
              {changes(view, p).map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
            <p className="small">
              Dafür: {p.yes.map((i) => names[i]).join(', ')}.{' '}
              {p.needed.length < Math.min(2, view.members) ? 'Es muss noch ein Mitglied dazukommen und zustimmen.' : `Es fehlt: ${p.needed.filter((i) => !p.yes.includes(i)).map((i) => names[i]).join(', ')}.`}
            </p>
            <div className="row">
              {member && !p.yes.includes(me) && (
                <button className="primary" onClick={() => send({ t: 'proposevote', yes: true })}>
                  Dafür
                </button>
              )}
              {member && <button onClick={() => send({ t: 'proposevote', yes: false })}>{mine ? 'Zurückziehen' : 'Dagegen'}</button>}
              {!p.turnOn && <button onClick={() => setEdit({ game: p.game, setup: p.setup ?? view.setups[p.game], readOnly: true })}>Vorschlag ansehen</button>}
            </div>
          </div>
        )}
        <h3 className="sub">Einladen</h3>
        {member ? (
          <>
            <label className="toggle">
              <span>Stammtisch geschlossen</span>
              <input type="checkbox" role="switch" checked={view.closed} onChange={(e) => send({ t: 'close', on: e.target.checked })} />
            </label>
            <p className="small">{view.closed ? 'Niemand Neues kann beitreten oder zuschauen, auch nicht mit Code oder Link. Mitglieder kommen weiter herein.' : 'Wer den Code oder Link hat, kann beitreten.'}</p>
          </>
        ) : (
          view.closed && <p className="small">Der Stammtisch ist geschlossen: Nur Mitglieder kommen herein.</p>
        )}
        <div className="row">
          <span>
            Code <code aria-label="Tischcode">{s.code}</code>
          </span>
          <TextShareButton title={view.name} label={link ? 'Link teilen' : 'Einladung teilen'} text={() => stammtischInvite(view.name, s.code, link)} />
          {friendsAt && <button onClick={() => setInviting(true)}>Freunde einladen</button>}
        </div>
        <div className="row end sticky-foot">
          <button onClick={onLeave}>Verlassen</button>
          {me >= 0 && (
            <button className="primary" disabled={!!problem} onClick={() => send({ t: 'start', rounds: setup?.rounds ?? 4, level: 'mittel' })}>
              Spiel starten
            </button>
          )}
        </div>
        {problem && <p className="small">{problem}</p>}
      </Dialog>
      {styling && <TableLookDialog name={view.name} look={view.look} onSave={(look) => send({ t: 'tablelook', look })} onClose={() => setStyling(false)} />}
      {inviting && friendsAt && <FriendsDialog server={friendsAt} table={{ code: s.code, way: s.cfg.way, ...(view.game === 'doppelkopf' ? {} : { game: view.game }) }} onClose={() => setInviting(false)} />}
    </div>
  );
}

export const stammtischInvite = (name: string, code: string, link: string | null): string => `Komm an unseren Stammtisch „${name}“! ${link ? `${link}\nDer Link gilt immer. ` : ''}Der Code ist ${code}.`;

/** Gast mit Spielerkonto: Mitglied werden. Der Code des Tisches ist der Einladungscode der Gruppe. */
function BecomeMember({ s, name }: { s: ClientSession; name: string }) {
  const account = loadAccount(s.cfg.serverUrl);
  const guest = !account || !s.cfg.account;
  const ask = useContext(AskAccount);
  useEffect(() => {
    if (!guest || !ask || !askAccountDue()) return;
    ask('frage', name);
    return () => ask(null);
  }, [guest, ask]);
  const [error, setError] = useState('');
  if (guest)
    return (
      <div className="row">
        <span className="small">Du bist als Gast hier. Mit einem Spielerkonto wirst du Mitglied.</span>
        {ask && <button onClick={() => ask('anlegen', name)}>Konto anlegen</button>}
      </div>
    );
  const join = () =>
    liga(account.server, 'gruppe-beitreten', { secret: account.secret, code: s.code })
      // Der Tisch prüft beim erneuten Abgleich, ob man jetzt dazugehört.
      .then(() => s.link.send({ t: 'sync' }))
      .catch((e: Error) => setError(e.message));
  return (
    <div className="row">
      <span className="small">Du bist noch kein Mitglied und kannst nicht mit abstimmen.</span>
      <button onClick={() => void join()}>Mitglied werden</button>
      {error && <span className="small share-error">{error}</span>}
    </div>
  );
}
