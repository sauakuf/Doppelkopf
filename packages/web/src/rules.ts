import {
  DDV_RULES,
  PLAYER_COUNT_RANGE,
  DEFAULT_RULES,
  type PflichtsoloMode,
  type RuleSet,
  SCHWEIN_LEVELS,
  SOLO_KINDS,
  type SchweinLevel,
  type SoloKind,
  type SpecialKey,
  type SpecialScope,
  resolveTableSettings,
  validateTableSettings,
} from '@doppelkopf/engine';
import { SOLO_LABEL } from './labels';

/** Vorlagen für die Regeln einer Runde. */
export interface RulePreset {
  id: string;
  name: string;
  text: string;
  rules: RuleSet;
}

export const PRESETS: readonly RulePreset[] = [
  {
    id: 'haus',
    name: 'Hausregeln',
    text: 'Verbreitete Runde: Schweine bis Wildsau, zweite Dulle sticht die erste, alle Sonderpunkte, viele Soli, Pflichtsolo (sonst Strafpunkte).',
    rules: { ...structuredClone(DEFAULT_RULES), pflichtsolo: true },
  },
  {
    id: 'einsteiger',
    name: 'Einsteiger',
    text: 'Weniger Sonderregeln: keine Schweine, kein Schmeißen, nur die üblichen Soli, kein Pflichtsolo.',
    rules: {
      ...structuredClone(DEFAULT_RULES),
      maxSchwein: null,
      armut4: false,
      schmeissenVolle: false,
      schmeissenNeunen: false,
      soli: { ...DDV_RULES.soli },
      pflichtsolo: false,
    },
  },
  {
    id: 'ddv',
    name: 'Turnier (DDV)',
    text: 'Offizielle Turnierregeln des Deutschen Doppelkopf-Verbands: keine Schweine, Dullen gleichrangig, Pflichtsolo mit Vorführung.',
    rules: structuredClone(DDV_RULES),
  },
];

/** Welche Vorlage passt genau zu diesen Regeln? */
export function presetOf(rules: RuleSet): string | null {
  const key = rulesKey(rules);
  return PRESETS.find((p) => rulesKey(p.rules) === key)?.id ?? null;
}

/**
 * Vergleichsschlüssel für Regeln. Was nur den Tisch betrifft (wer Gewinnchance und Tipps sieht, Zeitlimit,
 * Herkunft aus einem eigenen Regelset), gehört nicht dazu.
 */
export function rulesKey(rules: RuleSet): string {
  return JSON.stringify(normalize({ ...rules, winChancePlayers: [], tipsPlayers: [], moveTimeSec: 0, customSet: undefined }));
}

/** Genitiv eines Namens: „Peters“, aber „Klaus’“. */
export const genitive = (name: string) => (/[sßxz]$/i.test(name) ? `${name}’` : `${name}s`);

/** Feste Reihenfolge der Schlüssel, damit der Vergleich nicht an der Reihenfolge hängt. */
function normalize(r: RuleSet): RuleSet {
  return withRevoke(resolveTableSettings({ rules: r }).rules, !!r.revoke, r.revokePenalty);
}

/** „Falsch bedienen erlaubt“ setzen. Aus (der Normalfall) steht gar nicht erst in den Regeln, damit Vorlagen gleich bleiben. */
export function withRevoke(r: RuleSet, on: boolean, penalty: RuleSet['revokePenalty'] = r.revokePenalty): RuleSet {
  const { revoke: _r, revokePenalty: _p, ...rest } = r;
  return on ? { ...rest, revoke: true, ...(penalty && penalty !== 'verloren' && penalty in REVOKE_PENALTY_LABEL ? { revokePenalty: penalty } : {}) } : rest;
}

/** „Revanche erlaubt“ setzen. Aus steht nicht in den Regeln, siehe `withRevoke`. */
export function withRematch(r: RuleSet, on: boolean): RuleSet {
  const { rematch: _, ...rest } = r;
  return on ? { ...rest, rematch: true } : rest;
}

/** „Bonn spezial“ setzen. Aus steht nicht in den Regeln, siehe `withRevoke`. */
export function withBonnSpezial(r: RuleSet, on: boolean): RuleSet {
  const { bonnSpezial: _, ...rest } = r;
  return on ? { ...rest, bonnSpezial: true } : rest;
}

/** „Ansagefristen bei Hochzeit ab dem ersten Stich verschieben“ setzen. Aus steht nicht in den Regeln, siehe `withRevoke`. */
export function withHochzeitShift(r: RuleSet, on: boolean): RuleSet {
  const { hochzeitShiftsFromFirst: _, ...rest } = r;
  return on ? { ...rest, hochzeitShiftsFromFirst: true } : rest;
}

/** Prüft die Regeln; Fehlerliste, leer wenn gültig. */
export function ruleErrors(rules: RuleSet): string[] {
  const errors = validateTableSettings(resolveTableSettings({ playerCount: 1, rounds: 4, rules }));
  const levels = rules.maxSchwein ? SCHWEIN_LEVELS.slice(0, SCHWEIN_LEVELS.indexOf(rules.maxSchwein) + 1) : [];
  if (!rules.withNines && levels.some((l) => rules.schweinRanks[l] === '9')) errors.push('Ohne Neunen gibt es kein Schwein aus Karo 9');
  return errors;
}

/** Gespeicherte Regeln reparieren: Unbekanntes und Fehlendes durch Hausregeln ersetzen. */
export function sanitizeRules(raw: unknown): RuleSet {
  const base = PRESETS[0]!.rules;
  if (!raw || typeof raw !== 'object') return structuredClone(base);
  const r = raw as Partial<RuleSet>;
  const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
  const scopes: SpecialScope[] = ['aus', 'ohne-soli', 'alle'];
  const out: RuleSet = {
    ...structuredClone(base),
    announcementsDouble: bool(r.announcementsDouble, base.announcementsDouble),
    onePointPerAnnouncement: bool(r.onePointPerAnnouncement, base.onePointPerAnnouncement),
    withNines: bool(r.withNines, base.withNines),
    secondDulleBeatsFirst: bool(r.secondDulleBeatsFirst, base.secondDulleBeatsFirst),
    dulleExceptLastTrick: bool(r.dulleExceptLastTrick, base.dulleExceptLastTrick),
    maxSchwein: r.maxSchwein === null || SCHWEIN_LEVELS.includes(r.maxSchwein as SchweinLevel) ? (r.maxSchwein as SchweinLevel | null) : base.maxSchwein,
    schweineStacked: bool(r.schweineStacked, base.schweineStacked),
    hochzeit: bool(r.hochzeit, base.hochzeit),
    armut3: bool(r.armut3, base.armut3),
    armut4: bool(r.armut4, base.armut4),
    armutFill: bool(r.armutFill, base.armutFill),
    armutShowTrumpBack: bool(r.armutShowTrumpBack, base.armutShowTrumpBack),
    undoAllowed: bool(r.undoAllowed, base.undoAllowed),
    bock: bool(r.bock, base.bock),
    moveTimeSec: [0, 30, 60, 120].includes(r.moveTimeSec as number) ? (r.moveTimeSec as number) : base.moveTimeSec,
    schmeissenVolle: bool(r.schmeissenVolle, base.schmeissenVolle),
    schmeissenNeunen: bool(r.schmeissenNeunen, base.schmeissenNeunen),
    schmeissenNichtsUeberHerzBube: bool(r.schmeissenNichtsUeberHerzBube, base.schmeissenNichtsUeberHerzBube),
    pflichtsolo: bool(r.pflichtsolo, base.pflichtsolo),
    pflichtsoloMode: (['strafpunkte', 'angehaengt', 'vorfuehrung'] as PflichtsoloMode[]).includes(r.pflichtsoloMode as PflichtsoloMode)
      ? (r.pflichtsoloMode as PflichtsoloMode)
      : base.pflichtsoloMode,
    pflichtsoloPenaltyPerRound:
      Number.isInteger(r.pflichtsoloPenaltyPerRound) && r.pflichtsoloPenaltyPerRound! >= 0 && r.pflichtsoloPenaltyPerRound! <= 10
        ? r.pflichtsoloPenaltyPerRound!
        : base.pflichtsoloPenaltyPerRound,
    showLiveEyes: bool(r.showLiveEyes, base.showLiveEyes),
    showTrickCount: bool(r.showTrickCount, base.showTrickCount),
    winChancePlayers: Array.isArray(r.winChancePlayers) ? [...new Set(r.winChancePlayers.filter((x) => Number.isInteger(x) && x >= 0 && x < PLAYER_COUNT_RANGE.max))].sort() : [],
    ...(Number.isInteger(r.customSet) && r.customSet! > 0 && r.customSet! < 10000 ? { customSet: r.customSet } : {}),
    tipsPlayers: Array.isArray(r.tipsPlayers) ? [...new Set(r.tipsPlayers.filter((x) => Number.isInteger(x) && x >= 0 && x < PLAYER_COUNT_RANGE.max))].sort() : [],
  };
  if (r.revoke === true) {
    out.revoke = true;
    if (r.revokePenalty && r.revokePenalty !== 'verloren' && r.revokePenalty in REVOKE_PENALTY_LABEL) out.revokePenalty = r.revokePenalty;
  }
  if (r.rematch === true) out.rematch = true;
  if (r.bonnSpezial === true) out.bonnSpezial = true;
  if (r.hochzeitShiftsFromFirst === true) out.hochzeitShiftsFromFirst = true;
  for (const k of SOLO_KINDS) out.soli[k] = bool(r.soli?.[k], base.soli[k]);
  for (const k of Object.keys(base.specials) as SpecialKey[]) {
    const v = r.specials?.[k];
    out.specials[k] = scopes.includes(v as SpecialScope) ? (v as SpecialScope) : base.specials[k];
  }
  for (const l of SCHWEIN_LEVELS) {
    const v = r.schweinRanks?.[l];
    out.schweinRanks[l] = (['A', '10', 'K', '9'] as const).includes(v as 'A') ? v! : base.schweinRanks[l];
  }
  return out;
}

export const SCHWEIN_LABEL: Record<SchweinLevel, string> = {
  schwein: 'Schwein',
  superschwein: 'Superschwein',
  hyperschwein: 'Hyperschwein',
  wildsau: 'Wildsau',
};

export const SPECIAL_LABEL: Record<SpecialKey, string> = {
  doppelkopf: 'Doppelkopf (Stich mit mindestens 40 Punkten)',
  fuchsGefangen: 'Fuchs gefangen',
  karlchen: 'Karlchen (Kreuz Bube macht den letzten Stich)',
  karlchenGefangen: 'Karlchen gefangen',
  fuchsAmSchwanz: 'Fuchs am Schwanz (Fuchs im letzten Stich gefangen: 2 Punkte)',
};

export const SCOPE_LABEL: Record<SpecialScope, string> = { aus: 'aus', 'ohne-soli': 'nicht im Solo', alle: 'immer' };

export const PFLICHT_LABEL: Record<'aus' | PflichtsoloMode, string> = {
  aus: 'aus',
  strafpunkte: 'an, sonst Strafpunkte am Ende',
  angehaengt: 'an, fehlende Soli werden angehängt',
  vorfuehrung: 'an, sonst Vorführung in den letzten Runden',
};

export const REVOKE_PENALTY_LABEL: Record<NonNullable<RuleSet['revokePenalty']>, string> = {
  verloren: 'Spielwert wie verloren plus 1, mal 3; Runde endet',
  fest: '−3, die anderen je +1; Runde endet',
  'fest-weiter': '−3, die anderen je +1; Runde geht weiter',
  ddv: 'wie im Turnier: −12 und −3 je Absage; Runde endet',
};

/** Kurzfassung der Regeln für die Seitenleiste. */
export function rulesSummary(r: RuleSet): string[] {
  const soli = SOLO_KINDS.filter((k) => r.soli[k]);
  const specials = (Object.keys(r.specials) as SpecialKey[]).filter((k) => r.specials[k] !== 'aus');
  const schmeissen = [r.schmeissenVolle && '7 Volle', r.schmeissenNeunen && '5 Neunen', r.schmeissenNichtsUeberHerzBube && 'nichts über Herz Bube'].filter(Boolean);
  return [
    r.withNines ? 'Mit Neunen (12 Karten)' : 'Ohne Neunen (10 Karten)',
    ...(r.bock ? ['Bockrunden nach verlorenem Solo, 120:120 oder Re und Kontra'] : []),
    ...(r.revoke ? [`Falsch bedienen erlaubt. Strafe: ${REVOKE_PENALTY_LABEL[r.revokePenalty ?? 'verloren']}`] : []),
    ...(r.bonnSpezial ? ['Bonn spezial: Macht die zweite Pik Dame einen Stich, spielt sie allein gegen alle, auch im Solo'] : []),
    ...(r.rematch ? ['Revanche erlaubt: dieselben Karten noch einmal, jeder mit dem Blatt seines rechten Nachbarn'] : []),
    ...(r.moveTimeSec ? [`Zeitlimit: ${r.moveTimeSec} s je Zug, danach zieht der Computer`] : []),
    r.secondDulleBeatsFirst ? `Zweite Dulle sticht die erste${r.dulleExceptLastTrick ? ', außer im letzten Stich' : ''}` : 'Erste Dulle sticht die zweite',
    r.maxSchwein ? `Schweine bis ${SCHWEIN_LABEL[r.maxSchwein]}` : 'Ohne Schweine',
    r.announcementsDouble ? 'Ansagen verdoppeln' : `Re/Kontra je ${r.onePointPerAnnouncement ? '1 Punkt' : '2 Punkte'}`,
    ...(r.hochzeit && r.hochzeitShiftsFromFirst ? ['Hochzeit: Jeder Findungsstich verschiebt die Ansagen, auch der erste'] : []),
    specials.length ? `Sonderpunkte: ${specials.map((k) => SPECIAL_LABEL[k].replace(/ \(.*\)/, '')).join(', ')}` : 'Keine Sonderpunkte',
    `Vorbehalte: ${[r.hochzeit && 'Hochzeit', (r.armut3 || r.armut4) && `Armut${r.armutShowTrumpBack ? ' (Trumpf-Rückgabe sichtbar)' : ''}`, schmeissen.length && `Schmeißen (${schmeissen.join(', ')})`].filter(Boolean).join(', ') || 'keine'}`,
    soli.length ? `Soli: ${soli.map((k: SoloKind) => SOLO_LABEL[k]).join(', ')}` : 'Keine Soli',
    `Pflichtsolo: ${r.pflichtsolo ? PFLICHT_LABEL[r.pflichtsoloMode] : 'aus'}`,
    `Anzeige: ${[r.showTrickCount !== false && 'Stichzahl', r.showLiveEyes && 'gesammelte Punkte'].filter(Boolean).join(', ') || 'nur der Stich'}`,
  ];
}
