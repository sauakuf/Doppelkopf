/** Kartenbilder für Rommé: die französischen Bilder und ein gezeichneter Joker. Das deutsche Blatt hat keine 2 bis 6. */
import { faceSrc } from '../../table-info';
import { GameCardMark } from '../GameCardMark';
import { type RCard, isJoker } from './melds';

const cap = (d: string, fill: string) => `<path d='${d}' fill='${fill}' stroke='#1d1d1d' stroke-width='3' stroke-linejoin='round'/>`;
const corner = "<text x='20' y='40' font-family='Georgia,serif' font-weight='700' font-size='30' text-anchor='middle' fill='#7a2a8a'>★</text>";
/** Narrenkappe mit drei Zipfeln und Schellen. */
const JOKER_SVG = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 208 296' width='208' height='296'><rect x='1' y='1' width='206' height='294' rx='12' fill='#fffdf6' stroke='#9a8f78' stroke-width='2'/>${corner}<g transform='rotate(180 104 148)'>${corner}</g><g transform='translate(0 -8)'>${cap('M62 172C60 120 40 104 22 128 26 74 74 72 88 116L84 172z', '#c8312b')}${cap('M146 172C148 120 168 104 186 128 182 74 134 72 120 116L124 172z', '#2f6db5')}${cap('M70 172C78 128 84 92 104 62 124 92 130 128 138 172z', '#e8b628')}${cap('M58 168H150V190H58z', '#7a2a8a')}<g fill='#fff3c4' stroke='#1d1d1d' stroke-width='3'><circle cx='22' cy='134' r='10'/><circle cx='186' cy='134' r='10'/><circle cx='104' cy='58' r='10'/></g></g><text x='104' y='232' font-family='Georgia,serif' font-weight='700' font-size='36' text-anchor='middle' fill='#2a2118'>Joker</text></svg>`;
const JOKER_SRC = `data:image/svg+xml,${encodeURIComponent(JOKER_SVG)}`;

export const rommeSrc = (c: { suit: string; rank: string }): string => (c.suit === 'joker' ? JOKER_SRC : faceSrc(`${c.suit}-${c.rank}-1`));

export const CardImg = ({ card }: { card: RCard }) => <img src={rommeSrc(card)} alt="" draggable={false} />;

/** Bild mit dem Farbzeichen in der Ecke, wenn das eingestellt ist. */
export const MarkedCard = ({ card }: { card: RCard }) => (
  <>
    <CardImg card={card} />
    {!isJoker(card) && <GameCardMark card={card} />}
  </>
);
