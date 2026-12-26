import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { CARD_BACKS } from './card-backs';
import { setFaviconColor } from './favicon';
import { DEFAULT_NORMAL_ORDER, type FaceId, SIDE_SORTS, type SideSort, normalizeOrder } from './sort';
import { dropOwn, takeOwn, useOwnLook } from './look';
import { ANNOUNCE_STYLES, type AnnounceStyle, DEFAULT_SOUNDS, REMINDER_SOUNDS, type EventSounds, cleanSounds } from './notify';
import { savedStore } from './storage';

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
const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);

/**
 * Holzplatte als kachelbares SVG: Maserung aus gestrecktem Rauschen, Jahresringe und Fugen zwischen den Dielen.
 * base = Grundfarbe, grain = Farbe der Maserung, seam = Fugenfarbe; seed variiert das Muster.
 */
function wood(base: string, grain: string, seam: string, seed: number, strength = 0.55): string {
  const [r, g, b] = hex(grain);
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='1280' height='480'>
<filter id='m' x='0' y='0' width='100%' height='100%'>
<feTurbulence type='fractalNoise' baseFrequency='0.0035 0.11' numOctaves='5' seed='${seed}' stitchTiles='stitch'/>
<feColorMatrix values='0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} 1.6 0 0 0 -0.55'/>
<feComponentTransfer><feFuncA type='linear' slope='${strength * 1.8}'/></feComponentTransfer>
</filter>
<filter id='r' x='0' y='0' width='100%' height='100%'>
<feTurbulence type='turbulence' baseFrequency='0.0015 0.045' numOctaves='2' seed='${seed + 7}' stitchTiles='stitch'/>
<feColorMatrix values='0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} 0 0 2.2 0 -0.35'/>
<feComponentTransfer><feFuncA type='linear' slope='${strength}'/></feComponentTransfer>
</filter>
<rect width='1280' height='480' fill='${base}'/>
<rect width='1280' height='480' filter='url(#r)'/>
<rect width='1280' height='480' filter='url(#m)'/>
<g fill='${seam}' opacity='.3'><rect y='0' width='1280' height='1.5'/><rect y='160' width='1280' height='1.5'/><rect y='320' width='1280' height='1.5'/>
<rect x='330' y='0' width='1.5' height='160'/><rect x='1150' y='0' width='1.5' height='160'/><rect x='870' y='160' width='1.5' height='160'/><rect x='560' y='320' width='1.5' height='160'/></g>
<g fill='#fff' opacity='.06'><rect y='1.5' width='1280' height='1'/><rect y='161.5' width='1280' height='1'/><rect y='321.5' width='1280' height='1'/></g>
</svg>`;
  const uri = `url("data:image/svg+xml,${encodeURIComponent(svg.replace(/\n/g, ''))}")`;
  return `radial-gradient(120% 100% at 50% 40%, transparent 55%, rgba(0,0,0,0.18) 100%), ${uri} center / 1280px 480px repeat, ${base}`;
}

export const THEMES: readonly Theme[] = [
  { id: 'leinen', name: 'Leinen', dark: false, bg: felt('#faf6ec', '#f1eadb', '#e2d7c0'), swatch: '#efe7d6', accent: '#8a6420' },
  { id: 'salbei', name: 'Salbei', dark: false, bg: felt('#eef4ea', '#dfe9da', '#c6d6c0'), swatch: '#d9e5d3', accent: '#3f6b3a' },
  { id: 'himmel', name: 'Himmel', dark: false, bg: felt('#f0f6fb', '#dfeaf4', '#c4d7e8'), swatch: '#d8e6f2', accent: '#2f5f8c' },
  { id: 'sand', name: 'Sand', dark: false, bg: felt('#fbf1db', '#f1e2bf', '#e0c995'), swatch: '#efdcb2', accent: '#8a5a14' },
  { id: 'rose', name: 'Rosé', dark: false, bg: felt('#fcf0ed', '#f2dfda', '#e3c4bc'), swatch: '#efd8d2', accent: '#94403a' },
  { id: 'ahorn', name: 'Ahornholz', dark: false, bg: wood('#e6c99a', '#a87436', '#7a4f22', 4, 0.45), swatch: '#e2c79c', accent: '#7a4a14' },
  { id: 'filz', name: 'Filzgrün', dark: true, bg: felt('#1d5537', '#174a30', '#10331f'), swatch: '#1d5537', accent: '#d8b46a' },
  { id: 'billard', name: 'Billardblau', dark: true, bg: felt('#1f5378', '#17425f', '#0d2a40'), swatch: '#1f5378', accent: '#e0c27a' },
  { id: 'bordeaux', name: 'Bordeaux', dark: true, bg: felt('#6e2233', '#561a28', '#360e18'), swatch: '#6e2233', accent: '#e6c27c' },
  { id: 'nuss', name: 'Nussholz', dark: true, bg: wood('#5a3920', '#26150a', '#1a0e06', 11, 0.7), swatch: '#4d321d', accent: '#e2b86e' },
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
  /** Ansagen: nur die nächste erlaubte Stufe zeigen (z. B. erst „Re“, danach „keine 90“), in beiden Varianten. */
  announceNextOnly: boolean;
  /** Sekunden (0–5), die nach einer An- oder Absage keine Karte gelegt werden kann. */
  blockSeconds: number;
  /** Sekunden (1–30) zwischen der letzten Karte eines Spiels und dem Öffnen der Abrechnung. */
  reportDelaySec: number;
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
  /** Doppelkopf: wie die bei einer Armut zurückbekommenen Karten bis zur ersten eigenen Karte zu erkennen sind. */
  armutBack: ArmutBack;
  /** Doppelkopf: Farbe des Scheins am Namen von dem, der am Zug ist. */
  turnColor: TurnColor;
  /** Die eigene Farbe dafür (#rrggbb), wenn `turnColor` „eigen“ ist. */
  turnCustom: string;
  /** Karte mit zwei Tipps legen: der erste hebt sie an, der zweite legt sie. */
  confirmPlay: boolean;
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

export const DEFAULT_PREFS: Prefs = { theme: 'leinen', showTricks: true, showEyes: true, showTotals: true, highlightHighest: true, animate: true, announceMode: 'klappe', announceNextOnly: true, blockSeconds: 2, reportDelaySec: 5, notifyVisual: true, notifySound: true, announceSound: 'tonfolge', sounds: DEFAULT_SOUNDS, erfolgSound: true, normalOrder: [...DEFAULT_NORMAL_ORDER], sideSort: 'farbe', remindDeclareSec: 60, remindPlaySec: 30, reminderSound: 'gong', handLayout: 'gross', tableLayout: 'standard', partyStyle: 'schild', armutBack: 'reiter', turnColor: 'partei', turnCustom: '#8b4fd0', confirmPlay: false, vibrate: true, fourColor: false, cardBack: 'ornament', tips: false, tipsProfi: true, revokeLock: true, colorProfile: 'standard', suitMarks: false, textScale: 100, speech: false, speechCards: true, speechRate: 1, speechVoice: '', speechWait: true, tabEachCard: false };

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
    announceNextOnly: bool('announceNextOnly'),
    blockSeconds: pick(r.blockSeconds, [0, 1, 2, 3, 4, 5], d.blockSeconds),
    reportDelaySec: pick(r.reportDelaySec, REPORT_DELAYS, d.reportDelaySec),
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
    armutBack: pick(r.armutBack, ARMUT_BACKS.map((x) => x.id), d.armutBack),
    turnColor: pick(r.turnColor, TURN_COLORS.map((x) => x.id), d.turnColor),
    turnCustom: typeof r.turnCustom === 'string' && /^#[0-9a-f]{6}$/i.test(r.turnCustom) ? r.turnCustom.toLowerCase() : d.turnCustom,
    confirmPlay: bool('confirmPlay'),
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

/** Einstellungen des Spielers für das gezeigte Spiel, im Browser gemerkt. Setzt das Farbschema auf das Wurzelelement. */
export function usePrefs() {
  const common = useSyncExternalStore(prefsStore.subscribe, prefsStore.get, prefsStore.get);
  const own = useOwnLook();
  const prefs = useMemo(() => sanitizePrefs({ ...common, ...own }), [common, own]);
  useEffect(() => {
    const t = themeOf(prefs.theme);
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
  }, [prefs]);
  return { prefs, update: updatePrefs };
}
