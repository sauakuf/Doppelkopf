/**
 * Gespeicherte Blätter je Spielerkonto (liegt mit in der Datenbank von `League`). Nur das eigene Konto sieht sie.
 * Der Server spielt jedes Spiel und jeden Versuch einmal nach, bevor er sie speichert; `info` ist die Zeile der Liste.
 */
import { type SavedGameHand, cleanHand, summarizeHand } from '../packages/web/src/games/saved/hand';
import { type AnyGame, type GameHandSummary, gameHandId, handKindOf, isGameHand } from '../packages/web/src/games/saved/types';
import { HANDS_MAX, type HandSummary, type SavedHand, cleanGame, cleanTries, handId, mergeTries, summarize } from '../packages/web/src/saved-hands';
import type { SqlLike } from './shared';

type AnyHand = SavedHand<AnyGame>;
type Info = HandSummary | GameHandSummary;
/** Zu welchem Spiel eine Zeile gehört; die ältesten sind alle vom Doppelkopf und sagen das nicht dazu. */
const kindOfInfo = (info: unknown): string => (JSON.parse(String(info)) as Partial<GameHandSummary>).game ?? 'doppelkopf';

export class SavedHands {
  constructor(
    private sql: SqlLike,
    /** Fehler mit HTTP-Status, wie sie `League` beantwortet. */
    private fail: (status: number, message: string) => Error,
  ) {
    sql.exec(`CREATE TABLE IF NOT EXISTS hands (account TEXT NOT NULL, id TEXT NOT NULL, t INTEGER NOT NULL, game TEXT NOT NULL, tries TEXT NOT NULL, info TEXT NOT NULL, PRIMARY KEY (account, id))`);
  }

  private rows(q: string, ...b: unknown[]) {
    return this.sql.exec(q, ...b).toArray();
  }

  private find(account: string, id: string): AnyHand | null {
    const r = this.rows(`SELECT t, game, tries FROM hands WHERE account = ? AND id = ?`, account, id)[0];
    return r ? { id, t: Number(r.t), game: JSON.parse(String(r.game)), tries: JSON.parse(String(r.tries)) } : null;
  }

  /** Speichert ein Blatt mit seinen Versuchen. Gibt es das Blatt schon, kommen nur neue Versuche dazu. */
  async save(account: string, raw: { game?: unknown; t?: unknown; tries?: unknown }, now = Date.now()): Promise<Info> {
    let hand: AnyHand;
    let info: Info;
    try {
      const other = !!raw.game && isGameHand(raw.game as AnyGame);
      const game = other ? cleanHand(raw.game) : cleanGame(raw.game);
      const id = await (isGameHand(game) ? gameHandId(game) : handId(game));
      const old = this.find(account, id);
      const t = Number(raw.t);
      hand = { id, t: old?.t ?? (t > 0 && t <= now ? Math.floor(t) : now), game, tries: mergeTries<unknown>(old?.tries ?? [], cleanTries(raw.tries)) } as AnyHand;
      info = other ? summarizeHand(hand as SavedGameHand) : summarize(hand as SavedHand);
    } catch {
      throw this.fail(400, 'Dieses Blatt lässt sich nicht nachspielen. Vielleicht ist die App veraltet.');
    }
    const count = this.rows(`SELECT info FROM hands WHERE account = ? AND id <> ?`, account, hand.id).filter((r) => kindOfInfo(r.info) === handKindOf(hand.game)).length;
    if (count >= HANDS_MAX) throw this.fail(409, `Mehr als ${HANDS_MAX} Blätter passen nicht. Lösch erst ein altes.`);
    this.sql.exec(
      `INSERT INTO hands (account, id, t, game, tries, info) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(account, id) DO UPDATE SET tries = excluded.tries, info = excluded.info`,
      account,
      hand.id,
      hand.t,
      JSON.stringify(hand.game),
      JSON.stringify(hand.tries),
      JSON.stringify(info),
    );
    return info;
  }

  /** POST /liga/blatt-…; null, wenn es die Anfrage nicht gibt. */
  async handle(op: string, account: string, body: Record<string, unknown>): Promise<unknown> {
    const id = String(body.id ?? '');
    switch (op) {
      case 'blatt-speichern':
        return this.save(account, body);
      case 'blatt-liste':
        // Ohne Angabe Doppelkopf: So fragen ältere Versionen der App, die andere Blätter nicht anzeigen können.
        return { hands: this.rows(`SELECT info FROM hands WHERE account = ? ORDER BY t DESC`, account).filter((r) => kindOfInfo(r.info) === (body.game ?? 'doppelkopf')).map((r) => JSON.parse(String(r.info)) as Info) };
      case 'blatt-laden': {
        const h = this.find(account, id);
        if (!h) throw this.fail(404, 'Dieses Blatt gibt es nicht mehr.');
        return h;
      }
      case 'blatt-loeschen':
        this.sql.exec(`DELETE FROM hands WHERE account = ? AND id = ?`, account, id);
        return { ok: true };
      default:
        return null;
    }
  }
}
