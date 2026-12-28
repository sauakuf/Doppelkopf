/**
 * Eigene Spielfigur: was man im Profil wählen kann und wer sie auf dem Siegertreppchen bekommt. Reine Daten, die auch der
 * Server prüft; gezeichnet wird in `figure-draw.ts`.
 */
import { BOT_NAMES } from './bot-names';

export const FIGURE_SUITS = ['herz', 'karo', 'pik', 'kreuz'] as const;
export type FigureSuit = (typeof FIGURE_SUITS)[number];
export const FIGURE_RANKS = ['9', '10', 'B', 'D', 'K', 'A'] as const;
export type FigureRank = (typeof FIGURE_RANKS)[number];

/** Tiere der Computergegner: Kennung und Name, in der Reihenfolge von `BOT_NAMES`. */
export const ANIMALS = {
  wiesel: 'Wiesel',
  waschbaer: 'Waschbär',
  flamingo: 'Flamingo',
  fuchs: 'Fuchs',
  pinguin: 'Pinguin',
  krabbe: 'Krabbe',
  maulwurf: 'Maulwurf',
  libelle: 'Libelle',
  dachs: 'Dachs',
  huhn: 'Huhn',
  fledermaus: 'Fledermaus',
  guerteltier: 'Gürteltier',
  schnecke: 'Schnecke',
  tapir: 'Tapir',
  kuh: 'Kuh',
  baer: 'Bär',
  esel: 'Esel',
  ziege: 'Ziege',
  robbe: 'Robbe',
  lama: 'Lama',
  panda: 'Panda',
  stute: 'Stute',
  kraehe: 'Krähe',
  luchs: 'Luchs',
  murmeltier: 'Murmeltier',
  rentier: 'Rentier',
  elch: 'Elch',
  biber: 'Biber',
  gecko: 'Gecko',
  hase: 'Hase',
  kaenguru: 'Känguru',
  eichhoernchen: 'Eichhörnchen',
  seekuh: 'Seekuh',
  zaunkoenig: 'Zaunkönig',
} as const;
export type Animal = keyof typeof ANIMALS;
export const ANIMAL_IDS = Object.keys(ANIMALS) as Animal[];

/** Gesichtsausdruck, vom Sieger bis zum Letzten. */
export const MOODS = ['jubel', 'froh', 'naja', 'traurig'] as const;
export type Mood = (typeof MOODS)[number];

/** Gesicht der Standardfigur: Punkte und Strich, oder große Augen wie bei den Karten. Ohne Angabe hat sie keines. */
export const FACES = ['schlicht', 'comic'] as const;
export type Face = (typeof FACES)[number];

/** `color` null: die Farbe, die einem am Tisch zufällt. `pose`: immer diese statt je nach Platz. */
export type Figure = ({ kind: 'standard'; color: string | null; face?: Face } | { kind: 'karte'; suit: FigureSuit; rank: FigureRank } | { kind: 'tier'; animal: Animal }) & { pose?: Mood };
export const PLAIN: Figure = { kind: 'standard', color: null };

/** Fremde oder gespeicherte Angabe prüfen; null: keine gewählt, also `PLAIN`. */
export function cleanFigure(raw: unknown): Figure | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const mood = MOODS.find((m) => m === r.pose);
  const pose = mood ? { pose: mood } : {};
  if (r.kind === 'standard') {
    const color = typeof r.color === 'string' && /^#[0-9a-f]{6}$/i.test(r.color) ? r.color.toLowerCase() : null;
    const face = FACES.find((f) => f === r.face);
    return color || mood || face ? { kind: 'standard', color, ...(face ? { face } : {}), ...pose } : null;
  }
  const suit = FIGURE_SUITS.find((s) => s === r.suit);
  const rank = FIGURE_RANKS.find((x) => x === r.rank);
  if (r.kind === 'karte' && suit && rank) return { kind: 'karte', suit, rank, ...pose };
  const animal = ANIMAL_IDS.find((a) => a === r.animal);
  if (r.kind === 'tier' && animal) return { kind: 'tier', animal, ...pose };
  return null;
}

const byBotName = new Map(BOT_NAMES.map((n) => [n, ANIMAL_IDS.find((a) => n.endsWith(` ${ANIMALS[a]}`))]));
/** Das Tier im Namen eines Computergegners. */
export function botFigure(name: string): Figure | null {
  const animal = byBotName.get(name);
  return animal ? { kind: 'tier', animal } : null;
}

export const SUIT_NAME: Record<FigureSuit, string> = { herz: 'Herz', karo: 'Karo', pik: 'Pik', kreuz: 'Kreuz' };
export const RANK_NAME: Record<FigureRank, string> = { '9': '9', '10': '10', B: 'Bube', D: 'Dame', K: 'König', A: 'Ass' };

export function figureName(f: Figure): string {
  if (f.kind === 'tier') return ANIMALS[f.animal];
  return f.kind === 'karte' ? `${SUIT_NAME[f.suit]} ${RANK_NAME[f.rank]}` : 'Standard-Männchen';
}

/** `last`: der letzte vergebene Platz. Teilen sich alle den ersten, freuen sich alle. */
export function moodOf(place: number, last: number): Mood {
  if (place === 1) return 'jubel';
  if (place === last) return 'traurig';
  return place === 2 ? 'froh' : 'naja';
}
