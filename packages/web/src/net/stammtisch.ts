/**
 * Stammtisch: der feste Tisch einer Gruppe. Er läuft auf dem Server unter dem Gruppencode, öffnet sich von selbst, sobald
 * jemand hineingeht, und kehrt nach jeder Runde in den Warteraum zurück. Spiel und Hausregeln gehören zum Tisch und
 * ändern sich nur per Abstimmung der anwesenden Mitglieder. Gespeichert wird alles bei der Gruppe (server/stammtisch.ts).
 */
import { type KasseSetup, cleanKasse } from '../stammtisch-kasse';
import type { StartSetup } from './room';
import { CARD_GAMES, type CardGame, type StammtischProposal, type StammtischView, type TableGame, type TableSetup, type TableSwitch } from './protocol';

/** Was die Gruppe gespeichert hat. */
export interface StammtischInfo {
  /** Gruppe. */
  id: string;
  name: string;
  /** Das Spiel, das am Tisch gerade gilt. */
  game: TableGame;
  /** Hausregeln je Spiel; fehlt ein Spiel, gelten dessen Standardregeln. */
  setups: Partial<Record<TableGame, TableSetup>>;
  /** Mitglieder der Gruppe. */
  members: number;
  /** Geschlossen: niemand Neues, auch nicht mit Code oder Link. */
  closed?: boolean;
  /** Schalter, die an sind. */
  switches?: TableSwitch[];
}

export const CLOSED_TEXT = 'Dieser Stammtisch ist geschlossen. Zurzeit kommen nur Mitglieder herein.';

export const TABLE_GAMES: readonly TableGame[] = ['doppelkopf', ...(Object.keys(CARD_GAMES) as CardGame[])];
const TABLE_SWITCHES: readonly TableSwitch[] = ['free'];
export const tableSwitch = (x: unknown): TableSwitch | null => (TABLE_SWITCHES.includes(x as TableSwitch) ? (x as TableSwitch) : null);
export const tableGame = (x: unknown): TableGame | null => (TABLE_GAMES.includes(x as TableGame) ? (x as TableGame) : null);
export const tableGameName = (g: TableGame): string => (g === 'doppelkopf' ? 'Doppelkopf' : CARD_GAMES[g].name);
/** Bei Schwimmen und Dog gibt es keine Punkte, nur Siege: Jede Partie zählt einzeln. */
export const hasPoints = (g: TableGame): boolean => g !== 'schwimmen' && g !== 'dog';
/** Das Spiel, wie es Raum und Tisch führen (Doppelkopf ohne Angabe). */
export const toCardGame = (g: TableGame): CardGame | undefined => (g === 'doppelkopf' ? undefined : g);

const num = (x: unknown): number | undefined => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
const text = (x: unknown): string | undefined => (typeof x === 'string' ? x.slice(0, 40) : undefined);
const nameList = (x: unknown): string[] => (Array.isArray(x) ? x.filter((n): n is string => typeof n === 'string').map((n) => n.slice(0, 24)).slice(0, 10) : []);

/** So groß dürfen die Einstellungen eines Spiels höchstens sein. */
const SETUP_MAX = 6000;

/** Einstellungen aus einer Nachricht; ob die Regeln zum Spiel passen, prüft das Spiel selbst beim Start. */
export function cleanSetup(raw: unknown): TableSetup | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const out: TableSetup = {
    rounds: num(r.rounds) ?? 4,
    level: text(r.level) ?? 'mittel',
    ...(num(r.seats) === undefined ? {} : { seats: num(r.seats)! }),
    ...(text(r.style) ? { style: text(r.style)! } : {}),
    ...(num(r.moveTime) ? { moveTime: num(r.moveTime)! } : {}),
    ...(text(r.variant) ? { variant: text(r.variant)! } : {}),
    ...(r.rules && typeof r.rules === 'object' ? { rules: r.rules } : {}),
    ...(text(r.rulesName) ? { rulesName: text(r.rulesName)! } : {}),
    tips: nameList(r.tips),
    winChance: nameList(r.winChance),
  };
  return JSON.stringify(out).length <= SETUP_MAX ? out : null;
}

/** Standard, solange die Gruppe für ein Spiel nichts eingestellt hat. */
export const defaultSetup = (game: TableGame): TableSetup => ({ rounds: game === 'bauernskat' || game === 'maumau' ? 10 : game === 'romme' ? 5 : 4, level: 'mittel', tips: [], winChance: [] });

/** Startnachricht aus den Hausregeln: Namen werden zu Teilnehmer-Nummern. */
export function startOf(setup: TableSetup | undefined, game: TableGame, names: readonly string[]): StartSetup {
  const s = setup ?? defaultSetup(game);
  const indexes = (list: readonly string[]) => names.flatMap((n, i) => (list.includes(n) ? [i] : []));
  return {
    rounds: s.rounds,
    seats: s.seats,
    level: s.level as StartSetup['level'],
    style: (s.style ?? 'normal') as StartSetup['style'],
    moveTime: s.moveTime ?? 0,
    rules: s.rules,
    variant: s.variant,
    winChance: indexes(s.winChance),
    // Bei Doppelkopf bekommt Tipps, wer genannt ist; bei den anderen Spielen heißt ein Eintrag „für alle“.
    tips: game === 'doppelkopf' ? indexes(s.tips) : s.tips.length ? [0] : [],
  };
}

/** Warum das Spiel mit so vielen Menschen nicht losgehen kann (null: es kann). */
export function startProblem(game: TableGame, humans: number, setup?: TableSetup): string | null {
  if (game === 'bauernskat' && humans !== 2) return 'Bauernskat spielt man genau zu zweit.';
  if (humans < 2 && (game === 'maumau' || game === 'stiche' || game === 'schwimmen' || game === 'romme' || game === 'dog')) return 'Dafür müssen mindestens zwei am Tisch sitzen.';
  const max = game === 'skat' ? ((setup?.variant ?? 'normal') === 'normal' ? 4 : 5) : game === 'doppelkopf' ? 7 : CARD_GAMES[game].maxPlayers;
  return humans > max ? `Bei diesen Einstellungen können höchstens ${max} mitspielen.` : null;
}

/** Ein Platz im Raum, soweit die Abstimmung ihn braucht. */
interface Voter {
  name: string;
  link: unknown;
  account?: string;
  /** Mitglied der Gruppe (vom Server geprüft). */
  member?: boolean;
}

/** Spiel, Hausregeln und die laufende Abstimmung am Stammtisch. */
export class Stammtisch {
  private proposal: { by: Voter; game: TableGame; setup: TableSetup | null; kasse?: KasseSetup; turnOn?: TableSwitch; yes: Set<Voter> } | null = null;

  constructor(
    public info: StammtischInfo,
    private io: {
      /** Beschlossen: bei der Gruppe speichern (`account`: Anmeldecode dessen, der es vorgeschlagen hat). */
      save(game: TableGame, setup: TableSetup | null, account: string): void;
      /** Beschlossen: Regeln der Stammtischkasse speichern. */
      saveKasse(kasse: KasseSetup, account: string): void;
      /** Gehört dieser Anmeldecode zu einem Mitglied? */
      isMember(account: string): Promise<boolean>;
      /** Geschlossen oder wieder geöffnet: bei der Gruppe speichern. */
      close(on: boolean, account: string): void;
      /** Schalter an oder aus: bei der Gruppe speichern. */
      switch(what: TableSwitch, on: boolean, account: string): void;
    },
  ) {}

  get setup(): TableSetup | undefined {
    return this.info.setups[this.info.game];
  }

  /** Prüft beim Server, ob der Spieler Mitglied ist; `then`, wenn ja. */
  verify(p: Voter, then: () => void) {
    if (!p.account || p.member) return;
    this.io.isMember(p.account).then(
      (yes) => {
        if (!yes) return;
        p.member = true;
        then();
      },
      () => undefined,
    );
  }

  /** Darf jemand ohne Platz herein? Bei geschlossenem Tisch nur Mitglieder; klappt die Prüfung nicht, bleibt er zu. */
  admits(account?: string): Promise<boolean> {
    return account ? this.io.isMember(account).catch(() => false) : Promise.resolve(false);
  }

  /** Schließen oder öffnen. Das darf jedes Mitglied am Tisch, ohne Abstimmung. */
  close(p: Voter, on: boolean): boolean {
    if (!p.member || !p.account || on === !!this.info.closed) return false;
    this.info = { ...this.info, closed: on };
    this.io.close(on, p.account);
    return true;
  }

  isOn(what: TableSwitch): boolean {
    return !!this.info.switches?.includes(what);
  }

  private setSwitch(what: TableSwitch, on: boolean, account: string) {
    this.info = { ...this.info, switches: [...(this.info.switches ?? []).filter((x) => x !== what), ...(on ? [what] : [])] };
    this.io.switch(what, on, account);
  }

  /** Schalter umlegen (nur Mitglieder): An geht er per Abstimmung, aus sofort. */
  switch(p: Voter, raw: unknown, on: boolean): boolean {
    const what = tableSwitch(raw);
    if (!what || !p.member || !p.account || on === this.isOn(what)) return false;
    if (!on) this.setSwitch(what, false, p.account);
    else if (this.proposal && this.proposal.by !== p) return false;
    else this.proposal = { by: p, game: this.info.game, setup: null, turnOn: what, yes: new Set([p]) };
    return true;
  }

  private voters(players: readonly Voter[]): Voter[] {
    return players.filter((p) => p.link && p.member);
  }

  /** Vorschlagen (nur Mitglieder). Ohne `setup` bleiben die gespeicherten Hausregeln des Spiels. Es läuft immer nur ein Vorschlag. */
  propose(p: Voter, rawGame: unknown, rawSetup: unknown): boolean {
    const game = tableGame(rawGame);
    const setup = rawSetup === undefined || rawSetup === null ? null : cleanSetup(rawSetup);
    if (!p.member || !game || (rawSetup && !setup) || (this.proposal && this.proposal.by !== p)) return false;
    if (!setup && game === this.info.game) return false;
    this.proposal = { by: p, game, setup, yes: new Set([p]) };
    return true;
  }

  /** Regeln der Kasse vorschlagen (nur Mitglieder). Weil es um Geld geht, wird darüber immer abgestimmt. */
  proposeKasse(p: Voter, raw: unknown): boolean {
    const kasse = cleanKasse(raw);
    if (!p.member || !kasse || (this.proposal && this.proposal.by !== p)) return false;
    this.proposal = { by: p, game: this.info.game, setup: null, kasse, yes: new Set([p]) };
    return true;
  }

  /** Ja-Stimme; ein Nein beendet die Abstimmung (bzw. zieht den eigenen Vorschlag zurück). */
  vote(p: Voter, yes: boolean) {
    if (!this.proposal || !p.member) return;
    if (yes) this.proposal.yes.add(p);
    else this.proposal = null;
  }

  /**
   * Zählt aus. Es müssen alle anwesenden Mitglieder dafür sein, mindestens zwei (außer die Gruppe hat nur eines): Wer allein
   * wartet, kann vorschlagen, beschlossen wird erst mit dem Nächsten. Ist `free` an, gelten Spiel und Hausregeln sofort. Liefert, ob gerade etwas beschlossen wurde.
   */
  settle(players: readonly Voter[]): boolean {
    const v = this.proposal;
    if (!v) return false;
    const voters = this.voters(players);
    if (!voters.some((p) => v.yes.has(p))) {
      this.proposal = null;
      return false;
    }
    const direct = !v.turnOn && !v.kasse && this.isOn('free');
    if (!direct && (!voters.every((p) => v.yes.has(p)) || voters.length < Math.min(2, this.info.members))) return false;
    this.proposal = null;
    if (v.kasse) {
      this.io.saveKasse(v.kasse, v.by.account ?? '');
      return true;
    }
    if (v.turnOn) {
      this.setSwitch(v.turnOn, true, v.by.account ?? '');
      return true;
    }
    this.info = { ...this.info, game: v.game, setups: v.setup ? { ...this.info.setups, [v.game]: v.setup } : this.info.setups };
    this.io.save(v.game, v.setup, v.by.account ?? '');
    return true;
  }

  drop() {
    this.proposal = null;
  }

  view(players: readonly Voter[]): StammtischView {
    const at = (list: Iterable<Voter>) => [...list].map((p) => players.indexOf(p as never)).filter((i) => i >= 0);
    const { id, name, game, setups, members } = this.info;
    const v = this.proposal;
    const proposal: StammtischProposal | null = v && { by: v.by.name, game: v.game, setup: v.setup, ...(v.kasse ? { kasse: v.kasse } : {}), ...(v.turnOn ? { turnOn: v.turnOn } : {}), yes: at(v.yes), needed: at(this.voters(players)) };
    return { id, name, game, setups, members, present: at(this.voters(players)), proposal, closed: !!this.info.closed, switches: this.info.switches ?? [] };
  }
}
