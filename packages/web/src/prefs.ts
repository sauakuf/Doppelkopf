import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { CARD_BACKS } from './card-backs';
import { setFaviconColor } from './favicon';
import { DEFAULT_NORMAL_ORDER, type FaceId, SIDE_SORTS, type SideSort, normalizeOrder } from './sort';
import { dropOwn, takeOwn, useOwnLook } from './look';
import { useAtTable } from './at-table';
import { ANNOUNCE_STYLES, type AnnounceStyle, DEFAULT_SOUNDS, REMINDER_SOUNDS, type EventSounds, cleanSounds } from './notify';
import { DEFAULT_EMOJIS, cleanEmojis } from './emojis';
import { savedStore } from './storage';
import { type Theme, THEMES } from './themes';

export { type Theme, THEMES };

export interface Prefs {
  theme: string;
  /** Am Stammtisch dessen Hintergrund zeigen, wenn er einen hat (siehe `shownTheme`). */
  tableTheme: boolean;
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
  /** Ansagen: nur die nächste erlaubte Stufe zeigen (z. B. erst „Re“, danach „keine 90“), in beiden Varianten. */
  announceNextOnly: boolean;
  /** Sekunden (0–5), die nach einer An- oder Absage keine Karte gelegt werden kann. */
  blockSeconds: number;
  /** Solange die Karten nach einer Ansage gesperrt sind, auch keine weitere An- oder Absage zulassen. */
  blockAnnounce: boolean;
  /** Sekunden (1–30) zwischen der letzten Karte eines Spiels und dem Öffnen der Abrechnung. */
  reportDelaySec: number;
  /** Online: Tischchat auch in Abrechnung, Endstand und Abstimmung zeigen. */
  reportChat: boolean;
  /** Große Einblendung bei An- und Absagen. */
  notifyVisual: boolean;
  /** Ton bei An- und Absagen. */
  notifySound: boolean;
  /** Klangfarbe der Ansagen; stärkere Ansagen klingen in jeder kräftiger. */
  announceSound: AnnounceStyle;
  /** Ton je Ereignis am Tisch. */
  sounds: EventSounds;
  /** Klang bei einem neuen Erfolg. */
  erfolgSound: boolean;
  /** Eigene Sortierung der Hand im Normalspiel (auch Hochzeit und Armut). */
  normalOrder: FaceId[];
  /** Fehlkarten nach Farbe (Standard) oder farbenübergreifend nach Wert sortieren; gilt in allen Spielen. */
  sideSort: SideSort;
  /** Erinnerungston nach so vielen Sekunden ohne Reaktion bei Vorbehalt/Armut (0 = aus). */
  remindDeclareSec: number;
  /** Erinnerungston nach so vielen Sekunden, wenn eine Karte gelegt werden muss (0 = aus). */
  remindPlaySec: number;
  /** Welches Erinnerungssignal ertönt. */
  reminderSound: string;
  /** Handkarten: eine Reihe wie bisher, groß mit stärkerer Überlappung, oder zwei Reihen. */
  handLayout: HandLayout;
  /** Tisch: Standard oder kompakt (Gegnerkarten waagrecht, kleinerer Stich, mehr Platz für die eigene Hand). */
  tableLayout: TableLayout;
  /** Doppelkopf: Re und Kontra als farbiges Namensschild oder als rundes Siegel am Namen. */
  partyStyle: PartyStyle;
  /** Doppelkopf, nur beim Siegel: Auch „Re“ und „Kontra“ hängen als Mini-Siegel am Namen, nicht nur Absagen wie „keine 90“. */
  partyCall: boolean;
  /** Doppelkopf: wie die bei einer Armut zurückbekommenen Karten bis zur ersten eigenen Karte zu erkennen sind. */
  armutBack: ArmutBack;
  /** Doppelkopf: Farbe des Scheins am Namen von dem, der am Zug ist. */
  turnColor: TurnColor;
  /** Die eigene Farbe dafür (#rrggbb), wenn `turnColor` „eigen“ ist. */
  turnCustom: string;
  /** Karte mit zwei Tipps legen: der erste hebt sie an, der zweite legt sie. */
  confirmPlay: boolean;
  /** Passt nur eine Karte, sie nach einer zufälligen Zeit von selbst legen (auto-play.ts). */
  autoPlay: boolean;
  /** Spanne dafür in Sekunden (1–20), aus der jedes Mal neu gewürfelt wird: von, bis. */
  autoPlaySec: readonly [number, number];
  /** Kurz vibrieren, wenn du am Zug bist oder einen Stich bekommst (nur Handys, die das können). */
  vibrate: boolean;
  /** Vierfarbenblatt: Karo blau, Kreuz grün. */
  fourColor: boolean;
  /** Kartenrückseite (card-backs.ts). */
  cardBack: string;
  /** Tipp-Knopf beim Spielen: zeigt, welche Karte der Computer legen würde. */
  tips: boolean;
  /** Tipps vom Computer „Meister“ (profi) statt „Könner“ (schwer). */
  tipsProfi: boolean;
  /** Falsch bedienen für mich sperren: auch an Tischen, die es erlauben, sind nur erlaubte Karten spielbar (gegen Vertipper). */
  revokeLock: boolean;
  /** Farbprofil für bessere Sichtbarkeit (Barrierefreiheit). */
  colorProfile: ColorProfile;
  /** Großes Farbzeichen (♣ ♠ ♥ ♦) und Wert in der Ecke jeder Karte. */
  suitMarks: boolean;
  /** Schriftgröße in Prozent. */
  textScale: number;
  /** Eingebaute Sprachausgabe: liest Ansagen, Stiche und „Du bist am Zug“ vor. */
  speech: boolean;
  /** Mit Sprachausgabe auch jede gelegte Karte der anderen vorlesen. */
  speechCards: boolean;
  /** Sprechtempo der Sprachausgabe. */
  speechRate: number;
  /** Gewählte Vorlesestimme (voiceURI des Geräts); '' = automatisch die beste. */
  speechVoice: string;
  /** Computer warten, bis die Sprachausgabe fertig ist (nur allein gegen Computer). */
  speechWait: boolean;
  /** Tastatur: Tab springt jede Handkarte einzeln an (sonst ein Tab-Stopp für die ganze Hand, Karten mit Pfeilen). */
  tabEachCard: boolean;
  /** Schnell-Emojis im Menü am Online-Tisch, in dieser Reihenfolge (emojis.ts). */
  emojis: readonly string[];
}

export type ColorProfile = 'standard' | 'kontrast' | 'farbenblind';
export const COLOR_PROFILES: readonly { id: ColorProfile; name: string; text: string }[] = [
  { id: 'standard', name: 'Standard', text: 'Farben des gewählten Hintergrunds' },
  { id: 'kontrast', name: 'Kontraststark', text: 'Schwarzer Tisch, weiße Schrift, gelbe Markierungen, kräftige Rahmen' },
  { id: 'farbenblind', name: 'Farbenblind-freundlich', text: 'Re orange mit ▲, Kontra blau mit ●, Markierungen nicht nur über Farbe' },
];
export const TEXT_SCALES: readonly number[] = [100, 115, 130, 150];
export const SPEECH_RATES: readonly { rate: number; name: string }[] = [
  { rate: 0.8, name: 'langsam' },
  { rate: 1, name: 'normal' },
  { rate: 1.25, name: 'schnell' },
  { rate: 1.6, name: 'sehr schnell' },
];

export type TableLayout = 'standard' | 'kompakt';
export const TABLE_LAYOUTS: readonly { id: TableLayout; name: string; text: string }[] = [
  { id: 'standard', name: 'Standard', text: 'Karten der Nachbarn senkrecht, großer Stich' },
  { id: 'kompakt', name: 'Kompakt', text: 'Gegnerkarten klein und eng, mehr Platz für deine Hand' },
];

export type PartyStyle = 'schild' | 'siegel';
export const PARTY_STYLES: readonly { id: PartyStyle; name: string; text: string }[] = [
  { id: 'schild', name: 'Farbiges Schild', text: 'Das ganze Namensschild in der Farbe der Partei' },
  { id: 'siegel', name: 'Siegel', text: 'Runde Marke am Namen, Kontra kurz als „Ko“' },
];

export type ArmutBack = 'reiter' | 'zeile';
export const ARMUT_BACKS: readonly { id: ArmutBack; name: string; text: string }[] = [
  { id: 'reiter', name: 'Reiter „neu“', text: 'Hochgeschoben, bis du dran bist, mit kleinem Reiter an der Karte' },
  { id: 'zeile', name: 'Eigene Zeile', text: 'Klein über der Hand, deine Karten bleiben ruhig liegen' },
];

export type TurnColor = 'partei' | 'gelb' | 'eigen';
export const TURN_COLORS: readonly { id: TurnColor; name: string; text: string }[] = [
  { id: 'partei', name: 'Farbe der Partei', text: 'Re rot, Kontra blau, sonst wie der Tisch' },
  { id: 'gelb', name: 'Sonnengelb', text: 'Für alle gleich' },
  { id: 'eigen', name: 'Eigene Farbe', text: 'Für alle gleich, frei gewählt' },
];
/** Fester Farbwert für den Schein; null = Farbe der Partei. */
export const turnColorOf = (p: Pick<Prefs, 'turnColor' | 'turnCustom'>, dark: boolean): string | null => (p.turnColor === 'eigen' ? p.turnCustom : p.turnColor === 'gelb' ? (dark ? '#ffd84a' : '#f5b800') : null);

export type HandLayout = 'reihe' | 'gross' | 'zwei' | 'versetzt';
export const HAND_LAYOUTS: readonly { id: HandLayout; name: string; text: string }[] = [
  { id: 'gross', name: 'Groß', text: 'Größere Karten, die nicht spielbaren rücken eng zusammen' },
  { id: 'zwei', name: 'Zwei Reihen', text: 'Je 6 Karten, ohne Überlappung' },
  { id: 'versetzt', name: 'Zwei Reihen, überlappend', text: 'Je 6 Karten, die untere Reihe deckt die obere zur Hälfte' },
  { id: 'reihe', name: 'Klein', text: 'Eine Reihe, wenig Überlappung' },
];

/** Wählbare Wartezeiten vor der Abrechnung (Sekunden). */
export const REPORT_DELAYS: readonly number[] = Array.from({ length: 30 }, (_, i) => i + 1);

export const DEFAULT_PREFS: Prefs = { theme: 'leinen', tableTheme: true, showTricks: true, showEyes: true, showTotals: true, highlightHighest: true, animate: true, announceMode: 'klappe', announceNextOnly: true, blockSeconds: 2, blockAnnounce: true, reportDelaySec: 5, reportChat: false, notifyVisual: true, notifySound: true, announceSound: 'tonfolge', sounds: DEFAULT_SOUNDS, erfolgSound: true, normalOrder: [...DEFAULT_NORMAL_ORDER], sideSort: 'farbe', remindDeclareSec: 60, remindPlaySec: 30, reminderSound: 'gong', handLayout: 'gross', tableLayout: 'standard', partyStyle: 'schild', partyCall: false, armutBack: 'reiter', turnColor: 'partei', turnCustom: '#8b4fd0', confirmPlay: false, autoPlay: false, autoPlaySec: [3, 17], vibrate: true, fourColor: false, cardBack: 'ornament', tips: false, tipsProfi: true, revokeLock: true, colorProfile: 'standard', suitMarks: false, textScale: 100, speech: false, speechCards: true, speechRate: 1, speechVoice: '', speechWait: true, tabEachCard: false, emojis: DEFAULT_EMOJIS };

const KEY = 'doppelkopf.prefs.v1';

/** Grenzen der Spanne für das Legen von selbst (Sekunden). */
export const AUTO_PLAY_MIN = 1;
export const AUTO_PLAY_MAX = 20;

/** Gültige Spanne: ganze Sekunden, und „bis“ liegt über „von“ (eine feste Dauer würde verraten, dass es keine Auswahl gab). */
function cleanAutoPlaySec(raw: unknown): readonly [number, number] | null {
  if (!Array.isArray(raw) || raw.length !== 2 || !raw.every((x) => Number.isInteger(x) && x >= AUTO_PLAY_MIN && x <= AUTO_PLAY_MAX)) return null;
  const [from, to] = raw as [number, number];
  return from < to ? [from, to] : null;
}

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
    tableTheme: bool('tableTheme'),
    showTricks: bool('showTricks'),
    showEyes: bool('showEyes'),
    showTotals: bool('showTotals'),
    highlightHighest: bool('highlightHighest'),
    animate: bool('animate'),
    announceMode: pick(r.announceMode, ['klappe', 'zeile'] as const, d.announceMode),
    announceNextOnly: bool('announceNextOnly'),
    blockSeconds: pick(r.blockSeconds, [0, 1, 2, 3, 4, 5], d.blockSeconds),
    blockAnnounce: bool('blockAnnounce'),
    reportDelaySec: pick(r.reportDelaySec, REPORT_DELAYS, d.reportDelaySec),
    reportChat: bool('reportChat'),
    notifyVisual: bool('notifyVisual'),
    notifySound: bool('notifySound'),
    announceSound: pick(r.announceSound, ANNOUNCE_STYLES.map((x) => x.id), d.announceSound),
    sounds: cleanSounds(r.sounds),
    erfolgSound: bool('erfolgSound'),
    normalOrder: normalizeOrder(Array.isArray(r.normalOrder) ? (r.normalOrder as string[]) : undefined),
    sideSort: pick(r.sideSort, SIDE_SORTS.map((x) => x.id), d.sideSort),
    remindDeclareSec: pick(r.remindDeclareSec, REMIND_STEPS, d.remindDeclareSec),
    remindPlaySec: pick(r.remindPlaySec, REMIND_STEPS, d.remindPlaySec),
    reminderSound: pick(r.reminderSound, REMINDER_SOUNDS.map((x) => x.id), d.reminderSound),
    handLayout: pick(r.handLayout, HAND_LAYOUTS.map((x) => x.id), d.handLayout),
    tableLayout: pick(r.tableLayout, TABLE_LAYOUTS.map((x) => x.id), d.tableLayout),
    partyStyle: pick(r.partyStyle, PARTY_STYLES.map((x) => x.id), d.partyStyle),
    partyCall: bool('partyCall'),
    armutBack: pick(r.armutBack, ARMUT_BACKS.map((x) => x.id), d.armutBack),
    turnColor: pick(r.turnColor, TURN_COLORS.map((x) => x.id), d.turnColor),
    turnCustom: typeof r.turnCustom === 'string' && /^#[0-9a-f]{6}$/i.test(r.turnCustom) ? r.turnCustom.toLowerCase() : d.turnCustom,
    confirmPlay: bool('confirmPlay'),
    autoPlay: bool('autoPlay'),
    autoPlaySec: cleanAutoPlaySec(r.autoPlaySec) ?? d.autoPlaySec,
    tips: bool('tips'),
    tipsProfi: bool('tipsProfi'),
    revokeLock: bool('revokeLock'),
    vibrate: bool('vibrate'),
    fourColor: bool('fourColor'),
    cardBack: pick(r.cardBack, CARD_BACKS.map((x) => x.id), d.cardBack),
    colorProfile: pick(r.colorProfile, COLOR_PROFILES.map((x) => x.id), d.colorProfile),
    suitMarks: bool('suitMarks'),
    textScale: pick(r.textScale, TEXT_SCALES, d.textScale),
    speech: bool('speech'),
    speechCards: bool('speechCards'),
    speechRate: pick(r.speechRate, SPEECH_RATES.map((x) => x.rate), d.speechRate),
    speechVoice: typeof r.speechVoice === 'string' ? r.speechVoice.slice(0, 200) : d.speechVoice,
    speechWait: bool('speechWait'),
    tabEachCard: bool('tabEachCard'),
    emojis: cleanEmojis(r.emojis),
  };
}

/** Geprüfte Einstellungen; ohne gespeicherte der Standard dieses Geräts. */
export function readPrefs(saved: unknown): Prefs {
  if (saved) return sanitizePrefs(saved);
  // Erster Besuch: Wünscht das Gerät hohen Kontrast, gleich kontraststark starten.
  try {
    if (window.matchMedia?.('(prefers-contrast: more)').matches) return { ...DEFAULT_PREFS, colorProfile: 'kontrast', suitMarks: true };
  } catch {
    // ignorieren
  }
  return DEFAULT_PREFS;
}

/** Gemeinsame Einstellungen, ohne das eigene Aussehen einzelner Spiele. */
export const prefsStore = savedStore(KEY, readPrefs);

function updatePrefs(p: Partial<Prefs>): void {
  // Ein Farbprofil hilft beim Sehen und gilt überall, auch das Vierfarbenblatt, das es mit einschaltet.
  if (p.colorProfile && p.fourColor !== undefined) dropOwn('fourColor');
  prefsStore.set({ ...prefsStore.get(), ...takeOwn(p) });
}

const themeOf = (id: string): Theme => THEMES.find((t) => t.id === id) ?? THEMES[0]!;

const wantsContrast = (): boolean => {
  try {
    return !!window.matchMedia?.('(prefers-contrast: more)').matches;
  } catch {
    return false;
  }
};

/**
 * Darf der Stammtisch hier seinen Hintergrund zeigen? Nur wenn der Spieler das nicht abgewählt hat und keine Sehhilfe
 * braucht: Mit einem Farbprofil oder hohem Kontrast am Gerät bleibt immer der eigene.
 */
export const allowsTableTheme = (p: Pick<Prefs, 'tableTheme' | 'colorProfile'>): boolean => p.tableTheme && p.colorProfile === 'standard' && !wantsContrast();

/** Der Hintergrund, der zu sehen ist: am Stammtisch dessen (`table`), sonst der eigene. */
export const shownTheme = (p: Pick<Prefs, 'theme' | 'tableTheme' | 'colorProfile'>, table?: string | null): string => (table && allowsTableTheme(p) ? table : p.theme);

/** Einstellungen des Spielers für das gezeigte Spiel, im Browser gemerkt. Setzt das Farbschema auf das Wurzelelement. */
export function usePrefs() {
  const common = useSyncExternalStore(prefsStore.subscribe, prefsStore.get, prefsStore.get);
  const own = useOwnLook();
  const prefs = useMemo(() => sanitizePrefs({ ...common, ...own }), [common, own]);
  const table = useAtTable()?.look?.theme;
  useEffect(() => {
    const t = themeOf(shownTheme(prefs, table));
    const root = document.documentElement;
    root.dataset.tone = t.dark ? 'dark' : 'light';
    root.classList.toggle('noanim', !prefs.animate);
    root.dataset.profile = prefs.colorProfile;
    root.classList.toggle('suitmarks', prefs.suitMarks);
    root.style.fontSize = prefs.textScale === 100 ? '' : `${prefs.textScale}%`;
    if (prefs.colorProfile === 'kontrast') root.dataset.tone = 'dark';
    root.style.setProperty('--page', t.bg);
    root.style.setProperty('--page-solid', t.swatch);
    root.style.setProperty('--accent', t.accent);
    const turn = turnColorOf(prefs, root.dataset.tone === 'dark');
    if (turn) root.style.setProperty('--turn-set', turn);
    else root.style.removeProperty('--turn-set');
    const pageColor = prefs.colorProfile === 'kontrast' ? '#000000' : t.swatch;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', pageColor);
    setFaviconColor(pageColor);
  }, [prefs, table]);
  return { prefs, update: updatePrefs };
}
