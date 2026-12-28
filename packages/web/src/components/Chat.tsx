import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { type Table } from '../useTable';
import { useChatSize, useStickToEnd } from '../chat-size';
import type { PendingChat } from '../net/useClientGame';
import { CHAT_MAX, type ChatMsg } from '../net/protocol';

export interface ChatLine {
  from: string;
  text: string;
  me: boolean;
}

/** Am Online-Tisch: Chatzeilen von allen, eigene Teilnehmer-Nummer und Senden an den Tisch. */
export interface OnlineChat {
  lines: ChatMsg[];
  me: number;
  /** Fehlt bei Zuschauern: Sie lesen nur mit, damit niemand Karten verrät. */
  send?(text: string, n?: string): boolean | void;
  /** Eigene Nachrichten, die der Tisch noch nicht bestätigt hat. */
  pending?: PendingChat[];
}

/** Ohne Angabe (gegen Computer) bleibt der Chat auf dem Gerät. */
export const ChatContext = createContext<OnlineChat | null>(null);

const BOT_REPLIES = ['Gut gespielt!', 'Na warte …', 'Hm.', 'Das wird knapp.', 'Viel Glück!', 'Ich sag nix.', 'Mal sehen, wer zuletzt lacht.', 'Ganz ruhig.', 'Wer gibt eigentlich?'];

/** Unten rechts: Tischchat. Online geht er an alle am Tisch, gegen Computer antworten diese ab und zu mit einem Spruch. */
export function Chat({ table, draft, onDraft }: { table: Table } & Draft) {
  const box = useRef<HTMLElement>(null);
  const { handle, reset } = useChatSize(box);
  return (
    <section ref={box} className="chat" aria-label="Chat">
      <button type="button" className="chat-grip" {...handle} aria-label="Chatgröße ändern (ziehen oder Pfeiltasten)" title="Ziehen: Chat größer oder kleiner. Doppelklick: normale Größe.">
        <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
          <path d="M1 11 11 1M1 6 6 1" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
      <h2>Chat</h2>
      {reset && (
        <button type="button" className="chat-reset" onClick={reset}>
          Normale Größe
        </button>
      )}
      <ChatBody table={table} draft={draft} onDraft={onDraft} />
    </section>
  );
}

/** Schreibt gerade jemand im Chat? Dann behält er den Fokus, wenn ein Dialog aufgeht. */
export const isChatting = () => typeof document !== 'undefined' && !!document.activeElement?.closest('.chat form');

/**
 * Derselbe Chat in einem Dialog, der den Tisch verdeckt (Abrechnung, Endstand, Abstimmung). Nur online: Computer haben nach
 * dem Spiel nichts zu sagen. Wer gerade tippt, tippt beim Öffnen und Schließen des Dialogs weiter.
 */
export function DialogChat({ table, draft, onDraft }: { table: Table } & Draft) {
  const online = useContext(ChatContext);
  const box = useRef<HTMLElement>(null);
  const [typing] = useState(isChatting);
  useLayoutEffect(() => {
    const el = box.current;
    return () => {
      if (el?.contains(document.activeElement) && isChatting()) setTimeout(() => document.querySelector<HTMLElement>('.sidecol .chat input')?.focus({ preventScroll: true }));
    };
  }, []);
  if (!online) return null;
  return (
    <section ref={box} className="chat in-dialog" aria-label="Chat">
      <h3>Chat</h3>
      <ChatBody table={table} draft={draft} onDraft={onDraft} autoFocus={typing} />
    </section>
  );
}

/** Angefangene Nachricht: gehört dem Tisch, damit sie zwischen Tisch und Dialog mitwandert. */
export interface Draft {
  draft: string;
  onDraft: (text: string) => void;
}

function ChatBody({ table, draft: text, onDraft: setText, autoFocus }: { table: Table; autoFocus?: boolean } & Draft) {
  const online = useContext(ChatContext);
  const [local, setLocal] = useState<ChatLine[]>(() => {
    const first = table.session.players.find((p) => p.computer)?.name;
    return first ? [{ from: first, text: 'Servus zusammen!', me: false }] : [];
  });
  const lines: ChatLine[] = online
    ? online.lines.map((l) => ({ from: l.player === online.me ? 'Du' : (table.session.players[l.player]?.name ?? '?'), text: l.text, me: l.player === online.me }))
    : local;
  const pending = online?.pending ?? [];
  const [tooFast, setTooFast] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  useStickToEnd(list);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [lines.length, pending.length]);
  const bots = table.session.players.filter((p) => p.computer).map((p) => p.name);
  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const msg = text.trim();
    if (!msg) return;
    if (online) {
      // Vom Tisch abgelehnt (zu viele auf einmal): Der Text bleibt stehen.
      const refused = online.send?.(msg) === false;
      setTooFast(refused);
      if (!refused) setText('');
      return;
    }
    setText('');
    setLocal((l) => [...l, { from: 'Du', text: msg, me: true }]);
    if (Math.random() < 0.6 && bots.length > 0) {
      const from = bots[Math.floor(Math.random() * bots.length)]!;
      const reply = BOT_REPLIES[Math.floor(Math.random() * BOT_REPLIES.length)]!;
      window.setTimeout(() => setLocal((l) => [...l, { from, text: reply, me: false }]), 900 + Math.random() * 1500);
    }
  };
  return (
    <>
      <ol ref={list} aria-live="polite" aria-relevant="additions">
        {lines.map((l, i) => (
          <li key={i} className={l.me ? 'me-line' : ''}>
            <b>{l.from}</b> {l.text}
          </li>
        ))}
        {pending.map((p) => (
          <li key={p.n} className="me-line pending">
            <b>Du</b> {p.text}{' '}
            {p.late ? (
              <>
                <small>nicht angekommen</small>{' '}
                <button type="button" onClick={() => online?.send?.(p.text, p.n)}>
                  Noch einmal senden
                </button>
              </>
            ) : (
              <small>wird gesendet …</small>
            )}
          </li>
        ))}
      </ol>
      {tooFast && <p className="small" role="status">Zu viele Nachrichten auf einmal. Warte kurz und sende sie noch einmal.</p>}
      {online && !online.send ? <p className="small">Zuschauer lesen nur mit.</p> : <form onSubmit={send}>
        <input value={text} autoFocus={autoFocus} onChange={(e) => setText(e.target.value)} placeholder="Nachricht an den Tisch" maxLength={CHAT_MAX} aria-label="Nachricht" />
        <button type="submit" disabled={!text.trim()}>
          Senden
        </button>
      </form>}
    </>
  );
}
