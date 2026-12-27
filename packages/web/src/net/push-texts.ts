import { CARD_GAMES, type CardGame } from './protocol';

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
      return { title: 'Doppelkopf: Nächste Runde', body: `${at} warten alle auf dein „Weiter“.`, tag };
    case 'vote':
      return { title: 'Doppelkopf: Abstimmung', body: `${at} wird über das Aufhören abgestimmt.`, tag };
    default:
      return { title: 'Doppelkopf: Du bist dran', body: `${at} wartet man auf deinen Zug.`, tag };
  }
}

/** Fertige Meldung, wie sie der Service Worker anzeigt; `url`: was ein Antippen öffnet. */
export interface PushNote {
  title: string;
  body: string;
  tag: string;
  code: string;
  url?: string;
}

/** Einladung an einen Tisch. Alles außer dem Kontonamen steht fest; der Link ist derselbe wie bei `tableLink`. */
export function inviteMessage(name: string, table: { code: string; way: 'server' | 'p2p'; game: CardGame | null }): PushNote {
  return {
    title: `${name} lädt dich ein`,
    body: `${table.game ? CARD_GAMES[table.game].name : 'Doppelkopf'}, Tisch ${table.code}. Öffnen und mitspielen.`,
    tag: `doppelkopf-${table.code}`,
    code: table.code,
    url: `./?tisch=${table.code}${table.way === 'p2p' ? '&weg=direkt' : ''}`,
  };
}

/** Hinweis an Geräte, auf denen das Konto noch angemeldet ist: Jemand möchte einen neuen Anmeldecode dafür. */
export const newCodeMessage = (): PushNote => ({
  title: 'Neuer Anmeldecode angefragt',
  body: 'Jemand möchte über den Stammtisch einen neuen Code für dein Spielerkonto. Warst du das nicht, öffne die App und lehne ab.',
  tag: 'doppelkopf-konto',
  code: 'KONTO',
});
