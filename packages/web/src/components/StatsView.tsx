import { useState } from 'react';
import { type ModeStats, type PlayerStats, type StatMode, STAT_MODES, totalOf } from '@doppelkopf/engine';

const MODE_LABEL: Record<StatMode, string> = {
  normal: 'Normalspiel',
  hochzeit: 'Hochzeit',
  'solo-solist': 'Solo, selbst gespielt',
  'solo-gegner': 'Solo, als Gegner',
  'armut-arm': 'Armut, selbst gehabt',
  'armut-partner': 'Armut, angenommen',
  'armut-gegner': 'Armut, als Gegner',
};

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : '–');
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/**
 * Persönliche Statistik: Spiele, Siege, Punkte und vor allem Ansagen. „Mitgezogen“ zählt die Punkte, die
 * die Partner in Spielen gewonnen haben, in denen der Spieler für seine Partei als Erster angesagt hat;
 * „Runtergezogen“ die Punkte, die sie dabei verloren haben.
 */
export function StatsView({ stats }: { stats: readonly PlayerStats[] }) {
  const [mode, setMode] = useState<StatMode | 'alle'>('alle');
  const rows = stats
    .map((p) => ({ name: p.name, t: totalOf(p, mode === 'alle' ? STAT_MODES : [mode]) }))
    .filter((r) => r.t.games > 0);
  const best = (f: (t: ModeStats) => number) => Math.max(0, ...rows.map((r) => f(r.t)));
  const topUp = best((t) => t.pulledUp);
  const topDown = best((t) => t.pulledDown);
  return (
    <div className="stats">
      <label className="field">
        Spielart
        <select value={mode} onChange={(e) => setMode(e.target.value as StatMode | 'alle')}>
          <option value="alle">Alle Spielarten</option>
          {STAT_MODES.map((m) => (
            <option key={m} value={m}>
              {MODE_LABEL[m]}
            </option>
          ))}
        </select>
      </label>
      {rows.length === 0 ? (
        <p className="small">Noch keine Spiele in dieser Spielart.</p>
      ) : (
        <div className="stats-scroll">
          <table>
            <thead>
              <tr>
                <th>Spieler</th>
                <th className="num">Spiele</th>
                <th className="num">Siege</th>
                <th className="num">Punkte</th>
                <th className="num" title="Spiele mit eigener Ansage (Re/Kontra oder Absage)">Ansagen</th>
                <th className="num" title="Davon verloren">falsch</th>
                <th className="num" title="Spiele mit eigener Absage (keine 90 und mehr)">Absagen</th>
                <th className="num" title="Davon verloren">falsch</th>
                <th className="num" title="Punkte, die die Partner gewonnen haben, wenn dieser Spieler zuerst angesagt hat">Mitgezogen</th>
                <th className="num" title="Punkte, die die Partner verloren haben, wenn dieser Spieler zuerst angesagt hat">Runtergezogen</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ name, t }) => (
                <tr key={name} className={name === 'Du' ? 'mine' : ''}>
                  <td>{name}</td>
                  <td className="num">{t.games}</td>
                  <td className="num">{pct(t.wins, t.games)}</td>
                  <td className="num">{signed(t.points)}</td>
                  <td className="num">{t.announced ? `${t.announced} (${pct(t.announced, t.games)})` : '–'}</td>
                  <td className="num">{t.announced ? pct(t.announcedLost, t.announced) : '–'}</td>
                  <td className="num">{t.absagen || '–'}</td>
                  <td className="num">{t.absagen ? pct(t.absagenLost, t.absagen) : '–'}</td>
                  <td className={`num ${t.pulledUp && t.pulledUp === topUp ? 'plus' : ''}`}>{t.pulledUp ? `+${t.pulledUp}` : '–'}</td>
                  <td className={`num ${t.pulledDown && t.pulledDown === topDown ? 'minus' : ''}`}>{t.pulledDown ? `−${t.pulledDown}` : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="small">
        <b>Falsch:</b> Anteil der eigenen Ansagen bzw. Absagen, nach denen das Spiel verloren ging. <b>Mitgezogen</b> und <b>Runtergezogen:</b> Punkte, die die Partner gewonnen bzw. verloren
        haben, wenn dieser Spieler für seine Partei als Erster angesagt hat. Hervorgehoben ist jeweils der Spitzenwert.
      </p>
    </div>
  );
}
