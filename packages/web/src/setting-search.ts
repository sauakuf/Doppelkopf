/**
 * Suche in den Einstellungen: erst genaue Treffer, sonst (bei Tippfehlern) das Ähnlichste.
 */

/** Für die Suche: klein, ohne Umlaute und Satzzeichen. */
export const norm = (t: string) =>
  t
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ');

const wordsOf = (t: string) => norm(t).split(/\s+/).filter(Boolean);

/** So viele Tippfehler sind je Wortlänge erlaubt. Bei ein, zwei Buchstaben wäre alles ähnlich. */
const allowedTypos = (length: number) => (length < 3 ? 0 : length < 6 ? 1 : length < 9 ? 2 : 3);

/**
 * Tippfehler zwischen Suchwort und Wort: fehlende, überzählige, falsche und vertauschte Buchstaben zählen je 1.
 * Ab fünf Buchstaben genügt der Wortanfang („schrfit“ passt zu „schriftgroesse“).
 */
export function typos(query: string, word: string): number {
  let before: number[] = [];
  let prev = Array.from({ length: word.length + 1 }, (_, j) => j);
  for (let i = 1; i <= query.length; i++) {
    const row = [i];
    for (let j = 1; j <= word.length; j++) {
      const same = query[i - 1] === word[j - 1];
      row[j] = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (same ? 0 : 1));
      if (i > 1 && j > 1 && query[i - 1] === word[j - 2] && query[i - 2] === word[j - 1]) row[j] = Math.min(row[j]!, before[j - 2]! + 1);
    }
    before = prev;
    prev = row;
  }
  return query.length >= 5 ? Math.min(...prev) : prev[word.length]!;
}

/** Tippfehler der ganzen Suche gegenüber einem Text: 0 = jedes Wort kommt genau so vor, Infinity = passt nicht. */
export function distance(text: string, query: string): number {
  const words = wordsOf(query);
  if (words.length === 0) return Infinity;
  const hay = norm(text);
  const hayWords = wordsOf(text);
  let sum = 0;
  for (const w of words) {
    if (hay.includes(w)) continue;
    const best = Math.min(...hayWords.map((h) => typos(w, h)));
    if (best > allowedTypos(w.length)) return Infinity;
    sum += best;
  }
  return sum;
}

/** Welche Texte zeigt die Suche? Alle genauen Treffer; gibt es keine, die mit den wenigsten Tippfehlern (`similar`). */
export function search(texts: readonly string[], query: string): { hits: boolean[]; similar: boolean } {
  const d = texts.map((t) => distance(t, query));
  const best = Math.min(...d);
  return { hits: d.map((x) => x === best && x < Infinity), similar: best > 0 && best < Infinity };
}
