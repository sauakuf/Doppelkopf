/** Skat-Statistik: Übersicht je Spieler, Rangliste auf diesem Gerät und (mit eigenem Server) online. */
import { type ReactNode, useMemo, useState } from 'react';
import { RATING_START, RATING_TUNING } from '@doppelkopf/engine';
import { Dialog } from '../../components/Dialog';
import { RatingChart } from '../../components/RatingView';
import { LeagueView } from '../../components/LeagueView';
import { type ArchivedList, type SkatPlayerStats, ME, loadSkatArchive, loadSkatRatings, skatStats } from './skat-stats';
import { SkatReplay } from './SkatReplay';
import { declarationLabel, minus } from './labels';
import { useSkatPrefs } from './skat-prefs';
import { computerLabel } from '../../level-names';


const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : '–');
const fmt = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

function onlineServer(): { name: string; serverUrl: string } | null {
  try {
    const r = JSON.parse(localStorage.getItem('doppelkopf.online.v1') ?? '{}') as { name?: unknown; serverUrl?: unknown; way?: unknown };
    const url = typeof r.serverUrl === 'string' ? r.serverUrl.trim() : '';
    return r.way === 'server' && url ? { name: typeof r.name === 'string' ? r.name : '', serverUrl: url } : null;
  } catch {
    return null;
  }
}

type Tab = 'uebersicht' | 'rangliste' | 'listen' | 'online';

export function SkatStats({ onClose, running, extra }: { onClose: () => void; running?: boolean; extra?: ReactNode }) {
  const [tab, setTab] = useState<Tab>('uebersicht');
  const online = useMemo(onlineServer, []);
  const archive = useMemo(loadSkatArchive, []);
  const stats = useMemo(() => skatStats(archive), [archive]);
  const [prefs] = useSkatPrefs();
  const [replay, setReplay] = useState<{ list: ArchivedList; game: number } | null>(null);
  if (replay) {
    const g = replay.list.games[replay.game]!;
    return (
      <SkatReplay
        report={replay.list.reports![replay.game]!}
        names={g.seats.map((p) => replay.list.keys[p]!)}
        deck={prefs.deck}
        title={`Spiel ${replay.game + 1} ansehen`}
        onClose={() => setReplay(null)}
      />
    );
  }
  return (
    <Dialog title="Skat-Statistik" onClose={onClose} wide>
      <div className="row tabs" role="tablist">
        {(
          [
            ['uebersicht', 'Übersicht'],
            ['rangliste', 'Rangliste'],
            ['listen', 'Letzte Listen'],
            ...(online ? [['online', 'Online'] as const] : []),
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'primary' : ''} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      <div className="stats history rating">
        {tab === 'uebersicht' && <Overview stats={stats} running={running} />}
        {tab === 'rangliste' && <LocalRating running={running} />}
        {tab === 'listen' && <RecentLists archive={archive} deck={prefs.deck} onReplay={(list, game) => setReplay({ list, game })} />}
        {tab === 'online' && online && <LeagueView serverUrl={online.serverUrl} suggestedName={online.name} game="skat" />}
      </div>
      {extra}
      <div className="row end">
        <button className="primary" onClick={onClose}>
          Schließen
        </button>
      </div>
    </Dialog>
  );
}

function Overview({ stats, running }: { stats: SkatPlayerStats[]; running?: boolean }) {
  if (!stats.length)
    return <p className="small">Noch keine Liste beendet. Die Statistik füllt sich mit jeder beendeten Liste, gegen den Computer und online.{running ? ' Die laufende Liste zählt, sobald sie beendet ist.' : ''}</p>;
  return (
    <>
      <div className="stats-scroll">
        <table className="skat-stats">
          <thead>
            <tr>
              <th>Spieler</th>
              <th className="num">Listen</th>
              <th className="num" title="Listen als Erster beendet">Erster</th>
              <th className="num">Spiele</th>
              <th className="num" title="Alleinspiele: Anteil an allen Spielen">Allein</th>
              <th className="num" title="Gewonnene Alleinspiele">gewonnen</th>
              <th className="num" title="Farbspiele: gespielt, gewonnen">Farbe</th>
              <th className="num" title="Grand: gespielt, gewonnen">Grand</th>
              <th className="num" title="Null: gespielt, gewonnen">Null</th>
              <th className="num" title="Ramsch verloren / gespielt">Ramsch</th>
              <th className="num" title="Summe aller Listen (Seeger-Fabian bzw. Spielwerte)">Punkte</th>
            </tr>
          </thead>
          <tbody>
            {stats.map((s) => (
              <tr key={s.key} className={s.key === ME ? 'mine' : ''}>
                <td>{computerLabel(s.key, 'skat')}</td>
                <td className="num">{s.lists}</td>
                <td className="num">{s.listWins}</td>
                <td className="num">{s.games}</td>
                <td className="num">{s.solo ? `${s.solo} (${pct(s.solo, s.games)})` : '–'}</td>
                <td className="num">{pct(s.soloWon, s.solo)}</td>
                {(['farbe', 'grand', 'null'] as const).map((k) => (
                  <td key={k} className="num">
                    {s.byKind[k].n ? `${s.byKind[k].n} · ${pct(s.byKind[k].won, s.byKind[k].n)}` : '–'}
                  </td>
                ))}
                <td className="num">{s.ramsch ? `${s.ramschLost}/${s.ramsch}` : '–'}</td>
                <td className="num">{signed(s.points)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="small">
        <b>Allein:</b> Spiele als Alleinspieler und ihr Anteil an allen eigenen Spielen. Bei Farbe, Grand und Null steht, wie oft gespielt und wie viel davon gewonnen. <b>Ramsch:</b> verloren
        von gespielt. Eingepasste Spiele zählen nicht.
      </p>
    </>
  );
}

function LocalRating({ running }: { running?: boolean }) {
  const [book] = useState(loadSkatRatings);
  const rows = Object.entries(book.ratings)
    .map(([key, rating]) => ({ key, rating, lists: book.history[key]?.length ?? 0 }))
    .sort((a, b) => b.rating - a.rating);
  const players = useMemo(() => [...rows.filter((r) => r.key === ME), ...rows.filter((r) => r.key !== ME)].map((r) => ({ id: r.key, name: r.key, mine: r.key === ME })), [book]);
  if (!rows.length) return <p className="small">Noch keine Liste gewertet.{running ? ' Die laufende Liste zählt, sobald sie beendet ist.' : ''}</p>;
  return (
    <>
      <RatingChart history={book.history} players={players} label="Skat-Rangwerte im Verlauf" unit={['Liste', 'Listen']} />
      <div className="stats-scroll">
        <table>
          <thead>
            <tr>
              <th className="num">Platz</th>
              <th>Spieler</th>
              <th className="num">Rangpunkte</th>
              <th className="num">Listen</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.key} className={r.key === ME ? 'mine' : ''}>
                <td className="num">{i + 1}.</td>
                <td>{computerLabel(r.key, 'skat')}</td>
                <td className="num">{fmt(r.rating)}</td>
                <td className="num">{r.lists}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="small">
        Wie beim Doppelkopf, aber getrennt geführt: Alle starten mit {RATING_START} Rangpunkten, gewertet wird jede beendete Liste. Wer am Ende vor einem Mitspieler liegt, bekommt Rangpunkte (höchstens{' '}
        {RATING_TUNING.k} je Liste), mehr gegen stärkere Gegner. Computer zählen je Stärke.
      </p>
    </>
  );
}

const date = (iso: string) => new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Die jüngsten Listen mit ihren Spielen; jedes Spiel lässt sich Zug für Zug ansehen. */
function RecentLists({ archive, deck, onReplay }: { archive: readonly ArchivedList[]; deck: ReturnType<typeof useSkatPrefs>[0]['deck']; onReplay: (l: ArchivedList, game: number) => void }) {
  const lists = archive.filter((l) => l.reports?.length);
  if (!lists.length) return <p className="small">Noch keine Liste beendet. Hier stehen die letzten Listen, jedes Spiel lässt sich noch einmal ansehen.</p>;
  return (
    <div className="recent-lists">
      {lists.map((l, li) => (
        <details key={l.t + li} open={li === 0}>
          <summary>
            {date(l.t)}
            {l.online ? ' · online' : ''}: {l.keys.map((k, i) => `${k} ${minus(l.totals[i] ?? 0)}`).join(' · ')}
          </summary>
          <ol className="small">
            {l.games.map((g, gi) => (
              <li key={gi}>
                <button className="link replay-btn" aria-label={`Spiel ${gi + 1} ansehen`} title="Spiel ansehen" onClick={() => onReplay(l, gi)}>
                  ▶
                </button>{' '}
                {g.type === 'eingepasst'
                  ? 'eingepasst'
                  : g.type === 'ramsch'
                    ? 'Ramsch'
                    : `${l.keys[g.soloist!]}: ${g.kind ? declarationLabel({ kind: g.kind, hand: g.hand, schneider: false, schwarz: false, ouvert: g.ouvert }, deck) : ''} ${g.won ? 'gewonnen' : 'verloren'}`}
              </li>
            ))}
          </ol>
        </details>
      ))}
    </div>
  );
}
