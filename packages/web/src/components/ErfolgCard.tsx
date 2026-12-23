import { type Erfolg, RARITIES, RARITY_LABEL } from '../erfolge';
import { BACK, faceSrc } from '../table-info';

/** Eine Sammelkarte auf Stufe `tier` (-1: noch nicht erreicht, dann grau mit dem nächsten Ziel). */
export function ErfolgCard({ e, tier, value }: { e: Erfolg; tier: number; /** Fortschritt; fehlt auf der Einblendung. */ value?: number }) {
  const [n, rarity] = e.tiers[Math.max(0, tier)]!;
  const next = e.tiers[tier + 1];
  const got = tier >= 0;
  const label = RARITY_LABEL[rarity];
  return (
    <span className={`ek ${got ? `r-${rarity}` : 'locked'}`}>
      <span className="ek-name">{e.name}</span>
      <span className="ek-art" aria-hidden="true">
        {typeof e.art === 'string' ? (
          <b className={e.art.length > 2 ? 'long' : ''}>{e.art}</b>
        ) : (
          e.art.map((c, i) => <img key={i} src={c === 'back' ? BACK : faceSrc(`${c}-1`)} alt="" draggable={false} style={{ ['--i' as string]: i - (e.art.length - 1) / 2 }} />)
        )}
      </span>
      <span className="ek-text">{e.text(n)}</span>
      <span className="ek-foot">
        <span className="ek-dots" aria-hidden="true">
          {'●'.repeat(got ? RARITIES.indexOf(rarity) + 1 : 0)}
        </span>
        {got ? label : 'Noch offen'}
      </span>
      {value !== undefined && (
        <span className="ek-next">
          {next ? (
            <>
              <span className="ek-bar" aria-hidden="true">
                <i style={{ width: `${Math.min(100, (100 * value) / next[0])}%` }} />
              </span>
              {value.toLocaleString('de-DE')} von {next[0].toLocaleString('de-DE')}
            </>
          ) : (
            'Höchste Stufe'
          )}
        </span>
      )}
    </span>
  );
}
