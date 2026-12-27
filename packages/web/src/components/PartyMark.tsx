import type { Party } from '@doppelkopf/engine';
import { partyLabel } from '../labels';
import type { PartyStyle } from '../prefs';

/** Klassen für das Namensschild: Farbe der Partei; ausgefüllt, sobald der Spieler etwas angesagt hat. */
export const partyClass = (look: PartyStyle, party: Party | null, said: boolean): string => `pty ${look} ${party ?? 'offen'}${said ? ' said' : ''}`;

/**
 * Re oder Kontra am Namen: Kopf des farbigen Schilds oder rundes Siegel. Erscheint erst, wenn die Partei klar ist.
 * `call`: höchste Absage („keine 90“, leer bei Re und Kontra) und, wenn beide Parteien angesagt haben, ihre Nummer davor.
 * `showCall`: Beim Siegel steht auch eine bloße Ansage noch einmal klein daran („Re“, „Kontra“), wie sonst nur eine Absage.
 */
export function PartyMark({ look, party, said, call, showCall = false }: { look: PartyStyle; party: Party; said: boolean; call?: { text: string; order: string }; showCall?: boolean }) {
  const text = call?.text || (showCall && said && look === 'siegel' ? partyLabel(party) : '');
  const extra = [call?.order, text].filter(Boolean).join('\u00a0');
  const label = [partyLabel(party), call?.text, said && 'angesagt', call?.order && `${call.order} Ansage`].filter(Boolean).join(', ');
  return (
    <span className="party" role="img" aria-label={label} title={label}>
      <b>{party === 'kontra' && look === 'siegel' ? 'Ko' : partyLabel(party)}</b>
      {extra && <small>{extra}</small>}
    </span>
  );
}
