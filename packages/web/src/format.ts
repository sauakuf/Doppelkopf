/** Zahlen und Daten zur Anzeige: deutsches Komma, echtes Minuszeichen. */

/** Anteil a von b in Prozent, „–“ ohne Grundlage. */
export const percent = (a: number, b: number): string => (b ? `${Math.round((a / b) * 100)} %` : '–');

/** Zahl mit höchstens (oder genau) so vielen Nachkommastellen. */
export const decimal = (n: number, digits = 1, exact = false): string => n.toLocaleString('de-DE', { minimumFractionDigits: exact ? digits : 0, maximumFractionDigits: digits });

/** Zahl mit Vorzeichen, z. B. „+3“, „−1,5“ oder „0“; `show` formatiert den Betrag. */
export const signed = (n: number, show: (n: number) => string = String): string => (n > 0 ? '+' : n < 0 ? '−' : '') + show(Math.abs(n));

/** Datum kurz, z. B. „03.12.26“. */
export const shortDate = (iso: string): string => new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });

/** Datum und Uhrzeit kurz. */
export const shortDateTime = (iso: string): string => new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
