import { type AnnouncementLevel, type BonnSpezial, type Card, type Contract, type HochzeitFinding, type Party, type Reservation, type RuleSet, type ScoreItem, type SoloKind, isTrump, schmeissGruende } from '@doppelkopf/engine';

export const SUIT_NAME = { kreuz: 'Kreuz', pik: 'Pik', herz: 'Herz', karo: 'Karo' } as const;
export const SUIT_SYMBOL = { kreuz: '♣', pik: '♠', herz: '♥', karo: '♦' } as const;

export const SOLO_LABEL: Record<SoloKind, string> = {
  normal: 'Solo (normale Trümpfe)',
  karo: 'Karo-Solo',
  herz: 'Herz-Solo',
  pik: 'Pik-Solo',
  kreuz: 'Kreuz-Solo',
  'rein-karo': 'Reines Karo-Solo',
  'rein-herz': 'Reines Herz-Solo',
  'rein-pik': 'Reines Pik-Solo',
  'rein-kreuz': 'Reines Kreuz-Solo',
  damen: 'Damensolo',
  buben: 'Bubensolo',
  'buben-damen': 'Buben-Damen-Solo',
  koehler: 'Köhler',
  fleischlos: 'Fleischloser',
  asse: 'Assesolo',
  zehnen: 'Zehnensolo',
  koenige: 'Königssolo',
  neunen: 'Neunensolo',
};

export function reservationLabel(r: Reservation): string {
  switch (r.type) {
    case 'gesund':
      return 'Gesund';
    case 'hochzeit':
      return r.finding && r.finding !== 'erster' ? `Hochzeit (${findingLabel(r.finding)})` : 'Hochzeit';
    case 'armut':
      return 'Armut';
    case 'schmeissen':
      return 'Schmeißen';
    case 'solo':
      return SOLO_LABEL[r.kind];
  }
}

/** Wie der Partner einer Hochzeit gefunden wird. */
const FINDING_LABEL: Record<HochzeitFinding, string> = {
  erster: 'erster fremder Stich',
  fehl: 'erster Fehlstich',
  trumpf: 'erster Trumpfstich',
};
const findingLabel = (f: HochzeitFinding | undefined): string => FINDING_LABEL[f ?? 'erster'];

export const partyLabel = (p: Party): string => (p === 're' ? 'Re' : 'Kontra');

export function announcementLabel(level: AnnouncementLevel, party: Party): string {
  switch (level) {
    case 're-kontra':
      return partyLabel(party);
    case 'keine90':
      return 'keine 90';
    case 'keine60':
      return 'keine 60';
    case 'keine30':
      return 'keine 30';
    case 'schwarz':
      return 'schwarz';
  }
}

export function contractLabel(c: Contract | null, name: (seat: number) => string): string {
  if (!c) return 'Vorbehaltsabfrage';
  switch (c.type) {
    case 'normal':
      return 'Normalspiel';
    case 'hochzeit':
      if (c.finding === null) return `Hochzeit von ${name(c.hochzeiter)}`;
      if (c.clarifiedAtTrick === null) return `Hochzeit von ${name(c.hochzeiter)} (${findingLabel(c.finding)})`;
      if (c.dissolved) return `Hochzeit von ${name(c.hochzeiter)} (aufgelöst)`;
      return c.partner === null
        ? `Hochzeit von ${name(c.hochzeiter)} (allein, ${findingLabel(c.finding)})`
        : `Hochzeit: ${name(c.hochzeiter)} mit ${name(c.partner)} (${findingLabel(c.finding)})`;
    case 'stille-hochzeit':
      return 'Normalspiel';
    case 'solo':
      return `${SOLO_LABEL[c.kind]} von ${name(c.soloist)}${c.pflicht ? ' (Pflicht)' : ''}`;
    case 'armut':
      return c.partner === null
        ? `Armut mit ${c.cardCount} von ${name(c.poor)}`
        : `Armut mit ${c.cardCount}: ${name(c.poor)} mit ${name(c.partner)}`;
    case 'geschmissen':
      return c.reason === 'schmeissen' ? `${name(c.seat)} hat geschmissen` : 'Armut nicht mitgenommen';
  }
}

/** „Bonn spezial“: wer seit der zweiten Pik Dame allein spielt. */
export const bonnLabel = (b: BonnSpezial, name: (seat: number) => string): string => {
  const who = name(b.seat);
  return `Bonn spezial: ${who} ${who === 'Du' ? 'spielst' : 'spielt'} seit Stich ${b.trick} mit der zweiten Pik Dame allein als Re.`;
};

/** Vertragsbezeichnung mit „dir“ statt „Du“, wo es grammatisch nötig ist. */
export const contractLabelDu: typeof contractLabel = (c, name) =>
  contractLabel(c, name).replace(/von Du(?!\p{L})/u, 'von dir').replace(/^Du hat /, 'Du hast ').replace(/mit Du(?!\p{L})/u, 'mit dir');

const ITEM_LABEL: Record<string, string> = {
  gewonnen: 'Gewonnen',
  bock: 'Bockspiel (doppelt)',
  unter90: 'Gegner unter 90',
  unter60: 'Gegner unter 60',
  unter30: 'Gegner unter 30',
  schwarz: 'Gegner schwarz',
  're-angesagt': 'Re angesagt',
  'kontra-angesagt': 'Kontra angesagt',
  'gegen-keine90': '90 gegen „keine 90“ erreicht',
  'gegen-keine60': '60 gegen „keine 60“ erreicht',
  'gegen-keine30': '30 gegen „keine 30“ erreicht',
  'gegen-schwarz': 'Stich gegen „schwarz“',
  'gegen-die-alten': 'Gegen die Kreuz Damen',
  doppelkopf: 'Doppelkopf',
  fuchs: 'Fuchs gefangen',
  karlchen: 'Karlchen',
  'karlchen-gefangen': 'Karlchen gefangen',
  'fuchs-am-schwanz': 'Fuchs am Schwanz (im letzten Stich gefangen)',
  're-verdoppelt': 'Re verdoppelt',
  'kontra-verdoppelt': 'Kontra verdoppelt',
};

export function itemLabel(it: ScoreItem): string {
  const m = /^(re|kontra)-(keine90|keine60|keine30|schwarz)$/.exec(it.key);
  let label = m ? `${partyLabel(m[1] as Party)} „${announcementLabel(m[2] as AnnouncementLevel, 're')}“ abgesagt` : (ITEM_LABEL[it.key] ?? it.key);
  if (it.trickNumber) label += ` (Stich ${it.trickNumber})`;
  return label;
}

/** Pflicht- oder Lustsolo; ohne die Regel „Pflichtsolo“ gibt es nichts zu unterscheiden. */
export const soloDuty = (rules: RuleSet, pflicht: boolean): string | null => (rules.pflichtsolo ? (pflicht ? 'Pflichtsolo' : 'Lustsolo') : null);

/** Warum man mit dieser Hand schmeißen darf, z. B. „5 Neunen und 7 Volle“. */
export function schmeissGrund(hand: readonly Card[], rules: RuleSet): string {
  const g = schmeissGruende(hand, rules);
  return [g.neunen && `${g.neunen} Neunen`, g.volle && `${g.volle} Volle`, g.nichtsUeberHerzBube && 'nichts über Herz Bube'].filter(Boolean).join(' und ');
}

/** Wie viele Trümpfe bei einer Armut wirklich auf der Hand sind, z. B. „3 Trümpfe“. */
export function armutGrund(hand: readonly Card[]): string {
  const n = hand.filter((c) => isTrump(c, 'karo')).length;
  return n === 1 ? '1 Trumpf' : `${n} Trümpfe`;
}

/**
 * Mit wie vielen Trümpfen die Armut angesagt ist, soweit es der Tisch wissen darf. Wird auf 3 Karten aufgefüllt,
 * verrät die Kartenzahl die Trümpfe nicht.
 */
export function armutMit(cardCount: number, rules: RuleSet): string {
  if (rules.armutFill && cardCount === 3) return 'mit höchstens 3 Trümpfen';
  return cardCount === 1 ? 'mit 1 Trumpf' : `mit ${cardCount} Trümpfen`;
}
