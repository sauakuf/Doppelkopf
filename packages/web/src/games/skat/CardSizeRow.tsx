import { OnlyHere } from '../../components/SettingsParts';
import { type SkatPrefs, CARD_SIZES } from './skat-prefs';

/** Auswahl der Kartengröße, in den Einstellungen und online im Zahnrad-Menü. */
export function CardSizeRow({ prefs, update }: { prefs: SkatPrefs; update: (p: Partial<SkatPrefs>) => void }) {
  return (
    <div className="gear-row" role="group" aria-label="Kartengröße">
      <span className="small">Karten:</span>
      {CARD_SIZES.map((s) => (
        <button key={s.id} aria-pressed={prefs.cardSize === s.id} onClick={() => update({ cardSize: s.id })}>
          {s.name}
        </button>
      ))}
      <span className="small muted">Auf niedrigen Bildschirmen wachsen sie nur, soweit der Tisch noch passt.</span>
      <OnlyHere what="cardSize" value={prefs.cardSize} />
    </div>
  );
}
