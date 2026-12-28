/** Freunde und Einladungen an den Tisch (Gegenstück auf dem Server: server/friends.ts). */
import type { Friend, FriendsList, Invite } from '../../../server/friends';
import { type Account, liga, loadAccount } from './account';
import { normServer } from './beta';
import { serverBase } from './error-report';
import { CARD_GAMES, type CardGame } from './net/protocol';
import type { CodeWarning } from './net/new-code-rules';
import type { NetConfig } from './net/transport';

export type { Friend, FriendsList, Invite };

/** Der Tisch, an den man einlädt. */
export interface InviteTable {
  code: string;
  way: NetConfig['way'];
  game?: CardGame;
}

/** Server mit der Freundesliste: am eigenen Server derselbe wie der Tisch, bei „direkt“ der eingetragene. */
export const friendsServer = (cfg?: NetConfig): string | null => {
  const url = cfg?.way === 'server' ? normServer(cfg.serverUrl).replace(/^ws/, 'http') : serverBase();
  return url && /^https?:\/\//.test(url) ? url : null;
};

/** Anfrage im Namen des Kontos. */
export const ask = <T>(a: Account, op: string, body: Record<string, unknown> = {}): Promise<T> => liga<T>(a.server, op, { secret: a.secret, ...body });

/** Anleitung für jemanden, der noch kein Spielerkonto hat. */
export const accountHelp = (a: Account): string =>
  [
    `Ich möchte dich beim Doppelkopf als Freund hinzufügen. Dafür brauchst du ein Spielerkonto auf ${a.server.replace(/^ws/, 'http')}`,
    '1. Zahnrad → „Mit anderen spielen“ → „Online spielen“ → „Freunde“ öffnen.',
    '2. Unter „Neues Konto“ einen Namen eintragen und „Konto anlegen“ wählen.',
    '3. Den Anmeldecode nur für dich sichern, er ist wie ein Passwort.',
    `4. Danach unter „Freund hinzufügen“ meinen Namen eintragen: ${a.name}`,
  ].join('\n');

export interface Inbox {
  invites: Invite[];
  requests: number;
  /** Jemand möchte einen neuen Anmeldecode für dieses Konto (fehlt bei älteren Servern). */
  newCode?: CodeWarning | null;
}

/** Offene Einladungen und Zahl der Freundschaftsanfragen; ohne Konto oder Verbindung null. */
export async function loadInbox(): Promise<Inbox | null> {
  const a = loadAccount();
  if (!a) return null;
  try {
    const r = await ask<Inbox>(a, 'einladungen');
    return Array.isArray(r.invites) ? r : null;
  } catch {
    return null;
  }
}

/** Einladungen zu diesem Tisch erledigt (angenommen oder weggetippt). */
export function closeInvite(code: string): void {
  const a = loadAccount();
  if (a) void ask(a, 'einladung-weg', { code }).catch(() => undefined);
}

export const inviteLine = (i: Pick<Invite, 'name' | 'game'>) => `${i.name} lädt dich ein: ${i.game ? CARD_GAMES[i.game].name : 'Doppelkopf'}`;
