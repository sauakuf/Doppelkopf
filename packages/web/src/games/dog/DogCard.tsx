/** Eine Karte am Dog-Tisch, in dem Set, das in den Einstellungen gewählt ist. */
import { MarkedCard } from '../romme/card-src';
import { parseCard } from '../romme/melds';
import { useSkatPrefs } from '../skat/skat-prefs';
import { actionCard } from './action-cards';
import { houndCard } from './hound-cards';

export function DogCard({ card }: { card: string }) {
  const [{ dogCards }] = useSkatPrefs();
  const c = parseCard(card);
  return dogCards === 'franzoesisch' ? <MarkedCard card={c} /> : <img src={(dogCards === 'hunde' ? houndCard : actionCard)(c)} alt="" draggable={false} />;
}
