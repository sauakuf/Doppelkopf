/** Regeln und Datenform für einen neuen Anmeldecode über den Stammtisch, für App und Server (server/neuer-code.ts). */

/** So viele Tage vergehen mindestens von der Anfrage bis zum neuen Code. */
export const CODE_WAIT_DAYS = 3;
/** So viele Tage muss ein Mitglied dabei sein, um zustimmen zu dürfen. */
export const CODE_MEMBER_DAYS = 7;

/** So viele Stimmen braucht es: mehr als die Hälfte der Stimmberechtigten, mindestens zwei. */
export const codeVotes = (voters: number): number => Math.max(2, Math.floor(voters / 2) + 1);

/** Nur für das anfragende Gerät: `ticket` holt den neuen Code ab, `number` nennt man den Mitgliedern. */
export interface CodeTicket {
  ticket: string;
  number: string;
}

export interface CodeStatus {
  /** `abgelehnt`: von einem Gerät, auf dem das Konto noch angemeldet ist. */
  state: 'offen' | 'abgelehnt' | 'vorbei';
  votes: number;
  needed: number;
  /** Frühester Zeitpunkt für den neuen Code. */
  readyAt: number;
  ready: boolean;
}

/** Hinweis für Geräte, auf denen das Konto noch angemeldet ist. */
export interface CodeWarning {
  t: number;
  group: string;
}

/** Offene Anfrage in der Mitgliederliste. */
export interface LostCode {
  /** Konten, die zugestimmt haben. */
  votes: string[];
  needed: number;
  /** Darf ich zustimmen? */
  may: boolean;
}
