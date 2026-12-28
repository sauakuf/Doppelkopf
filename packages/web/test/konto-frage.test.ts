// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { saveAccount } from '../src/account';
import { askAccountDue, askAccountLater, askAccountNever, noteOnlineFinished, takeOnlineFinished } from '../src/konto-frage';
import { reconnecting } from '../src/net/reconnect';
import type { Link } from '../src/net/transport';

const DAY = 24 * 60 * 60_000;
const account = { server: 'https://x.test', id: '1', name: 'Till', secret: 'ABCD' };

describe('Konto vorschlagen', () => {
  beforeEach(() => localStorage.clear());

  it('fragt nach einem Monat wieder oder nie mehr', () => {
    expect(askAccountDue(0)).toBe(true);
    askAccountLater(0);
    expect(askAccountDue(29 * DAY)).toBe(false);
    expect(askAccountDue(31 * DAY)).toBe(true);
    askAccountNever();
    expect(askAccountDue(1000 * DAY)).toBe(false);
  });

  it('fragt nicht mit Konto und auch nicht nach dem Abmelden', () => {
    saveAccount(account);
    expect(askAccountDue()).toBe(false);
    saveAccount(null);
    expect(askAccountDue()).toBe(false);
  });

  it('merkt sich eine fertige Partie bis zum Verlassen des Tisches', () => {
    expect(takeOnlineFinished()).toBe(false);
    noteOnlineFinished();
    expect(takeOnlineFinished()).toBe(true);
    expect(takeOnlineFinished()).toBe(false);
  });
});

describe('Verbindung erneuern', () => {
  const link = () => {
    const l = { sent: [] as unknown[], shut: false, end: () => {}, get: (_: unknown) => {} };
    const api: Link = { send: (m) => l.sent.push(m), onMessage: (f) => void (l.get = f), onClose: (f) => void (l.end = f), close: () => { l.shut = true; l.end(); } };
    return { l, api };
  };

  it('grüßt über die neue und bleibt verbunden, wenn der Tisch die alte schließt', async () => {
    const [a, b] = [link(), link()];
    const live = reconnecting(a.api, async () => b.api, { t: 'hello' });
    const status: string[] = [];
    live.onStatus((s) => status.push(s));
    await live.renew();
    expect(b.l.sent).toEqual([{ t: 'hello' }]);
    // Die alte schließt der Tisch, sonst verlöre man im Warteraum kurz den Platz.
    expect(a.l.shut).toBe(false);
    a.api.close();
    live.send({ t: 'sync' });
    expect(b.l.sent).toHaveLength(2);
    expect(status).toEqual([]);
  });

  it('behält die alte, wenn keine neue zustande kommt', async () => {
    const a = link();
    const live = reconnecting(a.api, () => Promise.reject(new Error('weg')), { t: 'hello' });
    await live.renew();
    live.send({ t: 'sync' });
    expect(a.l.sent).toHaveLength(2);
  });
});
