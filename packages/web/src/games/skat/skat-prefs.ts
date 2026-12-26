import { useMemo, useSyncExternalStore } from 'react';
import { type Look, ownLook, shownGame, takeOwn, useOwnLook, useShownGame } from '../../look';
import { readText, savedStore, writeText } from '../../storage';
import type { SkatDeck } from './cards';

/** Welches Spiel die App zeigt. Doppelkopf bleibt der Standard. */
export type GameChoice = 'doppelkopf' | 'skat' | 'bauernskat' | 'schafkopf' | 'maumau' | 'stiche' | 'schwimmen' | 'romme' | 'dog';
const GAME_KEY = 'doppelkopf.game.v1';
export const GAMES: readonly { id: GameChoice; name: string; text: string }[] = [
  { id: 'doppelkopf', name: 'Doppelkopf', text: 'Zu viert, 48 Karten.' },
  { id: 'skat', name: 'Skat', text: 'Zu dritt gegen zwei Computer, mit Reizen und Skat.' },
  { id: 'bauernskat', name: 'Bauernskat', text: 'Zu zweit gegen den Computer oder online, mit offenen Stapeln.' },
  { id: 'schafkopf', name: 'Schafkopf', text: 'Zu viert gegen Computer oder online, mit Rufspiel, Wenz und Solo.' },
  { id: 'maumau', name: 'Mau-Mau', text: 'Zu zweit bis zu sechst, gegen Computer oder online. Mit 7, 8 und Bube als Sonderkarten.' },
  { id: 'stiche', name: 'Stiche ansagen', text: 'Zu dritt bis zu sechst, gegen Computer oder online: Sag vorher, wie viele Stiche du machst.' },
  { id: 'schwimmen', name: 'Schwimmen (31)', text: 'Zu zweit bis zu neunt, kurze Partien, schnell gelernt.' },
  { id: 'romme', name: 'Rommé', text: 'Zu zweit bis zu sechst, gegen Computer oder online: Sätze und Folgen auslegen, mit Jokern.' },
  { id: 'dog', name: 'Dog', text: 'Zu zweit bis zu sechst, gegen Computer oder online: wie Mensch ärgere Dich nicht, aber mit Karten statt Würfel.' },
];

export function loadGameChoice(): GameChoice {
  const v = readText(GAME_KEY);
  return GAMES.find((g) => g.id === v)?.id ?? 'doppelkopf';
}

export const saveGameChoice = (g: GameChoice): void => writeText(GAME_KEY, g);

/** Kartengröße am Tisch (alle Spiele außer Doppelkopf, das hat eigene Handkarten-Formen). */
export type CardSize = 'normal' | 'gross' | 'sehrgross';
export const CARD_SIZES: readonly { id: CardSize; name: string }[] = [
  { id: 'normal', name: 'Normal' },
  { id: 'gross', name: 'Groß' },
  { id: 'sehrgross', name: 'Sehr groß' },
];

/** Karten bei Dog: zwei eigens gezeichnete Sets ohne Kartenfarben oder das französische Blatt. */
export type DogCards = 'aktion' | 'hunde' | 'franzoesisch';
export const DOG_CARDS: readonly { id: DogCards; name: string }[] = [
  { id: 'aktion', name: 'Aktionskarten' },
  { id: 'hunde', name: 'Hunde' },
  { id: 'franzoesisch', name: 'Französisch' },
];

/** Aussehen des Bretts bei Dog und womit man darauf zieht. */
export type DogBoardLook = 'holz' | 'mondnacht' | 'wiese' | 'strand';
export const DOG_BOARDS: readonly { id: DogBoardLook; name: string }[] = [
  { id: 'holz', name: 'Holz' },
  { id: 'mondnacht', name: 'Mondnacht' },
  { id: 'wiese', name: 'Wiese' },
  { id: 'strand', name: 'Strand' },
];
export type DogPieces = 'figuren' | 'murmeln';
export const DOG_PIECES: readonly { id: DogPieces; name: string }[] = [
  { id: 'figuren', name: 'Figuren' },
  { id: 'murmeln', name: 'Murmeln' },
];

/** „passend“: das Blatt, mit dem das Spiel üblich ist (Schafkopf deutsch, die anderen französisch). */
export type DeckChoice = 'passend' | SkatDeck;

export interface SkatPrefs {
  /** Blatt im gezeigten Spiel. */
  deck: SkatDeck;
  /** Was eingestellt ist. */
  deckChoice: DeckChoice;
  /** Wie schnell die Computer ziehen. */
  tempo: 'ruhig' | 'normal' | 'schnell';
  /** Knopf „💡 Tipp“ am eigenen Zug (gegen den Computer; online entscheidet der Gastgeber). */
  tips: boolean;
  /** Beim Reizen zusätzlich ein Feld, in das man eine Reizzahl eintippt. */
  bidInput: boolean;
  /** Beim Reizen empfehlen, ob man weiter reizen oder passen soll (online nur, wenn der Tisch Tipps erlaubt). */
  bidAdvice: boolean;
  /** Größe der Karten, für große Monitore. */
  cardSize: CardSize;
  /** Kartenset bei Dog. */
  dogCards: DogCards;
  dogBoard: DogBoardLook;
  dogPieces: DogPieces;
}
export const TEMPO_FACTOR: Record<SkatPrefs['tempo'], number> = { ruhig: 1.6, normal: 1, schnell: 0.35 };

/** `v` 2: Seitdem heißt `franzoesisch` „überall französisch“. Vorher war es nur der Standard, daraus wird „passend“. */
interface SavedSkatPrefs extends Omit<SkatPrefs, 'deck' | 'deckChoice'> {
  v: 2;
  deck: DeckChoice;
}

export function readSkatPrefs(raw: unknown): SavedSkatPrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<SavedSkatPrefs>;
  return {
    v: 2,
    deck: r.deck === 'deutsch' || (r.deck === 'franzoesisch' && r.v === 2) ? r.deck : 'passend',
    tempo: r.tempo === 'ruhig' || r.tempo === 'schnell' ? r.tempo : 'normal',
    tips: r.tips !== false,
    bidInput: r.bidInput === true,
    bidAdvice: r.bidAdvice === true,
    cardSize: CARD_SIZES.find((x) => x.id === r.cardSize)?.id ?? 'normal',
    dogCards: DOG_CARDS.find((x) => x.id === r.dogCards)?.id ?? 'aktion',
    dogBoard: DOG_BOARDS.find((x) => x.id === r.dogBoard)?.id ?? 'holz',
    dogPieces: DOG_PIECES.find((x) => x.id === r.dogPieces)?.id ?? 'figuren',
  };
}

/** Gemeinsame Einstellungen, ohne das eigene Aussehen einzelner Spiele. */
export const skatPrefsStore = savedStore('skat.prefs.v1', readSkatPrefs);

/** Womit ein Spiel üblicherweise gespielt wird. */
const usualDeck = (game: GameChoice): SkatDeck => (game === 'schafkopf' ? 'deutsch' : 'franzoesisch');

function effective(common: SavedSkatPrefs, own: Look, game: GameChoice): SkatPrefs {
  const { v: _, ...p } = readSkatPrefs({ ...common, ...own });
  return { ...p, deck: p.deck === 'passend' ? usualDeck(game) : p.deck, deckChoice: p.deck };
}

/** Einstellungen, wie sie im gezeigten Spiel gelten. */
export const loadSkatPrefs = (): SkatPrefs => effective(skatPrefsStore.get(), ownLook(), shownGame());

/** `deck` nimmt auch „passend“. */
export type SkatPrefsChange = Partial<Omit<SavedSkatPrefs, 'v'>>;
function updateSkatPrefs(p: SkatPrefsChange): void {
  skatPrefsStore.set({ ...skatPrefsStore.get(), ...takeOwn(p) });
}

export function useSkatPrefs(): [SkatPrefs, (p: SkatPrefsChange) => void] {
  const common = useSyncExternalStore(skatPrefsStore.subscribe, skatPrefsStore.get, skatPrefsStore.get);
  const own = useOwnLook();
  const game = useShownGame();
  return [useMemo(() => effective(common, own, game), [common, own, game]), updateSkatPrefs];
}
