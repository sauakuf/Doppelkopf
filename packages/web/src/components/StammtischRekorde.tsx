/** Ewige Bestenliste eines Stammtischs: Rekorde über alle Partien, je Spiel oder über alle Spiele (stammtisch-rekorde.ts). */
import { useEffect, useState } from 'react';
import { type Account, liga } from '../account';
import { decimal, percent, shortDate } from '../format';
import type { TableGame } from '../net/protocol';
import { tableGameName } from '../net/stammtisch';
import { formatPoints } from '../points';
import { dealUnit } from '../stammtisch-day';
import { type GameRekorde, QUOTE_MIN, type RekordKind, type RekordPlace, duoMin } from '../stammtisch-rekorde';
import { Dialog } from './Dialog';
import { Select } from './Field';

export function StammtischRekorde({ account, group, name, onClose }: { account: Account; group: string; name: string; onClose: () => void }) {
  const [games, setGames] = useState<GameRekorde[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    liga<{ games: GameRekorde[] }>(account.server, 'stammtisch-rekorde', { secret: account.secret, group }).then(
      (r) => setGames(r.games),
      (e: Error) => setError(e.message),
    );
  }, [account, group]);
  return (
    <Dialog title="Ewige Bestenliste" wide onClose={onClose}>
      <p className="small">{name}</p>
      {error ? <p className="small share-error">{error}</p> : !games ? <p className="small">Lade die Bestenliste …</p> : <RekordeView games={games} me={account.id} />}
      <div className="row end">
        <button className="primary" onClick={onClose}>
          Schließen
        </button>
      </div>
    </Dialog>
  );
}

type Game = GameRekorde['game'];
/** Was einzeln gezählt wird: beim Dog die Partie, sonst einmal Geben. */
const unit = (game: Game, n: number) => (game === 'dog' ? (n === 1 ? 'Partie' : 'Partien') : dealUnit(game as TableGame, n));
const points = (n: number) => `${decimal(n, 2)} ${n === 1 ? 'Punkt' : 'Punkte'}`;
const wonOf = (p: RekordPlace) => `${p.won} von ${p.of}`;

interface Text {
  title: (game: Game) => string;
  value: (p: RekordPlace) => string;
  detail: (p: RekordPlace, game: Game) => string;
  /** Solange ihn niemand hält. */
  none: (game: Game) => string;
}

const TEXT: Record<RekordKind, Text> = {
  sieg: {
    title: () => 'Höchster Sieg',
    value: (p) => points(p.value),
    detail: (p) => `vor Platz zwei, Endstand ${formatPoints(p.won!)}, am ${shortDate(p.t!)}`,
    none: () => 'Noch kein Sieg mit Vorsprung.',
  },
  serie: {
    title: () => 'Längste Siegesserie',
    value: (p) => `${p.value} Siege`,
    detail: (p) => (p.running ? `seit ${shortDate(p.from!)}, läuft noch` : shortDate(p.from!) === shortDate(p.t!) ? `am ${shortDate(p.t!)}` : `${shortDate(p.from!)} bis ${shortDate(p.t!)}`),
    none: () => 'Noch niemand hat zweimal hintereinander gewonnen.',
  },
  siege: { title: () => 'Meiste Siege', value: (p) => String(p.value), detail: (p) => `aus ${p.of} ${p.of === 1 ? 'Partie' : 'Partien'}`, none: () => 'Noch kein Sieg.' },
  quote: { title: () => 'Beste Siegquote', value: (p) => percent(p.won!, p.of!), detail: (p) => `${wonOf(p)} Partien gewonnen`, none: () => `Zählt ab ${QUOTE_MIN} Partien.` },
  soli: {
    title: (g) => (g === 'skat' ? 'Meiste Alleinspiele' : 'Meiste Soli'),
    value: (p) => String(p.value),
    detail: (p) => `${p.won} davon gewonnen`,
    none: (g) => (g === 'skat' ? 'Noch kein Alleinspiel gezählt.' : 'Noch kein Solo gezählt.'),
  },
  spiel: { title: (g) => (g === 'doppelkopf' ? 'Wertvollste Runde' : 'Wertvollstes Spiel'), value: (p) => points(p.value), detail: (p) => `am ${shortDate(p.t!)}`, none: () => 'Noch nicht gezählt.' },
  duo: { title: () => 'Bestes Duo', value: (p) => percent(p.won!, p.of!), detail: (p, g) => `${wonOf(p)} gemeinsamen ${unit(g, p.of!)} gewonnen`, none: (g) => `Zählt ab ${duoMin(g)} gemeinsamen ${unit(g, 10)}.` },
  partien: { title: () => 'Meiste Partien', value: (p) => String(p.value), detail: () => '', none: () => '' },
};

export function RekordeView({ games, me }: { games: readonly GameRekorde[]; me: string }) {
  const [picked, setPicked] = useState<Game | null>(null);
  const g = games.find((x) => x.game === picked) ?? games[0];
  if (!g) return <p>Hier steht etwas, sobald mindestens zwei von euch eine Partie zu Ende gespielt haben.</p>;
  const nameOf = (w: RekordPlace['who'][number]) => (w.id === me ? 'Du' : w.guest ? `${w.name} (Gast)` : w.name);
  const mine = (p: RekordPlace) => p.who.some((w) => w.id === me);
  return (
    <>
      {games.length > 1 && (
        <label className="field">
          Spiel
          <Select value={g.game} options={games.map((x) => [x.game, x.game === 'alle' ? 'Alle Spiele zusammen' : tableGameName(x.game)] as const)} onChange={setPicked} />
        </label>
      )}
      <ul className="rekorde">
        {g.rekorde.map(({ kind, places }) => {
          const text = TEXT[kind];
          return (
            <li key={kind} className={places.some((p) => p.rank === 1 && mine(p)) ? 'mine' : ''}>
              <h3>{text.title(g.game)}</h3>
              {places.length === 0 ? (
                <p className="small">{text.none(g.game)}</p>
              ) : (
                <ol>
                  {places.map((p) => {
                    const detail = text.detail(p, g.game);
                    return (
                      <li key={p.who.map((w) => w.id).join()} className={p.rank === 1 ? 'first' : ''}>
                        <span>{p.rank}.</span>
                        <span>{[...p.who].sort((a, b) => Number(b.id === me) - Number(a.id === me)).map(nameOf).join(' und ')}</span>
                        <span>{text.value(p)}</span>
                        {detail && <span className="small">{detail}</span>}
                      </li>
                    );
                  })}
                </ol>
              )}
            </li>
          );
        })}
      </ul>
      <p className="small">
        {g.rounds === 1 ? 'Bisher zählt eine Partie' : `Es zählen alle ${g.rounds} Partien`}, in denen mindestens zwei Menschen am Tisch saßen. Computer halten keine Rekorde.
        {g.detailsFrom !== undefined && ` ${detailsNote(g)}`}
      </p>
    </>
  );
}

/** Welche Rekorde bei älteren Partien fehlen und ab wann sie zählen. */
function detailsNote({ game, rekorde, detailsFrom }: GameRekorde): string {
  const names = rekorde.filter((r) => ['soli', 'spiel', 'duo'].includes(r.kind)).map((r) => `„${TEXT[r.kind].title(game)}“`);
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} und ${names.at(-1)}` : names[0];
  return `${list} ${names.length > 1 ? 'zählen' : 'zählt'} erst ${detailsFrom ? `seit dem ${shortDate(detailsFrom)}` : 'ab der nächsten Partie'}, weil das vorher nicht gespeichert wurde.`;
}
