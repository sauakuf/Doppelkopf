/** Was unter „Online spielen“ eingetragen ist (Name, Weg, eigener Server), gespeichert auf dem Gerät. */
import type { Way } from './net/transport';
import { readJson, readText, writeJson, writeText } from './storage';

const ONLINE_KEY = 'doppelkopf.online.v1';

export interface OnlineChoice {
  name: string;
  way: Way;
  serverUrl: string;
  token: string;
  /** Über den Server: der Server spielt, niemand (auch nicht der Gastgeber) kann fremde Karten sehen. */
  secret: boolean;
}

function readRaw(): Record<string, unknown> {
  const r = readJson<Record<string, unknown>>(ONLINE_KEY);
  return r && typeof r === 'object' ? r : {};
}

export function loadOnline(): OnlineChoice {
  const r = readRaw();
  return {
    name: typeof r.name === 'string' ? r.name : '',
    way: r.way === 'server' ? 'server' : 'p2p',
    serverUrl: typeof r.serverUrl === 'string' ? r.serverUrl : '',
    token: tabToken(),
    secret: r.secret === true,
  };
}

export const saveOnline = (c: OnlineChoice): void => writeJson(ONLINE_KEY, c);

/** Der eingetragene eigene Server (ohne Leerzeichen), oder '' wenn keiner eingetragen ist. */
export function savedServerUrl(): string {
  const r = readRaw();
  return typeof r.serverUrl === 'string' ? r.serverUrl.trim() : '';
}

/** Name und Server, wenn „Über eigenen Server“ gewählt und eine Adresse eingetragen ist (für Ranglisten online). */
export function onlineServer(): { name: string; serverUrl: string } | null {
  const c = loadOnline();
  const url = c.serverUrl.trim();
  return c.way === 'server' && url ? { name: c.name, serverUrl: url } : null;
}

/** Trägt einen Server als Online-Adresse ein, wenn dort noch keine steht. */
export function presetOnlineServer(server: string): void {
  const r = readRaw();
  if (typeof r.serverUrl === 'string' && r.serverUrl.trim()) return;
  writeJson(ONLINE_KEY, { ...r, serverUrl: server, way: 'server' });
}

/**
 * Erkennungszeichen für den Tisch, je Browser-Tab: So kommen mehrere Tabs am selben Rechner als
 * verschiedene Spieler an einen Tisch, und ein neu geladener Tab bekommt seinen Platz zurück.
 */
function tabToken(): string {
  const k = 'doppelkopf.online.tab';
  const known = readText(k, 'sessionStorage');
  if (known) return known;
  const token = Math.random().toString(36).slice(2) + Date.now().toString(36);
  writeText(k, token, 'sessionStorage');
  return token;
}
