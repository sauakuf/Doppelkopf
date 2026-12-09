import { useEffect, useRef, useState } from 'react';
import { type Table } from '../useTable';

export interface ChatLine {
  from: string;
  text: string;
  me: boolean;
}

export const BOT_REPLIES = ['Gut gespielt!', 'Na warte …', 'Hm.', 'Das wird knapp.', 'Viel Glück!', 'Ich sag nix.', 'Mal sehen, wer zuletzt lacht.', 'Ganz ruhig.', 'Wer gibt eigentlich?'];

/** Unten rechts: Tischchat. Die Computergegner antworten ab und zu mit einem kurzen Spruch. */
export function Chat({ table }: { table: Table }) {
  const [lines, setLines] = useState<ChatLine[]>(() => {
    const first = table.session.players.find((p) => p.computer)?.name;
    return first ? [{ from: first, text: 'Servus zusammen!', me: false }] : [];
  });
  const [text, setText] = useState('');
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [lines]);
  const bots = table.session.players.filter((p) => p.computer).map((p) => p.name);
  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const msg = text.trim();
    if (!msg) return;
    setLines((l) => [...l, { from: 'Du', text: msg, me: true }]);
    setText('');
    if (Math.random() < 0.6 && bots.length > 0) {
      const from = bots[Math.floor(Math.random() * bots.length)]!;
      const reply = BOT_REPLIES[Math.floor(Math.random() * BOT_REPLIES.length)]!;
      window.setTimeout(() => setLines((l) => [...l, { from, text: reply, me: false }]), 900 + Math.random() * 1500);
    }
  };
  return (
    <section className="chat" aria-label="Chat">
      <h2>Chat</h2>
      <ol ref={list}>
        {lines.map((l, i) => (
          <li key={i} className={l.me ? 'me-line' : ''}>
            <b>{l.from}</b> {l.text}
          </li>
        ))}
      </ol>
      <form onSubmit={send}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Nachricht an den Tisch" maxLength={200} aria-label="Nachricht" />
        <button type="submit" disabled={!text.trim()}>
          Senden
        </button>
      </form>
    </section>
  );
}
