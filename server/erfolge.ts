/**
 * Erfolge je Spielerkonto (liegt mit in der Datenbank von `League`): Jedes Gerät schickt seinen Stand, der Server führt
 * ihn mit dem gespeicherten zusammen und schickt das Ergebnis zurück. Nur die Tagessiege
 * rechnet er selbst aus, und die Karte fürs Spielerkonto bekommt jedes Konto von ihm.
 */
import { dailyDay, daysBefore } from '../packages/web/src/daily';
import { type ErfolgeData, award, cleanData, emptyData, merge, withAccount } from '../packages/web/src/erfolge';
import { LeagueError, type SqlLike } from './shared';

/** So viele müssen das Blatt des Tages mindestens gespielt haben, damit es einen Tagessieger gibt. */
const DAILY_MIN = 3;
/** Größe eines Standes in Zeichen; ein voller Stand braucht etwa die Hälfte. */
const SIZE_MAX = 60_000;

export class Erfolge {
  constructor(
    private sql: SqlLike,
    /** Tabellen mit den Ergebnissen vom Blatt des Tages, je Spiel eine. */
    private dailyTables: readonly string[],
  ) {
    sql.exec(`CREATE TABLE IF NOT EXISTS erfolge (account TEXT PRIMARY KEY, data TEXT NOT NULL, t INTEGER NOT NULL)`);
  }

  /** Stand eines Kontos. Die Karte fürs Konto ist immer dabei, auch wenn sich seit ihrer Einführung kein Gerät gemeldet hat. */
  read(account: string, now = Date.now()): ErfolgeData {
    const row = this.sql.exec(`SELECT data FROM erfolge WHERE account = ?`, account).toArray()[0];
    return award(withAccount(row ? cleanData(JSON.parse(String(row.data))) : emptyData()), now).data;
  }

  sync(account: string, raw: unknown, now = Date.now()): { data: ErfolgeData } {
    const sent = cleanData(raw);
    // Tagessiege zählen nur, wenn der Server sie selbst kennt.
    delete sent.sets.tagessiege;
    const row = this.sql.exec(`SELECT data FROM erfolge WHERE account = ?`, account).toArray()[0];
    // Die Stufe zur Karte fürs Konto vergibt das Gerät und blendet sie dabei ein.
    const data = withAccount(merge(row ? cleanData(JSON.parse(String(row.data))) : emptyData(), sent));
    const wins = this.dailyWins(account, now);
    // Gemerkte bleiben, auch wenn ein anderer sein Konto löscht und dann zu wenige mitgespielt haben.
    if (wins.length) data.sets = { ...data.sets, tagessiege: [...new Set([...(data.sets.tagessiege ?? []), ...wins])] };
    const text = JSON.stringify(data);
    if (text.length > SIZE_MAX) throw new LeagueError(413, 'Der Stand der Erfolge ist zu groß.');
    if (text !== row?.data) this.sql.exec(`INSERT INTO erfolge (account, data, t) VALUES (?, ?, ?) ON CONFLICT(account) DO UPDATE SET data = excluded.data, t = excluded.t`, account, text, now);
    return { data };
  }

  /**
   * Tage mit den meisten Punkten beim Blatt des Tages (bei Gleichstand alle Ersten). Ergebnisse von gestern dürfen
   * noch nachkommen (`submitDaily`), deshalb steht ein Sieger erst fest, wenn auch der Tag danach vorbei ist.
   */
  private dailyWins(account: string, now: number): string[] {
    const open = daysBefore(dailyDay(now), 1);
    return this.dailyTables.flatMap((table) =>
      this.sql
        .exec(
          `SELECT d.day AS day FROM ${table} d WHERE d.account = ? AND d.day < ? AND d.points = (SELECT MAX(points) FROM ${table} x WHERE x.day = d.day)
           AND (SELECT COUNT(*) FROM ${table} y WHERE y.day = d.day) >= ${DAILY_MIN}`,
          account,
          open,
        )
        .toArray()
        .map((r) => `${table}:${String(r.day)}`),
    );
  }
}
