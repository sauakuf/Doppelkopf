/** Anlässe für eine Benachrichtigung: am Zug, Spiel beginnt, „Weiter“ fehlt, Abstimmung fehlt. */
export type PushKind = 'turn' | 'start' | 'ready' | 'vote';

export const PUSH_KINDS: readonly PushKind[] = ['turn', 'start', 'ready', 'vote'];

/** Die Texte der Meldungen (für Web Push vom Server und für Meldungen der App selbst). `code`: Spielcode. */
export function pushMessage(kind: PushKind, code: string): { title: string; body: string; tag: string } {
  const tag = `doppelkopf-${code}`;
  const at = code ? `Am Tisch ${code}` : 'Am Tisch';
  switch (kind) {
    case 'start':
      return { title: 'Doppelkopf: Es geht los', body: `${code ? `Das Spiel am Tisch ${code}` : 'Das Spiel'} hat begonnen.`, tag };
    case 'ready':
      return { title: 'Doppelkopf: Nächstes Spiel', body: `${at} warten alle auf dein „Weiter“.`, tag };
    case 'vote':
      return { title: 'Doppelkopf: Abstimmung', body: `${at} wird über das Aufhören abgestimmt.`, tag };
    default:
      return { title: 'Doppelkopf: Du bist dran', body: `${at} wartet man auf deinen Zug.`, tag };
  }
}
