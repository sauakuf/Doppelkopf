/** Aussehen eines Stammtischs: Wappen, Farbe und Tischhintergrund. Der Server prüft damit, was er speichert. */
import { THEMES } from '../themes';

export const CREST_SHAPES = [
  { id: 'schild', name: 'Schild' },
  { id: 'rund', name: 'Rund' },
  { id: 'raute', name: 'Raute' },
  { id: 'banner', name: 'Banner' },
] as const;
export const CREST_SYMBOLS = [
  { id: 'buchstabe', name: 'Anfangsbuchstabe' },
  { id: 'kreuz', name: 'Kreuz' },
  { id: 'pik', name: 'Pik' },
  { id: 'herz', name: 'Herz' },
  { id: 'karo', name: 'Karo' },
  { id: 'krone', name: 'Krone' },
  { id: 'stern', name: 'Stern' },
  { id: 'krug', name: 'Bierkrug' },
  { id: 'fuchs', name: 'Fuchs' },
  { id: 'schwein', name: 'Schwein' },
  { id: 'anker', name: 'Anker' },
  { id: 'tanne', name: 'Tanne' },
] as const;
/** Alle dunkel genug für helle Schrift (mindestens 4,5 : 1 gegen `CREST_INK`). */
export const TABLE_COLORS = [
  { id: 'gruen', name: 'Tannengrün', hex: '#1d5537' },
  { id: 'petrol', name: 'Petrol', hex: '#12606a' },
  { id: 'blau', name: 'Nachtblau', hex: '#1f3f6e' },
  { id: 'violett', name: 'Violett', hex: '#5b3a8c' },
  { id: 'beere', name: 'Beere', hex: '#962659' },
  { id: 'weinrot', name: 'Weinrot', hex: '#74202f' },
  { id: 'kupfer', name: 'Kupfer', hex: '#8f4a17' },
  { id: 'oliv', name: 'Oliv', hex: '#5a5a1c' },
  { id: 'schiefer', name: 'Schiefer', hex: '#414b57' },
  { id: 'schwarz', name: 'Schwarz', hex: '#1e1c1a' },
] as const;
/** Zeichen und Rand des Wappens. */
export const CREST_INK = '#fff6e2';

export type CrestShape = (typeof CREST_SHAPES)[number]['id'];
export type CrestSymbol = (typeof CREST_SYMBOLS)[number]['id'];
export type TableColor = (typeof TABLE_COLORS)[number]['id'];

export interface TableLook {
  shape: CrestShape;
  symbol: CrestSymbol;
  color: TableColor;
  /** Tischhintergrund (`THEMES`); null: Jeder sieht seinen eigenen. */
  theme: string | null;
}

/** Womit die Auswahl beginnt, solange ein Stammtisch noch kein Aussehen hat. */
export const FIRST_LOOK: TableLook = { shape: 'schild', symbol: 'buchstabe', color: 'gruen', theme: null };

export const colorHex = (c: TableColor): string => TABLE_COLORS.find((x) => x.id === c)!.hex;

/** Geprüftes Aussehen; null, wenn etwas fehlt oder unbekannt ist. */
export function cleanTableLook(raw: unknown): TableLook | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const pick = <T extends { id: string }>(list: readonly T[], v: unknown): T['id'] | undefined => list.find((x) => x.id === v)?.id;
  const shape = pick(CREST_SHAPES, r.shape) as CrestShape | undefined;
  const symbol = pick(CREST_SYMBOLS, r.symbol) as CrestSymbol | undefined;
  const color = pick(TABLE_COLORS, r.color) as TableColor | undefined;
  const theme = r.theme === null || r.theme === undefined ? null : pick(THEMES, r.theme);
  return shape && symbol && color && theme !== undefined ? { shape, symbol, color, theme } : null;
}
