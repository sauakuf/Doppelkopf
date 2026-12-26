import type { SchweinLevel } from '@doppelkopf/engine';
import { revealedSchweine } from '../hooks';
import { BASE, nameOf } from '../table-info';
import { SCHWEIN_LABEL } from '../rules';
import type { Table } from '../useTable';

/** Quadratisches Bild je Schwein-Stufe. Zum Austauschen die Datei in public/schweine/ ersetzen (derzeit Platzhalter); auch die Erfolge nutzen es. */
export const pigSrc = (level: SchweinLevel) => `${BASE}schweine/${level}.webp`;

/** Handy: Bild in der kurzen Einblendung (auf größeren Bildschirmen per CSS aus, dort steht es oben links). */
export function PigFlash({ level }: { level: SchweinLevel }) {
  return <img className="pig-flash" src={pigSrc(level)} alt="" />;
}

/** PC und Tablet: oben links neben den Ansagen, bis zum Ende des Spiels; liegen mehrere Stufen, alle davon. */
export function PigCorner({ table }: { table: Table }) {
  const pigs = revealedSchweine(table.game);
  if (pigs.length === 0) return null;
  return (
    <div className={`pig-corner${pigs.length > 1 ? ' many' : ''}`}>
      {pigs.map((p) => {
        const label = `${SCHWEIN_LABEL[p.level]}: ${nameOf(table, p.holder)}`;
        return <img key={p.level} src={pigSrc(p.level)} alt={label} title={label} />;
      })}
    </div>
  );
}
