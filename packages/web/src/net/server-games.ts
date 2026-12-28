/** Die Spiele neben Doppelkopf am Server-Tisch: Start aus der Nachricht des Eröffners, Fortsetzen nach einem Neustart und Punktestand. */
import { matchFinished } from '@doppelkopf/stiche-engine';
import { DogHostCore, newOnlineDog, onlineSetup, participants } from '../games/dog/online';
import { MauHostCore } from '../games/maumau/mau-online';
import { mauFinished, newMauTable, sanitizeMauOptions } from '../games/maumau/mau-table';
import { RommeHostCore } from '../games/romme/romme-online';
import { newRommeTable, rommeFinished, sanitizeRommeOptions } from '../games/romme/romme-table';
import { SchafkopfHostCore, newOnlineTable as newOnlineSchafkopf } from '../games/schafkopf/online';
import { sanitizeLevel as schafkopfLevel, sanitizeRounds as schafkopfRounds, sanitizeRules as schafkopfRules } from '../games/schafkopf/table';
import { SchwimmenHostCore, newOnlineMatch } from '../games/schwimmen/online';
import { sanitizeLevel, sanitizeRules, sanitizeSeats } from '../games/schwimmen/table';
import { BAUERN_PLAYERS, BauernHostCore, newOnlineBauernTable, sanitizeBauernGames, sanitizeBauernRules } from '../games/skat/bauern-online';
import type { SavedTable } from '../games/skat/host-core';
import { SkatHostCore, newOnlineSkatTable, sanitizeSkatLevel, sanitizeSkatRules, sanitizeSkatVariant } from '../games/skat/skat-online';
import { bauernFinished } from '../games/skat/skat-table';
import { StHostCore } from '../games/stiche/st-online';
import { newStTable, sanitizeOptions } from '../games/stiche/st-table';
import { type TableExtras, extrasFrom, withExtras } from '../games/table-extras';
import type { CoreClock } from './host-core';
import type { CardGame } from './protocol';
import type { HostRoom, RoomHandlers } from './room';
import { type DealFacts, dogDeals, schafkopfDeals, skatDeals } from './round-details';

type StartSetup = Parameters<NonNullable<RoomHandlers['start']>>[0];

/** Der Tisch jedes Spiels, benannt wie das Feld im gespeicherten Stand. */
export interface ServerHosts {
  skat: SkatHostCore;
  bauern: BauernHostCore;
  schafkopf: SchafkopfHostCore;
  mau: MauHostCore;
  stiche: StHostCore;
  schwimmen: SchwimmenHostCore;
  romme: RommeHostCore;
  dog: DogHostCore;
}
export type HostField = keyof ServerHosts;

/** Stand der laufenden Partie, gleich für alle Spiele. */
export interface Standing {
  finished: boolean;
  /** Gespielte Spiele. */
  deals: number;
  players: readonly { name: string }[];
  /** Mehr ist besser. */
  points: number[];
}

export const ofSession = (s: { finished: boolean; players: readonly { name: string }[]; totals: number[] }, deals: number): Standing => ({ finished: s.finished, deals, players: s.players, points: s.totals });
const ofHistory = (t: { history: readonly unknown[]; players: readonly { name: string }[] }, finished: boolean, points: number[]): Standing => ({ finished, deals: t.history.length, players: t.players, points });

interface ServerGame<F extends HostField, T extends ServerHosts[F]['table'] = ServerHosts[F]['table']> {
  field: F;
  /** Bei falscher Zahl von Menschen geht es nicht los (null). */
  start(room: HostRoom, names: string[], setup: StartSetup, extras: TableExtras, clock: CoreClock): ServerHosts[F] | null;
  /** Wirft, wenn der Stand unbrauchbar ist. */
  restore(room: HostRoom, saved: SavedTable<T>, clock: CoreClock): ServerHosts[F];
  standing(t: T): Standing;
  /** Die einzelnen Spiele für die Bestenliste, gezählt wie `deals`. */
  facts?(t: T): DealFacts[];
  /** Jede Partie zählt einzeln; sonst läuft der Punktestand beim Weiterspielen weiter. */
  single?: boolean;
}

const SERVER_GAMES: { skat: ServerGame<'skat'>; bauernskat: ServerGame<'bauern'>; schafkopf: ServerGame<'schafkopf'>; maumau: ServerGame<'mau'>; stiche: ServerGame<'stiche'>; schwimmen: ServerGame<'schwimmen'>; romme: ServerGame<'romme'>; dog: ServerGame<'dog'> } = {
  skat: {
    field: 'skat',
    start(room, names, o, extras, clock) {
      const rounds = [2, 4, 8, 12].includes(o.rounds) ? o.rounds : 4;
      return new SkatHostCore(room, newOnlineSkatTable(names, { rules: sanitizeSkatRules(o.rules), rounds, level: sanitizeSkatLevel(o.level), ...extras, variant: sanitizeSkatVariant(o.variant) }), clock);
    },
    restore: SkatHostCore.restore,
    standing: ({ session }) => ofSession(session, session.games.filter((g) => g.report.result.type !== 'eingepasst').length),
    facts: (t) => skatDeals(t.session),
  },
  bauernskat: {
    field: 'bauern',
    start: (room, names, o, extras, clock) => (names.length === BAUERN_PLAYERS ? new BauernHostCore(room, newOnlineBauernTable(names, { rules: sanitizeBauernRules(o.rules), games: sanitizeBauernGames(o.rounds), ...extras }), clock) : null),
    restore: BauernHostCore.restore,
    standing: (t) => ofHistory(t, bauernFinished(t), t.totals),
  },
  schafkopf: {
    field: 'schafkopf',
    start: (room, names, o, extras, clock) => new SchafkopfHostCore(room, newOnlineSchafkopf(names, { rules: schafkopfRules(o.rules), rounds: schafkopfRounds(o.rounds), level: schafkopfLevel(o.level), ...extras }), clock),
    restore: SchafkopfHostCore.restore,
    standing: ({ session }) => ofSession(session, session.games.length),
    facts: (t) => schafkopfDeals(t.session),
  },
  maumau: {
    field: 'mau',
    start: (room, names, o, extras, clock) => new MauHostCore(room, withExtras(newMauTable(names, sanitizeMauOptions({ ...o, games: o.rounds })), extras), clock),
    restore: MauHostCore.restore,
    standing: (t) => ofHistory(t, mauFinished(t), t.totals.map((x) => -x)),
  },
  stiche: {
    field: 'stiche',
    start: (room, names, o, { moveTime }, clock) => new StHostCore(room, withExtras(newStTable(names, sanitizeOptions(o.rules)), { moveTime }), clock),
    restore: StHostCore.restore,
    standing: (t) => ofHistory(t, matchFinished(t), t.totals),
  },
  schwimmen: {
    field: 'schwimmen',
    start: (room, names, o, extras, clock) => (names.length < 2 ? null : new SchwimmenHostCore(room, newOnlineMatch(names, { seats: sanitizeSeats(o.seats, names.length), level: sanitizeLevel(o.level), rules: sanitizeRules(o.rules), ...extras }), clock)),
    restore: SchwimmenHostCore.restore,
    standing: ({ winner, players }) => ({ finished: winner !== null, deals: 1, players, points: players.map((_, i) => (i === winner ? 1 : 0)) }),
    single: true,
  },
  romme: {
    field: 'romme',
    start: (room, names, o, extras, clock) => new RommeHostCore(room, withExtras(newRommeTable(names, sanitizeRommeOptions({ ...o, games: o.rounds })), extras), clock),
    restore: RommeHostCore.restore,
    standing: (t) => ofHistory(t, rommeFinished(t), t.totals.map((x) => -x)),
  },
  dog: {
    field: 'dog',
    start: (room, names, o, extras, clock) => (names.length < 2 ? null : new DogHostCore(room, newOnlineDog(names, { ...onlineSetup(o), ...extras }), clock)),
    restore: DogHostCore.restore,
    standing: (t) => ({ finished: t.winners !== null, deals: 1, players: participants(t), points: t.place.map((seat) => (t.winners?.includes(seat) ? 1 : 0)) }),
    facts: dogDeals,
    single: true,
  },
};

/** Ein laufender Tisch, ohne dass man sein Spiel kennen muss. */
export interface CardTable {
  game: CardGame;
  field: HostField;
  host: ServerHosts[HostField];
  standing(): Standing;
  facts(): DealFacts[] | null;
  single: boolean;
}

function cardTable<F extends HostField>(game: CardGame, g: ServerGame<F>, host: ServerHosts[F]): CardTable {
  const now = (): ServerHosts[F]['table'] => host.table;
  return { game, field: g.field, host, standing: () => g.standing(now()), facts: () => g.facts?.(now()) ?? null, single: !!g.single };
}

/** Partie starten; null, wenn es mit so vielen Menschen nicht geht. */
export function startCardTable(game: CardGame, room: HostRoom, names: string[], setup: StartSetup, clock: CoreClock): CardTable | null {
  const g = SERVER_GAMES[game] as unknown as ServerGame<HostField>;
  const host = g.start(room, names, setup, extrasFrom(setup), clock);
  return host && cardTable(game, g, host);
}

/** Gespeicherten Tisch fortsetzen. */
export function restoreCardTable(game: CardGame, room: HostRoom, saved: Partial<Record<HostField, unknown>>, clock: CoreClock): CardTable {
  const g = SERVER_GAMES[game] as unknown as ServerGame<HostField>;
  return cardTable(game, g, g.restore(room, saved[g.field] as never, clock));
}
