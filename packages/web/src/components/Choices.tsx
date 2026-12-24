/** Auswahl aus Knöpfen mit Erklärung; dazu Wappen und wer das Spielerprofil sehen darf (beim Anlegen des Kontos und unter „Bearbeiten“). */
import { type Audience, type OwnedCard, erfolgOf } from '../profile';
import { Emblem } from './ProfileViews';

export const AUDIENCE_TEXT: Record<Audience, [name: string, text: string]> = {
  ich: ['Nur ich', 'Andere sehen nur deinen Namen.'],
  freunde: ['Freunde und Gruppen', 'Bestätigte Freunde und Mitglieder deiner Gruppen.'],
  tisch: ['Alle an meinem Tisch', 'Freunde und Gruppen, dazu Fremde, solange ihr zusammen an einem Online-Tisch sitzt.'],
};

export function Choices<T extends string>({ title, texts, value, onPick }: { title: string; texts: Record<T, [name: string, text: string]>; value: T; onPick: (x: T) => void }) {
  return (
    <>
      <h3 className="sub">{title}</h3>
      <div className="pf-choices" role="group" aria-label={title}>
        {(Object.entries(texts) as [T, [string, string]][]).map(([id, [name, text]]) => (
          <button key={id} className="choice" aria-pressed={id === value} onClick={() => onPick(id)}>
            <b>{name}</b>
            <span className="small">{text}</span>
          </button>
        ))}
      </div>
    </>
  );
}

/** Wappen aus den erreichten Karten wählen. */
export function EmblemPick({ cards, chosen, onPick }: { cards: readonly OwnedCard[]; chosen: string | null; onPick: (id: string) => void }) {
  return (
    <div className="pf-pick" role="group" aria-label="Wappen">
      {cards.map((c) => (
        <button key={c.id} aria-pressed={c.id === chosen} onClick={() => onPick(c.id)}>
          <Emblem card={c} />
          {erfolgOf(c.id)!.name}
        </button>
      ))}
    </div>
  );
}
