import { Capacitor } from '@capacitor/core';
import { betaFetchInit, withKey } from './beta';
import { serverBase } from './error-report';
import { isoWeek } from './iso-week';
import { readFlag, readJson, writeFlag, writeJson } from './storage';

/**
 * Einfache Nutzungsstatistik ohne personenbezogene Daten. An den eigenen Server (/stats, siehe
 * server/stats.ts) gehen nur Zähl-Ereignisse: App gestartet (mit Art des Geräts und ob es heute, diese
 * Woche, diesen Monat das erste Mal ist) und Spiel beendet (Art des Tisches und Spielart). Keine Kennung,
 * keine Namen, keine Karten. Standardmäßig aus (§ 25 TDDDG): Erst wenn der Spieler sie in den Einstellungen
 * selbst einschaltet, geht etwas hinaus.
 */
// Eigener Schlüssel für die Zustimmung; der frühere „aus“-Schlüssel zählt nicht mehr, alle starten mit „aus“.
const ON_KEY = 'doppelkopf.stats.on';
const SEEN_KEY = 'doppelkopf.stats.seen.v1';

export type StatsMode = 'computer' | 'gastgeber' | 'mitspieler' | 'server' | 'tutorial';
export type Platform = 'web' | 'pwa' | 'android' | 'ios';

export const statsEnabled = (): boolean => readFlag(ON_KEY);
export const setStatsEnabled = (on: boolean): void => writeFlag(ON_KEY, on);

function platform(): Platform {
  try {
    const p = Capacitor.getPlatform();
    if (p === 'android' || p === 'ios') return p;
  } catch {
    // Browser
  }
  if (typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone)) return 'pwa';
  return 'web';
}

interface Seen {
  day?: string;
  week?: string;
  month?: string;
}

/** Start-Ereignis: merkt sich nur, wann das Gerät sich zuletzt gemeldet hat (Tag, Woche, Monat). */
export function startEvent(now = new Date(), p: Platform = platform()) {
  const seen = readJson<Seen>(SEEN_KEY);
  const day = now.toISOString().slice(0, 10);
  const week = isoWeek(day);
  const month = day.slice(0, 7);
  const ev: Record<string, unknown> = { e: 'start', p };
  if (!seen) ev.n = 1;
  if (seen?.day !== day) ev.d = 1;
  if (seen?.week !== week) ev.w = 1;
  if (seen?.month !== month) ev.m = 1;
  writeJson(SEEN_KEY, { day, week, month });
  return ev;
}

function send(ev: Record<string, unknown>) {
  if (!statsEnabled()) return;
  const base = serverBase();
  if (!base) return;
  try {
    void fetch(withKey(`${base}/stats`), { method: 'POST', body: JSON.stringify(ev), headers: { 'content-type': 'text/plain' }, keepalive: true, ...betaFetchInit() }).catch(() => {});
  } catch {
    // egal
  }
}

let started = false;
/** Einmal je App-Start. */
export function trackStart() {
  if (started || !statsEnabled()) return;
  started = true;
  send(startEvent());
}

/** Ein Spiel (eine Gabe) ist zu Ende. `contract`: Art des Spiels, z. B. „solo“. */
export function trackGame(mode: StatsMode, contract: string | undefined) {
  send({ e: 'game', mode, c: contract });
}

/** Eine ganze Spielrunde ist zu Ende (Abrechnung). */
export function trackSession(mode: StatsMode) {
  send({ e: 'runde', mode });
}
