import type { ReactNode } from 'react';
import { cardLabel, parseCardId } from '@doppelkopf/engine';
import { cardSrc } from '../table-info';
import type { AsideKey } from '../companions';

/** Eine Seite des Tutorials. */
export interface Lesson {
  title: string;
  /** Spruch der Dialekt-Figur zu dieser Seite. */
  aside?: AsideKey;
  body: ReactNode;
}

/** Kartenreihe aus IDs wie "kreuz-D-1"; optional mit Beschriftung darunter. `win` rahmt eine Karte ein (Index). */
export function Cards({ ids, labels, win }: { ids: string[]; labels?: string[]; win?: number }) {
  return (
    <div className="lesson-cards">
      {ids.map((id, i) => (
        <figure key={id + i} className={i === win ? 'win' : undefined}>
          <img src={cardSrc(parseCardId(id))} alt={labels?.[i] ?? cardLabel(parseCardId(id))} />
          {labels && <figcaption>{labels[i]}</figcaption>}
        </figure>
      ))}
    </div>
  );
}
