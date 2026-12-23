/** Auswahl aus Knöpfen mit Erklärung; dazu, wer das Spielerprofil sehen darf (beim Anlegen des Kontos und unter „Bearbeiten“). */
import type { Audience } from '../profile';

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
