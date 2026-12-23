/**
 * Gespeicherte Blätter: Mit Spielerkonto liegen sie auf dem Server, ohne Konto auf diesem Gerät. Neues kommt immer
 * erst aufs Gerät und wandert von dort zum Server; so geht auch ohne Verbindung nichts verloren. Alle Spiele teilen
 * sich den Speicher, aber jedes hat seine eigene Liste und seine eigene Höchstzahl.
 */
import { type Account, liga, loadAccount } from './account';
import { serverBase } from './error-report';
import { type AnyGame, type HandKind, gameHandId, handKindOf, isGameHand } from './games/saved/types';
import { HANDS_MAX, type SavedHand, handId, mergeTries } from './saved-hands';
import { readJson, writeJson } from './storage';

const KEY = 'doppelkopf.blaetter.v1';

/** Ein Blatt irgendeines Spiels. */
type AnyHand = SavedHand<AnyGame>;

export const handsAccount = (): Account | null => {
  const server = serverBase();
  return server ? loadAccount(server) : null;
};

function localHands(): AnyHand[] {
  const raw = readJson<unknown>(KEY);
  return Array.isArray(raw) ? (raw as AnyHand[]).filter((h) => h && typeof h.id === 'string' && h.game?.v === 1 && Array.isArray(h.tries)) : [];
}
const writeLocal = (hands: AnyHand[]) => writeJson(KEY, hands.length ? hands : null);
const dropLocal = (id: string) => writeLocal(localHands().filter((h) => h.id !== id));

/** Auf dem Gerät ablegen. Wirft, wenn dort kein Platz mehr ist. */
function putLocal(h: AnyHand): void {
  const all = localHands();
  const old = all.find((x) => x.id === h.id);
  if (!old && all.filter((x) => handKindOf(x.game) === handKindOf(h.game)).length >= HANDS_MAX) throw new Error(`Mehr als ${HANDS_MAX} Blätter passen nicht. Lösch erst ein altes.`);
  writeLocal(old ? all.map((x) => (x === old ? { ...x, tries: mergeTries(x.tries, h.tries) } : x)) : [h, ...all]);
  if (!localHands().some((x) => x.id === h.id)) throw new Error('Auf diesem Gerät ist kein Speicherplatz frei.');
}

/** Alles vom Gerät zum Server bringen. Liefert die erste Fehlermeldung; was nicht ging, bleibt auf dem Gerät. */
async function pushLocal(a: Account): Promise<string | null> {
  let error: string | null = null;
  for (const h of localHands()) {
    try {
      await liga(a.server, 'blatt-speichern', { secret: a.secret, game: h.game, t: h.t, tries: h.tries });
      dropLocal(h.id);
    } catch (e) {
      error ??= (e as Error).message;
    }
  }
  return error;
}

/** Blatt speichern. Liefert, wo es liegt, und warum es gegebenenfalls nicht auf dem Server ist. */
export async function saveHand(game: AnyGame, now = Date.now()): Promise<{ where: 'server' | 'gerät'; error: string | null }> {
  const id = await (isGameHand(game) ? gameHandId(game) : handId(game));
  putLocal({ id, t: now, game, tries: [] });
  const a = handsAccount();
  const error = a ? await pushLocal(a) : null;
  return { where: a && !localHands().some((h) => h.id === id) ? 'server' : 'gerät', error };
}

/**
 * Alle Blätter eines Spiels, die neuesten zuerst. Ohne Verbindung nur die auf dem Gerät, dann mit Fehlermeldung.
 * `summarize` macht aus einem Blatt vom Gerät eine Zeile; vom Server kommt sie fertig.
 */
export async function listHands<G extends AnyGame, S extends { id: string; t: number }>(kind: HandKind | 'doppelkopf', summarize: (h: SavedHand<G>) => S): Promise<{ hands: S[]; error: string | null }> {
  const a = handsAccount();
  let error: string | null = null;
  let remote: S[] = [];
  if (a) {
    error = await pushLocal(a);
    try {
      remote = (await liga<{ hands: S[] }>(a.server, 'blatt-liste', { secret: a.secret, game: kind })).hands;
    } catch (e) {
      error = (e as Error).message;
    }
  }
  const local = localHands().flatMap((h) => {
    if (handKindOf(h.game) !== kind) return [];
    try {
      return remote.some((r) => r.id === h.id) ? [] : [summarize(h as unknown as SavedHand<G>)];
    } catch {
      return []; // aus einer Version mit anderen Spielregeln
    }
  });
  return { hands: [...local, ...remote].sort((x, y) => y.t - x.t), error };
}

export async function loadHand<G extends AnyGame>(id: string): Promise<SavedHand<G>> {
  const local = localHands().find((h) => h.id === id) as unknown as SavedHand<G> | undefined;
  const a = handsAccount();
  if (!a) {
    if (local) return local;
    throw new Error('Dieses Blatt gibt es nicht mehr.');
  }
  try {
    const h = await liga<SavedHand<G>>(a.server, 'blatt-laden', { secret: a.secret, id });
    return local ? { ...h, tries: mergeTries(h.tries, local.tries) } : h;
  } catch (e) {
    if (local) return local;
    throw e;
  }
}

/** Einen Versuch dazulegen. Ohne Verbindung wartet er auf dem Gerät. */
export async function addTry<G extends AnyGame>(h: SavedHand<G>, actions: G['actions'][number][], now = Date.now()): Promise<SavedHand<G>> {
  const next = { ...h, tries: mergeTries(h.tries, [{ t: now, actions }]) };
  putLocal(next as unknown as AnyHand);
  const a = handsAccount();
  if (a) await pushLocal(a);
  return next;
}

export async function deleteHand(id: string): Promise<void> {
  const a = handsAccount();
  if (a) await liga(a.server, 'blatt-loeschen', { secret: a.secret, id });
  dropLocal(id);
}
