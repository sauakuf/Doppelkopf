import { useEffect, useState } from 'react';
import { DEFAULT_NORMAL_ORDER, type FaceId, normalizeOrder } from './sort';
import { REMINDER_SOUNDS } from './notify';

/** Ein Tischhintergrund: Fläche plus passende Text- und Akzentfarben. */
export interface Theme {
  id: string;
  name: string;
  dark: boolean;
  /** CSS-Hintergrund der ganzen Seite. */
  bg: string;
  /** Farbe für die Vorschau in der Auswahl. */
  swatch: string;
  accent: string;
}

const felt = (a: string, b: string, c: string) => `radial-gradient(120% 90% at 50% 40%, ${a} 0%, ${b} 45%, ${c} 100%)`;
const wood = (a: string, b: string) =>
  `repeating-linear-gradient(92deg, rgba(0,0,0,0.05) 0 2px, transparent 2px 9px, rgba(255,255,255,0.03) 9px 11px, transparent 11px 23px), linear-gradient(180deg, ${a}, ${b})`;

export const THEMES: readonly Theme[] = [
  { id: 'leinen', name: 'Leinen', dark: false, bg: felt('#faf6ec', '#f1eadb', '#e2d7c0'), swatch: '#efe7d6', accent: '#8a6420' },
  { id: 'salbei', name: 'Salbei', dark: false, bg: felt('#eef4ea', '#dfe9da', '#c6d6c0'), swatch: '#d9e5d3', accent: '#3f6b3a' },
  { id: 'himmel', name: 'Himmel', dark: false, bg: felt('#f0f6fb', '#dfeaf4', '#c4d7e8'), swatch: '#d8e6f2', accent: '#2f5f8c' },
  { id: 'sand', name: 'Sand', dark: false, bg: felt('#fbf1db', '#f1e2bf', '#e0c995'), swatch: '#efdcb2', accent: '#8a5a14' },
  { id: 'rose', name: 'Rosé', dark: false, bg: felt('#fcf0ed', '#f2dfda', '#e3c4bc'), swatch: '#efd8d2', accent: '#94403a' },
  { id: 'ahorn', name: 'Ahornholz', dark: false, bg: wood('#e9d2ac', '#d7b98a'), swatch: '#e2c79c', accent: '#7a4a14' },
  { id: 'filz', name: 'Filzgrün', dark: true, bg: felt('#1d5537', '#174a30', '#10331f'), swatch: '#1d5537', accent: '#d8b46a' },
  { id: 'billard', name: 'Billardblau', dark: true, bg: felt('#1f5378', '#17425f', '#0d2a40'), swatch: '#1f5378', accent: '#e0c27a' },
  { id: 'bordeaux', name: 'Bordeaux', dark: true, bg: felt('#6e2233', '#561a28', '#360e18'), swatch: '#6e2233', accent: '#e6c27c' },
  { id: 'nuss', name: 'Nussholz', dark: true, bg: wood('#5b3b22', '#3a2415'), swatch: '#4d321d', accent: '#e2b86e' },
];

export interface Prefs {
  theme: string;
  /** Anzahl der Stiche je Spieler anzeigen. */
  showTricks: boolean;
  /** Augen im laufenden Spiel anzeigen (eigene Stiche, Partei, Fortschrittsbalken). */
  showEyes: boolean;
  /** Punktestand der Spielrunde anzeigen. */
  showTotals: boolean;
  /** Die gerade höchste Karte im Stich einrahmen. */
  highlightHighest: boolean;
  /** Gelegte Karten kurz einblenden statt sofort zeigen. */
  animate: boolean;
  /** Ansagen: hinter einem Knopf aufklappen oder immer als Zeile zeigen. */
  announceMode: 'klappe' | 'zeile';
  /** Sekunden (0–5), die nach einer An- oder Absage keine Karte gelegt werden kann. */
  blockSeconds: number;
  /** Große Einblendung bei An- und Absagen. */
  notifyVisual: boolean;
  /** Ton bei An- und Absagen. */
  notifySound: boolean;
  /** Eigene Sortierung der Hand im Normalspiel (auch Hochzeit und Armut). */
  normalOrder: FaceId[];
  /** Erinnerungston nach so vielen Sekunden ohne Reaktion bei Vorbehalt/Armut (0 = aus). */
  remindDeclareSec: number;
  /** Erinnerungston nach so vielen Sekunden, wenn eine Karte gelegt werden muss (0 = aus). */
  remindPlaySec: number;
  /** Welches Erinnerungssignal ertönt. */
  reminderSound: string;
}

export const DEFAULT_PREFS: Prefs = { theme: 'leinen', showTricks: true, showEyes: true, showTotals: true, highlightHighest: true, animate: true, announceMode: 'klappe', blockSeconds: 2, notifyVisual: true, notifySound: true, normalOrder: [...DEFAULT_NORMAL_ORDER], remindDeclareSec: 60, remindPlaySec: 30, reminderSound: 'gong' };

const KEY = 'doppelkopf.prefs.v1';

/** Wählbare Erinnerungszeiten in Sekunden (0 = aus). */
export const REMIND_STEPS = [0, 15, 30, 60, 120];

/**
 * Prüft gespeicherte Einstellungen (sie können aus älteren Versionen stammen oder
 * von Hand verändert sein) und ersetzt alles Ungültige durch den Standardwert.
 */
export function sanitizePrefs(raw: unknown): Prefs {
  const d = DEFAULT_PREFS;
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const bool = (k: keyof Prefs) => (typeof r[k] === 'boolean' ? (r[k] as boolean) : (d[k] as boolean));
  const pick = <T,>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);
  return {
    theme: pick(r.theme, THEMES.map((t) => t.id), d.theme),
    showTricks: bool('showTricks'),
    showEyes: bool('showEyes'),
    showTotals: bool('showTotals'),
    highlightHighest: bool('highlightHighest'),
    animate: bool('animate'),
    announceMode: pick(r.announceMode, ['klappe', 'zeile'] as const, d.announceMode),
    blockSeconds: pick(r.blockSeconds, [0, 1, 2, 3, 4, 5], d.blockSeconds),
    notifyVisual: bool('notifyVisual'),
    notifySound: bool('notifySound'),
    normalOrder: normalizeOrder(Array.isArray(r.normalOrder) ? (r.normalOrder as string[]) : undefined),
    remindDeclareSec: pick(r.remindDeclareSec, REMIND_STEPS, d.remindDeclareSec),
    remindPlaySec: pick(r.remindPlaySec, REMIND_STEPS, d.remindPlaySec),
    reminderSound: pick(r.reminderSound, REMINDER_SOUNDS.map((x) => x.id), d.reminderSound),
  };
}

function load(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return sanitizePrefs(JSON.parse(raw));
  } catch {
    // Kein Speicher verfügbar oder kaputte Daten: Standardwerte.
  }
  return DEFAULT_PREFS;
}

export const themeOf = (id: string): Theme => THEMES.find((t) => t.id === id) ?? THEMES[0]!;

/** Einstellungen des Spielers, im Browser gemerkt. Setzt das Farbschema auf das Wurzelelement. */
export function usePrefs() {
  const [prefs, setPrefs] = useState<Prefs>(load);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(prefs));
    } catch {
      // ignorieren
    }
    const t = themeOf(prefs.theme);
    const root = document.documentElement;
    root.dataset.tone = t.dark ? 'dark' : 'light';
    root.classList.toggle('noanim', !prefs.animate);
    root.style.setProperty('--page', t.bg);
    root.style.setProperty('--accent', t.accent);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.swatch);
  }, [prefs]);
  const update = (p: Partial<Prefs>) => setPrefs((old) => ({ ...old, ...p }));
  return { prefs, update };
}
