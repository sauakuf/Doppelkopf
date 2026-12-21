import type { BotLevel } from '@doppelkopf/engine';
import type { SkatBotLevel } from '@doppelkopf/skat-engine';
import { LEVEL_LABEL } from './components/Setup';
import { SKAT_LEVEL_LABEL } from './games/skat/SkatSetup';

/**
 * Ranglisten speichern Computer als „Computer (mittel)“ mit dem internen Namen der Stufe. Angezeigt wird der
 * heutige Name, z. B. „Computer (Fortgeschritten)“ bei Doppelkopf und „Computer (Könner)“ bei Skat.
 */
export function computerLabel(name: string, game: 'doppelkopf' | 'skat' = 'doppelkopf'): string {
  return name.replace(/^Computer \((\w+\+?)\)$/, (m: string, lv: string) => {
    const table: Record<string, string> = game === 'skat' ? (SKAT_LEVEL_LABEL as Record<SkatBotLevel, string>) : (LEVEL_LABEL as Record<BotLevel, string>);
    return lv in table ? `Computer (${table[lv]})` : m;
  });
}
