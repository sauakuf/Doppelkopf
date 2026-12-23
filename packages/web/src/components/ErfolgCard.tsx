import { type Erfolg, RARITIES, RARITY_LABEL } from '../erfolge';
import { BACKDROPS } from './erfolg-motifs';
import { ErfolgEmblem } from './ErfolgEmblem';

/** Eine Sammelkarte auf Stufe `tier` (-1: noch nicht erreicht, dann grau mit dem nächsten Ziel, versteckte als „???“). */
export function ErfolgCard({ e, tier, value }: { e: Erfolg; tier: number; /** Fortschritt; ohne ihn nur die Karte selbst. */ value?: number }) {
  const [n, rarity] = e.tiers[Math.max(0, tier)]!;
  const next = e.tiers[tier + 1];
  const got = tier >= 0;
  const secret = !got && !!e.hidden;
  const backdrop = got && rarity === 'legendary' ? BACKDROPS[e.id] : undefined;
  return (
    <span className={`ek ${got ? `r-${rarity}` : 'locked'}${backdrop ? ` ek-full ek-${e.id}` : ''}`}>
      {backdrop && (
        <svg className="ek-backdrop" viewBox="0 0 200 330" preserveAspectRatio="none" aria-hidden="true">
          {backdrop}
        </svg>
      )}
      <ErfolgEmblem e={e} rarity={got ? rarity : null} secret={secret} />
      <span className="ek-name">{secret ? '???' : e.name}</span>
      <span className="ek-text">{secret ? 'Versteckter Erfolg. Finde heraus, wofür es ihn gibt.' : e.text(n)}</span>
      <span className="ek-foot">
        {got && (
          <span className="ek-dots" aria-hidden="true">
            {RARITIES.map((r, i) => (
              <i key={r} className={i <= RARITIES.indexOf(rarity) ? 'on' : ''} />
            ))}
          </span>
        )}
        {got ? RARITY_LABEL[rarity] : 'Noch offen'}
      </span>
      {value !== undefined && !secret && (
        <span className="ek-next">
          {!next ? (
            'Höchste Stufe'
          ) : e.steps ? (
            `Nächste Stufe: ${RARITY_LABEL[next[1]]}`
          ) : (
            <>
              <span className="ek-bar" aria-hidden="true">
                <i style={{ width: `${Math.min(100, (100 * value) / next[0])}%` }} />
              </span>
              {value.toLocaleString('de-DE')} von {next[0].toLocaleString('de-DE')}
            </>
          )}
        </span>
      )}
    </span>
  );
}
