/** Zuletzt im Online-Warteraum gewählte Stärke der Computer, je Spiel (die Spiele ohne eigene gespeicherte Online-Einstellungen). */
import { readJson, writeJson } from './storage';

const KEY = 'doppelkopf.onlineLevel.v1';
type Game = 'doppelkopf' | 'skat' | 'schafkopf';

const read = (): Partial<Record<Game, unknown>> => {
  const r = readJson<Partial<Record<Game, unknown>>>(KEY);
  return r && typeof r === 'object' ? r : {};
};

/** Ohne (gültige) frühere Wahl: `mittel`. */
export function onlineLevel<L extends string>(game: Game, allowed: readonly L[]): L | 'mittel' {
  const l = read()[game];
  return allowed.includes(l as L) ? (l as L) : 'mittel';
}

export const rememberOnlineLevel = (game: Game, level: string): void => writeJson(KEY, { ...read(), [game]: level });
