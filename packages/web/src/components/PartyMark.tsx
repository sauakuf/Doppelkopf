import type { Party } from '@doppelkopf/engine';
import { partyLabel } from '../labels';
import type { PartyStyle } from '../prefs';

/** Klassen für das Namensschild: Farbe der Partei; ausgefüllt, sobald der Spieler etwas angesagt hat. */
export const partyClass = (look: PartyStyle, party: Party | null, said: boolean): string => `pty ${look} ${party ?? 'offen'}${said ? ' said' : ''}`;

/**
 * Re oder Kontra am Namen: Kopf des farbigen Schilds oder rundes Siegel. Unbekannt: „?“.
 * `call`: höchste Absage („keine 90“, leer bei Re und Kontra) und, wenn beide Parteien angesagt haben, ihre Nummer davor.
 */
export function PartyMark({ look, party, said, call }: { look: PartyStyle; party: Party | null; said: boolean; call?: { text: string; order: string } }) {
  const extra = call ? [call.order, call.text].filter(Boolean).join('\u00a0') : '';
  const label = [party ? partyLabel(party) : 'Partei noch offen', call?.text, said && 'angesagt', call?.order && `${call.order} Ansage`].filter(Boolean).join(', ');
  return (
    <span className="party" role="img" aria-label={label} title={label}>
      <b>{party === 'kontra' && look === 'siegel' ? 'Ko' : party ? partyLabel(party) : '?'}</b>
      {extra && <small>{extra}</small>}
    </span>
  );
}
