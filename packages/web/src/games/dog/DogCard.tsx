/** Eine Karte am Dog-Tisch: die eigenen Dog-Karten oder, wenn so eingestellt, das französische Blatt. */
import { MarkedCard } from '../romme/card-src';
import { parseCard } from '../romme/melds';
import { useSkatPrefs } from '../skat/skat-prefs';
import { dogCardSrc } from './card-art';

export function DogCard({ card }: { card: string }) {
  const [prefs] = useSkatPrefs();
  const c = parseCard(card);
  return prefs.dogCards === 'franzoesisch' ? <MarkedCard card={c} /> : <img src={dogCardSrc(c)} alt="" draggable={false} />;
}
