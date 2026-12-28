import { ownAccountTag } from '../table-accounts';
import { useEffect, useRef, useState } from 'react';
import { ownFigure } from '../profile-store';
import { Dialog } from './Dialog';
import { loadAccount } from '../account';
import { unlockSound } from '../notify';
import { HostRoom } from '../net/room';
import { type LiveLink, reconnecting } from '../net/reconnect';
import { hidden } from '../net/useHostRoom';
import { type HostEndpoint, type NetConfig, joinHost, openHost } from '../net/transport';
import { type OnlineChoice, loadOnline, saveOnline } from '../online-choice';
import { CARD_GAMES, type CardGame, type Look, newRoomCode, normalizeCode } from '../net/protocol';
import { friendsServer } from '../friends';
import { FriendsButton, FriendsDialog } from './Friends';
import { type TableLink, parseTableLink } from '../table-link';
import { pushHello, sendPush, showLocalNotice } from '../push';

/** Testhilfe: eigener PeerJS-Vermittler über ?peer=host:port */
function testPeerServer(): NetConfig['peerServer'] {
  const m = /[?&]peer=([^&#]+)/.exec(location.search);
  if (!m) return undefined;
  const [host, port] = decodeURIComponent(m[1]!).split(':');
  return { host: host!, port: Number(port || 9000), path: '/', secure: false };
}

export type OnlineSession =
  | { kind: 'host'; room: HostRoom; endpoint: HostEndpoint; code: string; cfg: NetConfig; game?: CardGame }
  | { kind: 'client'; link: LiveLink; code: string; cfg: NetConfig; secret?: boolean; /** Nur zuschauen; `look` merkt sich die gewählten Karten fürs Wiederverbinden. */ watch?: { look: Look } };

/** An einen offenen Tisch setzen (oder nur zuschauen). Wirft mit einer Meldung, wenn das nicht geht. */
export async function joinTable(cfg: NetConfig, code: string, name: string, token: string, watching = false): Promise<OnlineSession> {
  const first = await joinHost(cfg, code);
  const watch: { look: Look } | undefined = watching ? { look: 'all' } : undefined;
  const link = reconnecting(first, () => joinHost(cfg, code), () => ({ t: 'hello', name, token, figure: ownFigure(), tag: ownAccountTag(), ...pushHello(cfg.serverUrl), away: hidden(), ...(watch ? { watch: true, look: watch.look } : {}) }));
  return { kind: 'client', link, code, cfg, ...(watch ? { watch } : {}) };
}

/** Verbindung samt Spielerkonto für diesen Server (nur über den eigenen Server, und dort wertet es nur der Server-Tisch). */
export function netConfig(way: NetConfig['way'], serverUrl: string) {
  const account = way === 'server' ? loadAccount(serverUrl) : null;
  const cfg: NetConfig = { way, serverUrl, peerServer: testPeerServer(), ...(account ? { account: account.secret } : {}) };
  return { account, cfg };
}

/** So lange wartet, wer über den Link kommt, auf einen Gastgeber, der gerade kurz weg ist (er verschickt vielleicht noch Links). */
const HOST_WAIT_MS = 2 * 60_000;

/** Über einen Link zum Tisch gekommen: höchstens noch den Namen eingeben, dann sitzt man dort. */
export function JoinByLink({ link, onClose, onReady }: { link: TableLink; onClose: () => void; onReady: (s: OnlineSession) => void }) {
  const [c] = useState(loadOnline);
  const [name, setName] = useState(c.name);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const open = useRef(true);
  const tried = useRef(false);
  const join = async (as: string) => {
    unlockSound();
    setError(null);
    setBusy('Verbinde …');
    // Der Link führt auf den Server, der auch diese Seite ausliefert (eine Einladung in der App nennt ihren Server). Die eigene Wahl unter „Online spielen“ bleibt.
    const { cfg } = netConfig(link.way, link.way === 'server' ? (link.server ?? location.origin) : c.serverUrl);
    const until = Date.now() + HOST_WAIT_MS;
    while (open.current) {
      try {
        const s = await joinTable(cfg, link.code, as, c.token);
        if (open.current) return onReady(s);
        if (s.kind === 'client') s.link.close();
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (!msg.includes('kurz nicht verbunden') || Date.now() > until) {
          setError(msg.includes('kein Tisch offen') ? 'Dieser Tisch ist nicht offen. Vielleicht ist das Spiel schon vorbei. Lass dir einen neuen Link schicken, oder eröffne selbst einen Tisch.' : msg);
          return setBusy(null);
        }
        setBusy('Der Gastgeber ist gerade kurz nicht verbunden. Einen Moment …');
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
  };
  useEffect(() => {
    open.current = true;
    // Den Namen kennen wir schon: gleich an den Tisch.
    if (c.name.trim() && !tried.current) void join(c.name.trim());
    tried.current = true;
    return () => void (open.current = false);
  }, []);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const as = name.trim();
    if (!as || busy) return;
    saveOnline({ ...c, name: as });
    void join(as);
  };
  return (
    <Dialog title={`Einladung an Tisch ${link.code}`} onClose={onClose}>
      <form onSubmit={submit}>
        <label className="field">
          Dein Name
          <input value={name} maxLength={20} disabled={!!busy} onChange={(e) => setName(e.target.value)} placeholder="z. B. Till" />
        </label>
        {busy && (
          <p className="small" role="status">
            {busy}
          </p>
        )}
        {error && (
          <p className="small share-error" role="alert">
            {error}
          </p>
        )}
        <div className="row end">
          <button type="button" onClick={onClose}>
            {error ? 'Schließen' : 'Abbrechen'}
          </button>
          <button className="primary" disabled={!name.trim() || !!busy}>
            {error ? 'Noch einmal versuchen' : 'An den Tisch'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** Einstieg: Name, Weg, Tisch eröffnen oder mit Code beitreten. */
export function OnlineStart({ onClose, onReady, initialCode, game }: { onClose: () => void; onReady: (s: OnlineSession) => void; initialCode?: string; game?: CardGame }) {
  const [c, setC] = useState(loadOnline);
  const [code, setCode] = useState(initialCode ?? '');
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Immer vom neuesten Stand aus: Die Antwort von `server-info` (unten) darf einen inzwischen getippten Namen nicht löschen.
  const latest = useRef(c);
  const update = (x: Partial<OnlineChoice>) => {
    latest.current = { ...latest.current, ...x };
    setC(latest.current);
    saveOnline(latest.current);
  };
  // Kommt die App von unserem eigenen Server, ist der gleich als Adresse eingetragen.
  useEffect(() => {
    if (c.serverUrl || !/^https?:$/.test(location.protocol)) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 3000);
    fetch(new URL('./server-info', location.href), { signal: ctrl.signal })
      .then((r) => (r.ok ? (r.json() as Promise<{ doppelkopf?: number }>) : null))
      .then((j: { doppelkopf?: number } | null) => {
        if (j?.doppelkopf) update({ serverUrl: new URL('.', location.href).origin, way: 'server' });
      })
      .catch(() => {})
      .finally(() => clearTimeout(t));
    return () => ctrl.abort();
  }, []);
  const embedded = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();
  const { account, cfg } = netConfig(c.way, c.serverUrl);
  const name = c.name.trim();

  const host = async () => {
    unlockSound();
    setError(null);
    setBusy('Tisch wird eröffnet …');
    for (let attempt = 0; attempt < 3; attempt++) {
      const roomCode = newRoomCode();
      try {
        if (c.way === 'server' && c.secret) {
          const first = await joinHost(cfg, roomCode, true, game);
          const link = reconnecting(first, () => joinHost(cfg, roomCode), () => ({ t: 'hello', name, token: c.token, figure: ownFigure(), tag: ownAccountTag(), ...pushHello(cfg.serverUrl), away: hidden() }));
          onReady({ kind: 'client', link, code: roomCode, cfg, secret: true });
          return;
        }
        const endpoint = await openHost(cfg, roomCode);
        const room = new HostRoom(name, {}, {
          ...(game ? { game, maxPlayers: CARD_GAMES[game].maxPlayers } : {}),
          notify: { push: (id, kind) => sendPush(cfg.serverUrl, id, kind, roomCode), self: (kind) => void showLocalNotice(kind, roomCode) },
        });
        endpoint.onLink((l) => room.attach(l));
        onReady({ kind: 'host', room, endpoint, code: roomCode, cfg, ...(game ? { game } : {}) });
        return;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (!msg.includes('vergeben') || attempt === 2) {
          setError(msg);
          break;
        }
      }
    }
    setBusy(null);
  };
  const join = async (watching = false) => {
    unlockSound();
    setError(null);
    setBusy('Verbinde …');
    try {
      onReady(await joinTable(cfg, normalizeCode(code), name, c.token, watching));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(null);
    }
  };
  const friendsAt = friendsServer(cfg);
  const serverMissing = c.way === 'server' && !c.serverUrl.trim();
  if (friendsOpen && friendsAt) return <FriendsDialog server={friendsAt} onClose={() => setFriendsOpen(false)} />;
  return (
    <Dialog title={game ? `${CARD_GAMES[game].name} online spielen` : 'Online spielen'} onClose={busy ? undefined : onClose}>
      {embedded && (
        <p className="small share-error">
          In der Vorschau auf claude.ai sind Verbindungen nach außen gesperrt. Online-Spielen klappt in der App oder unter der eigenen Webadresse.
        </p>
      )}
      <label className="field">
        Dein Name
        <input value={c.name} maxLength={20} onChange={(e) => update({ name: e.target.value })} placeholder="z. B. Till" />
      </label>
      {game && game !== 'skat' ? null : account ? (
        <p className="small">
          Spielerkonto <b>{account.name}</b>: Spiele am Server-Tisch („Server spielt“) zählen für deine Rangliste.
        </p>
      ) : (
        c.way === 'server' && <p className="small">Mit einem Spielerkonto („Mein Profil“ → „Konto“) zählen Spiele am Server-Tisch für die Rangliste.</p>
      )}
      <h3 className="sub">Verbindung</h3>
      <div className="choices">
        <button className="choice" aria-pressed={c.way === 'p2p'} onClick={() => update({ way: 'p2p' })}>
          <b>Direkt von Gerät zu Gerät</b>
          <span className="small">Ohne eigenen Server. Klappt in manchen Netzen nicht (z. B. Firmen-WLAN, manche Mobilfunknetze).</span>
        </button>
        <button className="choice" aria-pressed={c.way === 'server'} onClick={() => update({ way: 'server' })}>
          <b>Über eigenen Server</b>
          <span className="small">Zuverlässiger. Alle am Tisch brauchen dieselbe Serveradresse.</span>
        </button>
      </div>
      {c.way === 'server' && (
        <label className="field">
          Serveradresse
          <input value={c.serverUrl} onChange={(e) => update({ serverUrl: e.target.value })} placeholder="https://doppelkopf.….workers.dev" inputMode="url" />
        </label>
      )}
      {c.way === 'server' && (
        <>
          <h3 className="sub">Wer mischt und rechnet? (beim Eröffnen)</h3>
          <div className="choices">
            <button className="choice" aria-pressed={!c.secret} onClick={() => update({ secret: false })}>
              <b>Dein Gerät</b>
              <span className="small">Wie bisher. Mitspieler sehen nur ihre Karten, dein Gerät kennt technisch alle.</span>
            </button>
            <button className="choice" aria-pressed={c.secret} onClick={() => update({ secret: true })}>
              <b>Der Server (geheim)</b>
              <span className="small">Kein Mitspieler kann fremde Karten auslesen, auch du nicht. Die Computer rechnet der Server.</span>
            </button>
          </div>
        </>
      )}
      <h3 className="sub">Tisch</h3>
      {game && <p className="small">{`Du eröffnest einen Tisch „${CARD_GAMES[game].name}“ für ${CARD_GAMES[game].seats}.`} Zum Beitreten ist es egal, welches Spiel gerade offen ist: Der Code führt an den richtigen Tisch.</p>}
      <div className="row">
        <button className="primary" disabled={!name || !!busy || serverMissing} onClick={() => void host()}>
          Tisch eröffnen
        </button>
        {friendsAt && <FriendsButton onClick={() => setFriendsOpen(true)} />}
      </div>
      <div className="row">
        <input
          className="code-input"
          value={code}
          onChange={(e) => {
            // Auch der ganze Link lässt sich einfügen (in der App, wo ein Link sonst den Browser öffnet).
            const link = parseTableLink(e.target.value);
            setCode(link?.code ?? normalizeCode(e.target.value));
            if (link) update({ way: link.way });
          }}
          placeholder="Code"
          aria-label="Spielcode"
          autoCapitalize="characters"
        />
        <button disabled={!name || code.length !== 6 || !!busy || serverMissing} onClick={() => void join()}>
          Beitreten
        </button>
        <button disabled={!name || code.length !== 6 || !!busy || serverMissing} onClick={() => void join(true)}>
          Zuschauen
        </button>
      </div>
      <p className="small">Zuschauen geht auch, wenn das Spiel schon läuft. {game === 'bauernskat' ? 'Du siehst dieselben Karten wie die beiden am Tisch' : 'Du siehst alle Karten oder nur die einer Person'}, und alle am Tisch sehen, dass du zuschaust.</p>
      <p className="small">Du hast einen Link bekommen? Öffne ihn einfach, oder füge ihn hier statt des Codes ein.</p>
      {!name && <p className="small">Gib zuerst deinen Namen ein.</p>}
      {busy && <p className="small">{busy}</p>}
      {error && <p className="small share-error">{error}</p>}
      <p className="small">
        {c.way === 'server' && c.secret ? 'Der Server spielt die Partie, alle verbinden sich mit dem Code.' : 'Der Gastgeber spielt die Partie auf seinem Gerät, die anderen verbinden sich mit dem Code.'} {!game && 'Bis zu sieben können mitspielen, ab fünf wird reihum ausgesetzt. '}{game !== 'bauernskat' && 'Freie Plätze übernehmen Computer. '}Wer die Verbindung verliert,
        wird vertreten, bis er wieder da ist.
      </p>
      <div className="row end">
        <button onClick={onClose} disabled={!!busy}>
          Abbrechen
        </button>
      </div>
    </Dialog>
  );
}
