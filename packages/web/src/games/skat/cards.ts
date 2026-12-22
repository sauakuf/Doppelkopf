/**
 * Kartenbilder für Skat: französisches Blatt aus den vorhandenen Bildern (7 und 8 ergänzt),
 * deutsches Blatt als erzeugte SVG-Grafik (Platzhalter, bis echte Bilder da sind).
 */
import { type Card, type Rank, type Suit, cardId } from '@doppelkopf/skat-engine';
import { faceSrc } from '../../table-info';

export type SkatDeck = 'franzoesisch' | 'deutsch';
export const SKAT_DECKS: readonly { id: SkatDeck; name: string }[] = [
  { id: 'franzoesisch', name: 'Französisch' },
  { id: 'deutsch', name: 'Deutsch' },
];

const GERMAN_SUIT: Record<Suit, string> = { voll: 'Voll', kreuz: 'Eichel', pik: 'Grün', herz: 'Rot', karo: 'Schellen', leer: 'Leer' };
const GERMAN_RANK: Record<Rank, string> = { A: 'Daus', '10': 'Zehn', K: 'König', D: 'Ober', B: 'Unter', '9': 'Neun', '8': 'Acht', '7': 'Sieben' };
const FRENCH_SUIT: Record<Suit, string> = { voll: 'Voll', kreuz: 'Kreuz', pik: 'Pik', herz: 'Herz', karo: 'Karo', leer: 'Leer' };
const FRENCH_RANK: Record<Rank, string> = { A: 'Ass', '10': '10', K: 'König', D: 'Dame', B: 'Bube', '9': '9', '8': '8', '7': '7' };

export const suitName = (s: Suit, deck: SkatDeck) => (deck === 'deutsch' ? GERMAN_SUIT : FRENCH_SUIT)[s];
export const skatCardLabel = (c: Card, deck: SkatDeck) =>
  deck === 'deutsch' ? `${GERMAN_SUIT[c.suit]}-${GERMAN_RANK[c.rank]}` : `${FRENCH_SUIT[c.suit]} ${FRENCH_RANK[c.rank]}`;
/** Bube heißt im deutschen Blatt Unter. */
export const jackName = (deck: SkatDeck) => (deck === 'deutsch' ? 'Unter' : 'Buben');

// --- deutsches Blatt ---------------------------------------------------------

/** Farbsymbole in einem 100×100-Feld. Voll und Leer (Skat zu fünft) sehen in beiden Blättern gleich aus. */
const SYMBOL: Record<Suit, string> = {
  // Voll: schwarzer ausgefüllter Kreis
  voll: "<circle cx='50' cy='50' r='40' fill='#1d1d1d' stroke='#000' stroke-width='4'/>",
  // Leer: roter leerer Kreis
  leer: "<circle cx='50' cy='50' r='36' fill='none' stroke='#d22a2a' stroke-width='12'/>",
  // Eichel
  kreuz:
    "<path d='M50 6v10' stroke='#5a3a12' stroke-width='5' stroke-linecap='round'/>" +
    "<ellipse cx='50' cy='64' rx='24' ry='30' fill='#c98b2e' stroke='#5a3a12' stroke-width='4'/>" +
    "<path d='M24 46c0-18 12-28 26-28s26 10 26 28z' fill='#6b4a1c' stroke='#3d2a0e' stroke-width='4'/>" +
    "<path d='M32 30l36 14M30 40l38-12M50 20v24' stroke='#3d2a0e' stroke-width='2.5'/>",
  // Grün (Laub)
  pik:
    "<path d='M50 96V70' stroke='#2d5a1a' stroke-width='6' stroke-linecap='round'/>" +
    "<path d='M50 4C22 24 14 52 50 76 86 52 78 24 50 4z' fill='#4f9a2e' stroke='#24481a' stroke-width='4'/>" +
    "<path d='M50 12v58M50 34l-16-10M50 34l16-10M50 50l-20-10M50 50l20-10' stroke='#24481a' stroke-width='3' fill='none'/>",
  // Rot (Herz)
  herz: "<path d='M50 90C10 60 4 40 14 24 24 8 44 10 50 28 56 10 76 8 86 24 96 40 90 60 50 90z' fill='#d22a2a' stroke='#7a1010' stroke-width='4'/>",
  // Schellen
  karo:
    "<circle cx='50' cy='52' r='38' fill='#e8b628' stroke='#7a4a08' stroke-width='4'/>" +
    "<path d='M14 44h72' stroke='#7a4a08' stroke-width='5'/>" +
    "<path d='M18 52h64' stroke='#c0392b' stroke-width='5'/>" +
    "<circle cx='50' cy='74' r='6' fill='#3d2a0e'/><path d='M50 74v14' stroke='#3d2a0e' stroke-width='4'/>",
};

/** Kreuz, Pik, Herz und Karo im französischen Blatt, gleiches Feld wie SYMBOL. */
const FRENCH_SYMBOL: Partial<Record<Suit, string>> = {
  kreuz: "<g fill='#1d1d1d'><circle cx='50' cy='28' r='21'/><circle cx='27' cy='58' r='21'/><circle cx='73' cy='58' r='21'/><path d='M44 44h12c0 26 4 40 14 50H30c10-10 14-24 14-50z'/></g>",
  pik: "<path d='M50 6C38 28 8 40 8 62c0 21 27 25 38 9-1 11-6 18-14 23h36c-8-5-13-12-14-23 11 16 38 12 38-9C92 40 62 28 50 6z' fill='#1d1d1d'/>",
  herz: "<path d='M50 92C10 60 6 42 12 26 20 8 42 10 50 30 58 10 80 8 88 26 94 42 90 60 50 92z' fill='#d22a2a'/>",
  karo: "<path d='M50 4 84 50 50 96 16 50z' fill='#d22a2a'/>",
};

/** Farbzeichen allein als Bild, z. B. für die Reizhilfe. */
export const suitIcon = (s: Suit, deck: SkatDeck): string =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' width='100' height='100'>${(deck === 'franzoesisch' && FRENCH_SYMBOL[s]) || SYMBOL[s]}</svg>`)}`;

const RANK_MARK: Record<Rank, string> = { A: 'A', '10': '10', K: 'K', D: 'O', B: 'U', '9': '9', '8': '8', '7': '7' };
const FRENCH_MARK: Record<Rank, string> = { A: 'A', '10': '10', K: 'K', D: 'D', B: 'B', '9': '9', '8': '8', '7': '7' };
const BAND: Record<Suit, string> = { voll: '#1d1d1d', kreuz: '#a8742a', pik: '#4f9a2e', herz: '#c62828', karo: '#d9a520', leer: '#c62828' };

/** Lage der Symbole (Mittelpunkte) für Zahlenkarten im 208×296-Bild. */
const PIPS: Partial<Record<Rank, [number, number][]>> = {
  '7': [[64, 70], [144, 70], [104, 118], [64, 166], [144, 166], [64, 230], [144, 230]],
  '8': [[64, 64], [144, 64], [64, 118], [144, 118], [64, 178], [144, 178], [64, 232], [144, 232]],
  '9': [[64, 62], [144, 62], [64, 116], [144, 116], [104, 148], [64, 180], [144, 180], [64, 234], [144, 234]],
  '10': [[64, 60], [144, 60], [104, 92], [64, 122], [144, 122], [64, 174], [144, 174], [104, 206], [64, 236], [144, 236]],
};

const use = (suit: Suit, cx: number, cy: number, size: number) =>
  `<g transform='translate(${cx - size / 2} ${cy - size / 2}) scale(${size / 100})'>${SYMBOL[suit]}</g>`;

function germanSvg(c: Card, french = false): string {
  const mark = (french ? FRENCH_MARK : RANK_MARK)[c.rank];
  const rankName = (french ? FRENCH_RANK : GERMAN_RANK)[c.rank];
  const corner = (rot: boolean) =>
    `<g${rot ? " transform='rotate(180 104 148)'" : ''}><text x='20' y='36' font-family='Georgia,serif' font-weight='700' font-size='30' text-anchor='middle' fill='#2a2118'>${mark}</text>${use(c.suit, 20, 56, 24)}</g>`;
  let body = '';
  const pips = PIPS[c.rank];
  if (pips) body = pips.map(([x, y]) => use(c.suit, x, y, 40)).join('');
  else if (c.rank === 'A') body = use(c.suit, 104, 136, 110) + `<text x='104' y='240' font-family='Georgia,serif' font-size='26' text-anchor='middle' fill='#2a2118'>${rankName}</text>`;
  else {
    // Bildkarten: Rahmen mit großem Buchstaben, Farbsymbol oben und unten.
    const band = BAND[c.suit];
    body =
      `<rect x='42' y='40' width='124' height='216' rx='10' fill='#fbf3df' stroke='${band}' stroke-width='5'/>` +
      use(c.suit, 104, 82, 52) +
      `<text x='104' y='176' font-family='Georgia,serif' font-weight='700' font-size='72' text-anchor='middle' fill='${band}'>${mark}</text>` +
      `<text x='104' y='206' font-family='Georgia,serif' font-size='20' text-anchor='middle' fill='#2a2118'>${rankName}</text>` +
      `<g transform='rotate(180 104 228)'>${use(c.suit, 104, 228, 34)}</g>`;
  }
  return `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 208 296' width='208' height='296'><rect x='1' y='1' width='206' height='294' rx='12' fill='#fffdf6' stroke='#9a8f78' stroke-width='2'/>${body}${corner(false)}${corner(true)}</svg>`;
}

const cache = new Map<string, string>();

const EXTRA_SUIT = (s: Suit) => s === 'voll' || s === 'leer';

/**
 * Bildquelle einer Skatkarte im gewählten Blatt. Französisch nutzt die Doppelkopf-Bilder (Variante 1);
 * Voll und Leer gibt es dort nicht, sie werden wie das deutsche Blatt gezeichnet (mit Ass, Dame, Bube).
 */
export function skatCardSrc(c: Card, deck: SkatDeck): string {
  if (deck === 'franzoesisch' && !EXTRA_SUIT(c.suit)) return faceSrc(`${cardId(c)}-1`);
  const id = `${deck}:${cardId(c)}`;
  let src = cache.get(id);
  if (!src) {
    src = `data:image/svg+xml,${encodeURIComponent(germanSvg(c, deck === 'franzoesisch'))}`;
    cache.set(id, src);
  }
  return src;
}
