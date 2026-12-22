import {
  type BotLevel,
  type GameAction,
  type GameConfig,
  type GameState,
  type Seat,
  applyActions,
  cardId,
  createGame,
  createSession,
  parseCardId,
  resolveTableSettings,
} from '@doppelkopf/engine';
import type { Table } from './useTable';
import { contractLabel, partyLabel } from './labels';

/**
 * Ein geteiltes Spiel: Ausgangsblatt, Regeln und alle Aktionen bis zum Teilen. Genug, um das Spiel
 * exakt nachzustellen, ab der Stelle weiterzuspielen oder mit denselben Karten neu zu spielen.
 */
export interface SharedGame {
  v: 1;
  config: GameConfig;
  hands: string[][];
  actions: GameAction[];
  /** Name und Stufe je Spielsitz; null bei Menschen. */
  names: string[];
  levels: (BotLevel | null)[];
  /** Spielsitz dessen, der geteilt hat. */
  human: Seat;
}

const PREFIX = 'DOKO1:';

/** Das laufende (oder gerade beendete) Spiel des Tisches. */
export function sharedFromTable(t: Table): SharedGame {
  return fromState(t, t.game, t.next.seatPlayers);
}

/** Das zuletzt verbuchte Spiel der Runde. */
export function sharedFromLastGame(t: Table, game: GameState, seatPlayers: readonly number[]): SharedGame {
  return fromState(t, game, seatPlayers);
}

function fromState(t: Table, g: GameState, seatPlayers: readonly number[]): SharedGame {
  const players = t.session.players;
  return {
    v: 1,
    config: g.config,
    hands: g.initialHands.map((h) => h.map(cardId)),
    actions: g.actions,
    names: seatPlayers.map((p) => players[p]!.name),
    levels: seatPlayers.map((p) => (players[p]!.computer ? (players[p]!.level ?? 'mittel') : null)),
    // Wer ausgesetzt hat, gibt das Spiel vom Platz der Vorhand aus weiter.
    human: Math.max(0, seatPlayers.indexOf(0)) as Seat,
  };
}

const toB64 = (bytes: Uint8Array) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64 = (s: string) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/** Als kurzen Text zum Verschicken (gepackt, Base64). */
export async function encodeShared(g: SharedGame): Promise<string> {
  const raw = new TextEncoder().encode(JSON.stringify(g));
  return PREFIX + toB64(await pipe(raw, new CompressionStream('deflate-raw')));
}

/** Liest einen geteilten Text; der Code darf von anderem Text umgeben sein. Wirft bei Unsinn. */
export async function decodeShared(text: string): Promise<SharedGame> {
  const m = /DOKO1:([A-Za-z0-9_-]+)/.exec(text);
  if (!m) throw new Error('Kein Spielcode gefunden. Er beginnt mit „DOKO1:“.');
  let g: SharedGame;
  try {
    const bytes = await pipe(fromB64(m[1]!), new DecompressionStream('deflate-raw'));
    g = JSON.parse(new TextDecoder().decode(bytes)) as SharedGame;
  } catch {
    throw new Error('Der Spielcode ist unvollständig oder beschädigt.');
  }
  if (g?.v !== 1 || !Array.isArray(g.hands) || g.hands.length !== 4 || !Array.isArray(g.actions)) throw new Error('Der Spielcode passt nicht zu dieser Version.');
  // Prüfen, dass sich das Spiel nachspielen lässt.
  applyActions(createGame(g.config, g.hands.map((h) => h.map(parseCardId))), g.actions);
  return g;
}

/**
 * Tisch aus einem geteilten Spiel: `start` mit denselben Karten von vorn, `here` ab der geteilten
 * Stelle (bei einem beendeten Spiel: zum Ansehen). Du sitzt auf dem Platz dessen, der geteilt hat.
 * Es ist eine Runde aus genau diesem Spiel; sie zählt nicht in die Statistik.
 */
export function tableFromShared(g: SharedGame, mode: 'start' | 'here'): Table {
  const settings = resolveTableSettings({ playerCount: 1, rounds: 1, rules: g.config.rules });
  const others = ([0, 1, 2, 3] as Seat[]).filter((s) => s !== g.human);
  const seatPlayers = [0, 0, 0, 0] as [number, number, number, number];
  others.forEach((s, i) => (seatPlayers[s] = i + 1));
  const base = createSession(['Du'], settings, { firstDealer: g.config.dealer });
  const players = base.players.map((p, i) => {
    if (i === 0) return p;
    const seat = others[i - 1]!;
    return { name: g.names[seat] ?? p.name, computer: true, level: g.levels[seat] ?? 'mittel' };
  });
  const session = { ...base, players, endAfterDeals: 1, replay: true };
  const start = createGame(g.config, g.hands.map((h) => h.map(parseCardId)));
  const game = mode === 'here' ? applyActions(start, g.actions) : start;
  return { session, next: { config: g.config, seatPlayers }, game, human: g.human };
}

/**
 * Kurze Beschreibung für Menschen, die über dem Code steht: Spielart, Stand oder Ergebnis, wer was
 * hatte. Der Code darunter bleibt unverändert; beim Einfügen wird er im Text gesucht.
 */
export function describeShared(g: SharedGame): string {
  const s = applyActions(createGame(g.config, g.hands.map((h) => h.map(parseCardId))), g.actions);
  const name = (seat: number) => (seat === g.human ? 'ich' : (g.names[seat] ?? `Platz ${seat + 1}`));
  const lines: string[] = [];
  // In der Spielart steht der Teilende im Dativ („Hochzeit von mir“, „… mit mir“).
  const dative = (seat: number) => (seat === g.human ? 'mir' : name(seat));
  const contract = !s.contract ? 'Vorbehalte noch offen' : s.contract.type === 'geschmissen' ? 'Es wurde geschmissen' : contractLabel(s.contract, dative);
  if (s.phase === 'finished' && s.result) {
    const r = s.result;
    const re = s.tricks.filter((t) => r.parties[t.winner] === 're').reduce((a, t) => a + t.eyes, 0);
    const who = (p: 're' | 'kontra') => ([0, 1, 2, 3] as const).filter((x) => r.parties[x] === p).map(name).join(' und ');
    lines.push(`Doppelkopf: ${contract}.`);
    lines.push(
      r.scoring === 'kein-spiel'
        ? 'Kein Spiel, es wurde neu gegeben.'
        : `${r.winner ? `${partyLabel(r.winner)} gewinnt` : 'Keiner gewinnt'}: Re (${who('re')}) ${re} Augen, Kontra (${who('kontra')}) ${240 - re} Augen.`,
    );
  } else {
    lines.push(`Doppelkopf: ${contract}, Stand nach ${s.tricks.length} ${s.tricks.length === 1 ? 'Stich' : 'Stichen'}.`);
  }
  const bots = ([0, 1, 2, 3] as const).filter((x) => g.levels[x]).map((x) => `${name(x)} (${g.levels[x]})`);
  if (bots.length) lines.push(`Computer: ${bots.join(', ')}.`);
  lines.push('Zum Nachspielen in der App: Zahnrad → „Spiel teilen oder einfügen“ und diese Nachricht einfügen.');
  return lines.join('\n');
}
