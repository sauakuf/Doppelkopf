import type { SessionState } from '@doppelkopf/skat-engine';
import { Dialog } from '../../components/Dialog';
import { type SkatDeck } from './cards';
import { declarationLabel, minus } from './labels';
import { useState } from 'react';
import { SkatReplay } from './SkatReplay';
import { signed } from '../../format';

export interface SheetRow {
  no: number;
  label: string;
  /** Eintrag je Tischspieler (null = kein Eintrag). */
  entries: (number | null)[];
  bock: number;
}

/** Zeilen der Spielliste: Eintrag beim Alleinspieler, zur Hälfte beim Partner (Ramsch: bei den Verlierern), dazu laufende Summen. */
export function sheetRows(s: SessionState, deck: SkatDeck): SheetRow[] {
  return s.games.map((g, i) => {
    const r = g.report.result;
    const entries: (number | null)[] = s.players.map(() => null);
    let label: string;
    if (r.type === 'eingepasst') label = 'eingepasst';
    else if (r.type === 'ramsch') {
      label = r.ramsch?.durchmarsch != null ? 'Ramsch, Durchmarsch' : 'Ramsch';
      g.seatPlayers.forEach((p, seat) => {
        if (r.scores[seat]) entries[p] = r.scores[seat]!;
      });
    } else {
      label = `${r.declaration ? declarationLabel(r.declaration, deck) : ''}${r.won ? '' : ' (verloren)'}`;
      entries[g.seatPlayers[r.soloist!]!] = r.listValue;
      if (r.partner !== undefined) entries[g.seatPlayers[r.partner]!] = Math.floor(r.listValue / 2);
    }
    return { no: i + 1, label, entries, bock: r.bockFactor };
  });
}

/** Gewonnene und verlorene Spiele je Tischspieler (für Seeger-Fabian), als Alleinspieler oder als Partner. */
export function wonLost(s: SessionState, as: 'soloist' | 'partner' = 'soloist'): { won: number; lost: number }[] {
  const out = s.players.map(() => ({ won: 0, lost: 0 }));
  for (const g of s.games) {
    const r = g.report.result;
    const seat = r[as];
    if (r.type !== 'spiel' || seat === undefined || seat === null) continue;
    const p = g.seatPlayers[seat]!;
    if (r.won) out[p]!.won++;
    else out[p]!.lost++;
  }
  return out;
}

export function ScoreSheet({ session, deck, onClose }: { session: SessionState; deck: SkatDeck; onClose: () => void }) {
  const rows = sheetRows(session, deck);
  const sums = session.players.map(() => 0);
  const wl = wonLost(session);
  const asPartner = wonLost(session, 'partner');
  const partners = asPartner.some((x) => x.won + x.lost > 0);
  const sf = session.settings.rules.scoring === 'seeger-fabian';
  // Prämie aus verlorenen Spielen der anderen, so wie sie je Spiel verbucht wurde (40, 30 oder 20 je Gegenspieler).
  const bonusOf = session.players.map(() => 0);
  const bonusValues = new Set<number>();
  for (const g of session.games) {
    const r = g.report.result;
    if (r.type !== 'spiel' || r.won) continue;
    g.seatPlayers.forEach((p, seat) => {
      if (seat === r.soloist || seat === r.partner) return;
      bonusOf[p]! += r.scores[seat] ?? 0;
      if (r.scores[seat]) bonusValues.add(r.scores[seat]!);
    });
  }
  // Mit Partner kommen 20 und 30 gemischt vor: dann ohne festen Faktor.
  const bonus = bonusValues.size > 1 ? null : ([...bonusValues][0] ?? (session.players.length === 4 ? 30 : 40));
  const [replay, setReplay] = useState<number | null>(null);
  const shown = replay !== null ? session.games[replay] : undefined;
  if (shown)
    return (
      <SkatReplay
        report={shown.report}
        names={shown.seatPlayers.map((p) => session.players[p]!.name)}
        deck={deck}
        title={`Spiel ${replay! + 1} ansehen`}
        onClose={() => setReplay(null)}
      />
    );
  return (
    <Dialog title="Spielliste" wide onClose={onClose}>
      {rows.length === 0 ? (
        <p>Noch keine Spiele.</p>
      ) : (
        <div className="sheet-wrap">
          <table className="sheet">
            <thead>
              <tr>
                <th scope="col">Nr.</th>
                <th scope="col">Spiel</th>
                <th scope="col">
                  <span className="sr-only">Ansehen</span>
                </th>
                {session.players.map((p, i) => (
                  <th key={i} scope="col">
                    {p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.no}>
                  <td>{r.no}</td>
                  <td>
                    {r.label}
                    {r.bock > 1 && <span className="small"> · Bock ×{r.bock}</span>}
                  </td>
                  <td>
                    <button className="link replay-btn" aria-label={`Spiel ${r.no} ansehen`} title="Spiel ansehen" onClick={() => setReplay(r.no - 1)}>
                      ▶
                    </button>
                  </td>
                  {r.entries.map((e, i) => {
                    if (e !== null) sums[i]! += e;
                    return (
                      <td key={i} className={e === null ? 'empty' : e < 0 ? 'minus' : 'plus'}>
                        {e === null ? '' : minus(sums[i]!)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={3}>
                  Summe Spielwerte
                </th>
                {sums.map((v, i) => (
                  <td key={i}>{minus(v)}</td>
                ))}
              </tr>
              {sf && (
                <>
                  <tr>
                    <th scope="row" colSpan={3}>
                      Gewonnen / verloren
                    </th>
                    {wl.map((x, i) => (
                      <td key={i}>
                        {x.won} / {x.lost}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row" colSpan={3}>
                      (Gewonnen − verloren) × 50
                    </th>
                    {wl.map((x, i) => (
                      <td key={i}>{signed((x.won - x.lost) * 50)}</td>
                    ))}
                  </tr>
                  {partners && (
                    <tr>
                      <th scope="row" colSpan={3}>
                        Als Partner (gewonnen − verloren) × 25
                      </th>
                      {asPartner.map((x, i) => (
                        <td key={i}>{signed((x.won - x.lost) * 25)}</td>
                      ))}
                    </tr>
                  )}
                  <tr>
                    <th scope="row" colSpan={3}>
                      {bonus === null ? 'Prämie für verlorene Spiele der anderen' : `Verlorene Spiele der anderen × ${bonus}`}
                    </th>
                    {bonusOf.map((v, i) => (
                      <td key={i}>{signed(v)}</td>
                    ))}
                  </tr>
                </>
              )}
              <tr className="total">
                <th scope="row" colSpan={3}>
                  {sf ? 'Wertung (Seeger-Fabian)' : 'Wertung'}
                </th>
                {session.totals.map((v, i) => (
                  <td key={i}>{minus(v)}</td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <p className="small">
        In der Liste steht beim Alleinspieler die laufende Summe seiner Spielwerte; verlorene Spiele zählen doppelt negativ.{partners && ' Der Partner bekommt die Hälfte.'} Beim Ramsch werden die Minuspunkte beim Verlierer eingetragen.
      </p>
      <div className="row end">
        <button className="primary" onClick={onClose}>
          Schließen
        </button>
      </div>
    </Dialog>
  );
}
