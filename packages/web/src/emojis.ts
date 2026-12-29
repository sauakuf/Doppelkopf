/** Schnell-Emojis am Online-Tisch: woraus man in den Einstellungen wählt und was im Menü steht. */

/** Alle erlaubten; was nicht hier steht, verwirft der Tisch. */
export const EMOJIS: readonly string[] = [
  '🙂', '😀', '😂', '😅', '😉', '😎', '😍', '😇',
  '🤔', '😮', '😬', '🙄', '😢', '😭', '😡', '😱',
  '😴', '🤯', '🤫', '🤷', '🙈', '🤡', '👻', '🤖',
  '👍', '👎', '👏', '👋', '🙏', '💪', '🤝', '🤞',
  '❤️', '🔥', '🎉', '🏆', '🍀', '🦊', '🐷', '👑',
  '☕', '🍺', '🍕', '🍿', '🐌', '⏰', '💣', '💩',
];

/** Ohne eigene Auswahl im Menü. */
export const DEFAULT_EMOJIS: readonly string[] = ['🙂', '👍', '👏', '😂', '😮', '🤔', '😬', '😡', '🙈', '🍀', '🔥', '😴', '☕'];

/** So viele passen höchstens ins Menü (vier Reihen). */
export const EMOJI_MAX = 16;

/** Gespeicherte Auswahl prüfen: nur erlaubte, jedes einmal, höchstens `EMOJI_MAX`; bleibt nichts übrig, gilt der Standard. */
export function cleanEmojis(raw: unknown): readonly string[] {
  const ok = Array.isArray(raw) ? [...new Set(raw)].filter((e) => EMOJIS.includes(e)).slice(0, EMOJI_MAX) : [];
  return ok.length ? ok : DEFAULT_EMOJIS;
}

/** Ein Emoji an- oder abwählen: Neue kommen ans Ende; das letzte bleibt, und über `EMOJI_MAX` geht es nicht. */
export function toggleEmoji(chosen: readonly string[], e: string): readonly string[] {
  if (chosen.includes(e)) return chosen.length > 1 ? chosen.filter((x) => x !== e) : chosen;
  return chosen.length < EMOJI_MAX ? [...chosen, e] : chosen;
}
