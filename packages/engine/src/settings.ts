import { DEFAULT_RULES, type RuleSet } from './types.js';

/** Anzeigeoptionen, die das Frontend auswertet. Die Spiellogik selbst ignoriert sie. */
export interface DisplayOptions {
  /** Punkte der aktuellen Runde anzeigen. */
  showRoundPoints: boolean;
  /** Die aktuell höchste Karte im Stich mit einem Rahmen hervorheben. */
  highlightHighestCard: boolean;
  /** Bisher erreichte Spielpunkte anzeigen. */
  showGamePoints: boolean;
}

/** Einstellungen, die beim Start eines Tisches (Servers) gewählt werden. */
export interface TableSettings {
  /** Anzahl Spieler am Tisch, 1–7. Bei 1–3 füllen Computergegner auf, ab 5 setzt reihum der Geber aus. */
  playerCount: number;
  /** Anzahl Runden, 4–32. Eine Runde = jeder hat einmal gegeben. */
  rounds: number;
  rules: RuleSet;
  display: DisplayOptions;
}

export const PLAYER_COUNT_RANGE = { min: 1, max: 7 } as const;
export const ROUNDS_RANGE = { min: 4, max: 32 } as const;

export const DEFAULT_TABLE_SETTINGS: TableSettings = {
  playerCount: 4,
  rounds: 16,
  rules: DEFAULT_RULES,
  display: { showRoundPoints: false, highlightHighestCard: true, showGamePoints: true },
};

export interface PartialTableSettings {
  /** Teilweise Regeln; `soli` und `schweinRanks` werden ebenfalls zusammengeführt. */
  playerCount?: number;
  rounds?: number;
  rules?: Partial<Omit<RuleSet, 'soli' | 'schweinRanks' | 'specials'>> & {
    specials?: Partial<RuleSet['specials']>;
    soli?: Partial<RuleSet['soli']>;
    schweinRanks?: Partial<RuleSet['schweinRanks']>;
  };
  display?: Partial<DisplayOptions>;
}

/** Ergänzt fehlende Werte mit den Standardwerten. */
export function resolveTableSettings(partial: PartialTableSettings = {}): TableSettings {
  const d = DEFAULT_TABLE_SETTINGS;
  return {
    playerCount: partial.playerCount ?? d.playerCount,
    rounds: partial.rounds ?? d.rounds,
    rules: {
      ...d.rules,
      ...partial.rules,
      soli: { ...d.rules.soli, ...partial.rules?.soli },
      schweinRanks: { ...d.rules.schweinRanks, ...partial.rules?.schweinRanks },
      specials: { ...d.rules.specials, ...partial.rules?.specials },
    },
    display: { ...d.display, ...partial.display },
  };
}

/** Liefert eine Liste von Fehlern; leer, wenn die Einstellungen gültig sind. */
export function validateTableSettings(s: TableSettings): string[] {
  const errors: string[] = [];
  const inRange = (v: number, r: { min: number; max: number }) => Number.isInteger(v) && v >= r.min && v <= r.max;
  if (!inRange(s.playerCount, PLAYER_COUNT_RANGE)) errors.push('Spieleranzahl muss zwischen 1 und 7 liegen');
  if (!inRange(s.rounds, ROUNDS_RANGE)) errors.push('Rundenanzahl muss zwischen 4 und 32 liegen');
  if (s.rules.dulleExceptLastTrick && !s.rules.secondDulleBeatsFirst) {
    errors.push('"Außer im letzten Stich" setzt "zweite Dulle sticht die erste" voraus');
  }
  if (!Number.isInteger(s.rules.pflichtsoloPenaltyPerRound) || s.rules.pflichtsoloPenaltyPerRound < 0) {
    errors.push('Strafpunkte müssen eine ganze Zahl ab 0 sein');
  }
  if (!Object.values(s.rules.soli).some(Boolean) && s.rules.pflichtsolo) {
    errors.push('Pflichtsolo braucht mindestens ein erlaubtes Solo');
  }
  const ranks = Object.values(s.rules.schweinRanks);
  if (new Set(ranks).size !== ranks.length) errors.push('Jede Schwein-Stufe braucht einen anderen Karo-Wert');
  return errors;
}
