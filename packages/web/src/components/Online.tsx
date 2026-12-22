import { useEffect, useState } from 'react';
import { Dialog } from './Dialog';
import { loadAccount } from '../account';
import { unlockSound } from '../notify';
import { HostRoom } from '../net/room';
import { type LiveLink, reconnecting } from '../net/reconnect';
import { hidden } from '../net/useHostRoom';
import { type HostEndpoint, type NetConfig, joinHost, openHost } from '../net/transport';
import { type OnlineChoice, loadOnline, saveOnline } from '../online-choice';
import { type CardGame, type Look, newRoomCode, normalizeCode } from '../net/protocol';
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

/** Einstieg: Name, Weg, Tisch eröffnen oder mit Code beitreten. */
export function OnlineStart({ onClose, onReady, initialCode, game }: { onClose: () => void; onReady: (s: OnlineSession) => void; initialCode?: string; game?: CardGame }) {
  const [c, setC] = useState(loadOnline);
  const [code, setCode] = useState(initialCode ?? '');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const update = (x: Partial<OnlineChoice>) => {
    const n = { ...c, ...x };
    setC(n);
    saveOnline(n);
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
  // Spielerkonto für diesen Server: nur über den eigenen Server, und dort wertet es nur der Server-Tisch.
  const account = c.way === 'server' ? loadAccount(c.serverUrl) : null;
  const cfg: NetConfig = { way: c.way, serverUrl: c.serverUrl, peerServer: testPeerServer(), ...(account ? { account: account.secret } : {}) };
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
          const link = reconnecting(first, () => joinHost(cfg, roomCode), () => ({ t: 'hello', name, token: c.token, ...pushHello(cfg.serverUrl), away: hidden() }));
          onReady({ kind: 'client', link, code: roomCode, cfg, secret: true });
          return;
        }
        const endpoint = await openHost(cfg, roomCode);
        const room = new HostRoom(name, {}, {
          // Skat: bis zu fünf (Skat zu fünft); normales Skat startet nur mit höchstens vier. Bauernskat: zwei, Mau-Mau: sechs.
          ...(game ? { game, maxPlayers: game === 'skat' ? 5 : game === 'maumau' ? 6 : 2 } : {}),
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
      const roomCode = normalizeCode(code);
      const first = await joinHost(cfg, roomCode);
      const watch: { look: Look } | undefined = watching ? { look: 'all' } : undefined;
      const link = reconnecting(first, () => joinHost(cfg, roomCode), () => ({ t: 'hello', name, token: c.token, ...pushHello(cfg.serverUrl), away: hidden(), ...(watch ? { watch: true, look: watch.look } : {}) }));
      onReady({ kind: 'client', link, code: roomCode, cfg, ...(watch ? { watch } : {}) });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(null);
    }
  };
  const serverMissing = c.way === 'server' && !c.serverUrl.trim();
  return (
    <Dialog title={game === 'skat' ? 'Skat online spielen' : game === 'bauernskat' ? 'Bauernskat online spielen' : game === 'maumau' ? 'Mau-Mau online spielen' : 'Online spielen'} onClose={busy ? undefined : onClose}>
      {embedded && (
        <p className="small share-error">
          In der Vorschau auf claude.ai sind Verbindungen nach außen gesperrt. Online-Spielen klappt in der App oder unter der eigenen Webadresse.
        </p>
      )}
      <label className="field">
        Dein Name
        <input value={c.name} maxLength={20} onChange={(e) => update({ name: e.target.value })} placeholder="z. B. Till" />
      </label>
      {game === 'bauernskat' || game === 'maumau' ? null : account ? (
        <p className="small">
          Spielerkonto <b>{account.name}</b>: Runden am Server-Tisch („Server spielt“) zählen für deine Rangliste.
        </p>
      ) : (
        c.way === 'server' && <p className="small">Mit einem Spielerkonto (Statistik → Rangliste → Online) zählen Runden am Server-Tisch für die Rangliste.</p>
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
      {game && <p className="small">{game === 'skat' ? 'Du eröffnest einen Skat-Tisch für bis zu vier Spieler.' : game === 'maumau' ? 'Du eröffnest einen Mau-Mau-Tisch für bis zu sechs Spieler.' : 'Du eröffnest einen Bauernskat-Tisch für zwei.'} Zum Beitreten ist es egal, welches Spiel gerade offen ist: Der Code führt an den richtigen Tisch.</p>}
      <div className="row">
        <button className="primary" disabled={!name || !!busy || serverMissing} onClick={() => void host()}>
          Tisch eröffnen
        </button>
      </div>
      <div className="row">
        <input
          className="code-input"
          value={code}
          onChange={(e) => setCode(normalizeCode(e.target.value))}
          placeholder="Code"
          aria-label="Spielcode"
          autoCapitalize="characters"
        />
        <button disabled={!name || code.length !== 6 || !!busy || serverMissing} onClick={() => void join()}>
          Beitreten
        </button>
        {game !== 'bauernskat' && (
          <button disabled={!name || code.length !== 6 || !!busy || serverMissing} onClick={() => void join(true)}>
            Zuschauen
          </button>
        )}
      </div>
      {game !== 'bauernskat' && <p className="small">Zuschauen geht auch, wenn das Spiel schon läuft. Du siehst alle Karten oder nur die einer Person, und alle am Tisch sehen, dass du zuschaust.</p>}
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
