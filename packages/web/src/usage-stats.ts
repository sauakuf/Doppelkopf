import { Capacitor } from '@capacitor/core';
import { betaFetchInit, withKey } from './beta';
import { serverBase } from './error-report';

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

export function statsEnabled(): boolean {
  try {
    return localStorage.getItem(ON_KEY) === '1';
  } catch {
    return false;
  }
}

export function setStatsEnabled(on: boolean) {
  try {
    if (on) localStorage.setItem(ON_KEY, '1');
    else localStorage.removeItem(ON_KEY);
  } catch {
    // egal
  }
}

export function platform(): Platform {
  try {
    const p = Capacitor.getPlatform();
    if (p === 'android' || p === 'ios') return p;
  } catch {
    // Browser
  }
  if (typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone)) return 'pwa';
  return 'web';
}

/** ISO-Kalenderwoche, z. B. „2026-W50“ (gleiche Rechnung wie auf dem Server). */
export function isoWeek(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + 3);
  const year = d.getUTCFullYear();
  const first = new Date(Date.UTC(year, 0, 4));
  const week = 1 + Math.round(((d.getTime() - first.getTime()) / 86_400_000 - 3 + ((first.getUTCDay() + 6) % 7)) / 7);
  return `${year}-W${String(week).padStart(2, '0')}`;
}

interface Seen {
  day?: string;
  week?: string;
  month?: string;
}

/** Start-Ereignis: merkt sich nur, wann das Gerät sich zuletzt gemeldet hat (Tag, Woche, Monat). */
export function startEvent(now = new Date(), store: Pick<Storage, 'getItem' | 'setItem'> = localStorage, p: Platform = platform()) {
  let seen: Seen | null = null;
  try {
    seen = JSON.parse(store.getItem(SEEN_KEY) ?? 'null') as Seen | null;
  } catch {
    seen = null;
  }
  const day = now.toISOString().slice(0, 10);
  const week = isoWeek(day);
  const month = day.slice(0, 7);
  const ev: Record<string, unknown> = { e: 'start', p };
  if (!seen) ev.n = 1;
  if (seen?.day !== day) ev.d = 1;
  if (seen?.week !== week) ev.w = 1;
  if (seen?.month !== month) ev.m = 1;
  try {
    store.setItem(SEEN_KEY, JSON.stringify({ day, week, month }));
  } catch {
    // egal
  }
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
