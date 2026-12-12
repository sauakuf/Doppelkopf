import type { BotVote } from '../net/protocol';

/**
 * Hinweis, wenn Mitspieler die Verbindung verloren haben. Standard: Der Tisch wartet auf sie. Wer will,
 * startet eine Abstimmung, den Spieler durch einen Computer zu ersetzen; stimmen alle anderen zu,
 * zieht ein Computer, bis er zurück ist.
 */
export function AwayBar({
  names,
  me,
  away,
  replaced,
  botVote,
  onVote,
}: {
  names: string[];
  me: number;
  /** Ohne Verbindung, der Tisch wartet. */
  away: number[];
  /** Ohne Verbindung, ein Computer zieht für sie. */
  replaced: number[];
  botVote: BotVote | null | undefined;
  onVote: (target: number, yes: boolean) => void;
}) {
  if (!away.length && !replaced.length) return null;
  const list = (ps: number[]) => ps.map((p) => names[p] ?? `Spieler ${p + 1}`).join(', ');
  const vote = botVote && away.includes(botVote.target) ? botVote : null;
  return (
    <div className="net-note away-bar" role="status">
      {replaced.length > 0 && <div>{list(replaced)} {replaced.length === 1 ? 'ist' : 'sind'} nicht verbunden, ein Computer spielt solange.</div>}
      {away
        .filter((p) => p !== vote?.target)
        .map((p) => (
          <div key={p} className="away-row">
            <span>
              {names[p]} hat die Verbindung verloren. Wir warten auf die Rückkehr.
            </span>
            {!vote && (
              <button onClick={() => onVote(p, true)} title="Alle anderen müssen zustimmen. Kommt der Spieler zurück, übernimmt er wieder.">
                Durch Computer ersetzen?
              </button>
            )}
          </div>
        ))}
      {vote && (
        <div className="away-row">
          <span>
            Abstimmung: {names[vote.target]} durch einen Computer ersetzen, bis er zurück ist. Dafür: {list(vote.yes)}
            {vote.needed.filter((p) => !vote.yes.includes(p)).length > 0 && ` · offen: ${list(vote.needed.filter((p) => !vote.yes.includes(p)))}`}
          </span>
          {vote.yes.includes(me) ? (
            <button onClick={() => onVote(vote.target, false)}>Abbrechen</button>
          ) : (
            <span className="away-buttons">
              <button className="primary" onClick={() => onVote(vote.target, true)}>
                Dafür
              </button>
              <button onClick={() => onVote(vote.target, false)}>Dagegen</button>
            </span>
          )}
        </div>
      )}
    </div>
  );
}
