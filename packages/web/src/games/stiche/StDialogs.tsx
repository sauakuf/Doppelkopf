/** Dialoge von „Stiche ansagen“: neue Partie, Regeln und Punkteblatt. */
import { useState } from 'react';
import { type Course, type Rules, type Scoring, BOT_LEVELS, MAX_PLAYERS, MIN_PLAYERS, SCORINGS, TOP_CARDS, coursePlan, topCards } from '@doppelkopf/stiche-engine';
import { Dialog } from '../../components/Dialog';
import { Check, Select, labelled } from '../../components/Field';
import { signed } from '../../format';
import { LEVEL_LABEL, points } from './StBoard';
import { type StOptions, type StTable, loadOptions, saveOptions } from './st-table';

const SCORING_LABEL: Record<Scoring, string> = {
  genau: 'Nur genau zählt (10 + Stiche, sonst 0)',
  stiche: 'Jeder Stich 1 Punkt, genau +10',
  abzug: 'Mit Abzug (genau 10 + Stiche, sonst −2 je Stich daneben)',
};

const courseLabel = (c: Course, top: number): string => {
  const n = coursePlan(c, top).length;
  return c === 'hoch' ? `1 bis ${top} (${n} Spiele)` : c === 'runter' ? `${top} bis 1 (${n} Spiele)` : `1 bis ${top} und zurück (${n} Spiele)`;
};

/** Einstellungen einer Partie, gleich für „Neue Partie“ und den Online-Warteraum. `humans`: Menschen am Tisch. */
export function OptionsFields({ o, humans = 1, onChange }: { o: StOptions; humans?: number; onChange: (o: StOptions) => void }) {
  const set = (p: Partial<StOptions>) => onChange({ ...o, ...p });
  const rule = (p: Partial<Rules>) => set({ rules: { ...o.rules, ...p } });
  const seats = Math.max(o.seats, humans);
  const top = topCards(o.top, seats);
  const sizes = Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => MIN_PLAYERS + i).filter((n) => n >= humans);
  return (
    <>
      <label className="field">
        Spieler am Tisch
        <Select value={seats} options={sizes.map((n) => [n, n === humans ? `${n} (ohne Computer)` : `${n} (davon ${n - humans} Computer)`])} onChange={(n) => set({ seats: n })} />
      </label>
      {seats > humans && (
        <label className="field">
          Stärke der Computer
          <Select value={o.level} options={labelled(BOT_LEVELS, LEVEL_LABEL)} onChange={(level) => set({ level })} />
        </label>
      )}
      <label className="field">
        Meiste Karten je Spieler
        <Select value={o.top} options={TOP_CARDS.map((n) => [n, topCards(n, seats) < n ? `${topCards(n, seats)} (mehr gibt das Blatt nicht her)` : String(n)])} onChange={(n) => set({ top: n })} />
      </label>
      <label className="field">
        Ablauf
        <Select value={o.course} options={(['hoch-runter', 'hoch', 'runter'] as const).map((c) => [c, courseLabel(c, top)])} onChange={(course) => set({ course })} />
      </label>
      <h3 className="sub">Regeln</h3>
      <label className="field">
        Wertung
        <Select value={o.rules.scoring} options={labelled(SCORINGS, SCORING_LABEL)} onChange={(scoring) => rule({ scoring })} />
      </label>
      <Check checked={o.rules.mustMiss} hint="der Letzte darf die Summe nicht passend machen, also liegt immer jemand daneben" onChange={(mustMiss) => rule({ mustMiss })}>
        Ansagen dürfen nicht aufgehen
      </Check>
      <Check checked={o.rules.trump} hint="aus: immer ohne Trumpf" onChange={(trump) => rule({ trump })}>
        Trumpf wird aufgedeckt
      </Check>
    </>
  );
}

export function StSetup({ onStart, onCancel }: { onStart: (o: StOptions) => void; onCancel: () => void }) {
  const [o, setO] = useState(loadOptions);
  return (
    <Dialog title="Neue Partie Stiche ansagen" onClose={onCancel}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveOptions(o);
          onStart(o);
        }}
      >
        <p>Sag vor jedem Spiel an, wie viele Stiche du machst. Punkte gibt es, wenn du genau triffst.</p>
        <OptionsFields o={o} onChange={setO} />
        <div className="row end sticky-foot">
          <button type="button" onClick={onCancel}>
            Abbrechen
          </button>
          <button className="primary" type="submit">
            Austeilen
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function StRules({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="So geht Stiche ansagen" onClose={onClose}>
      <p>
        <b>Ziel:</b> Sag vorher, wie viele Stiche du machst, und triff die Zahl genau. Zu viele Stiche sind so schlecht wie zu wenige.
      </p>
      <ol>
        <li>
          <b>Geben:</b> Gespielt wird mit 52 Karten. Im ersten Spiel bekommt jeder eine Karte, dann werden es immer mehr und danach wieder weniger.
        </li>
        <li>
          <b>Trumpf:</b> Eine Karte wird aufgedeckt. Ihre Farbe ist Trumpf und sticht alle anderen.
        </li>
        <li>
          <b>Ansagen:</b> Reihum sagt jeder seine Stiche an, der Geber zuletzt. Er darf die Summe nicht passend machen, deshalb liegt immer mindestens einer daneben.
        </li>
        <li>
          <b>Spielen:</b> Links vom Geber geht es los. Wer die Farbe hat, muss bedienen. Wer sie nicht hat, legt, was er will. Das Ass ist am höchsten, die Zwei am niedrigsten. Wer den Stich macht, spielt aus.
        </li>
        <li>
          <b>Punkte:</b> Genau getroffen gibt 10 Punkte und 1 Punkt je Stich, auch bei null Stichen. Daneben gibt nichts.
        </li>
      </ol>
      <p className="small">Wertung, Trumpf und Kartenzahl kannst du bei „Neue Partie“ ändern.</p>
      <div className="row end">
        <button className="primary" autoFocus onClick={onClose}>
          Los geht’s
        </button>
      </div>
    </Dialog>
  );
}

/** Alle Spiele der Partie: angesagt, gemacht, Punkte. */
export function StSheet({ table, me = 0, onClose }: { table: StTable; me?: number; onClose: () => void }) {
  return (
    <Dialog title="Punkteblatt" wide onClose={onClose}>
      {table.history.length === 0 ? (
        <p>Noch ist kein Spiel eingetragen.</p>
      ) : (
        <div className="st-sheet">
          <table>
            <thead>
              <tr>
                <th scope="col">Karten</th>
                {table.players.map((p, i) => (
                  <th key={i} scope="col">
                    {i === me ? 'Du' : p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.history.map((h, k) => (
                <tr key={k}>
                  <th scope="row">{h.cards}</th>
                  {h.scores.map((s, i) => (
                    <td key={i} className={h.won[i] === h.bids[i] ? 'hit' : ''}>
                      <b>{signed(s)}</b>
                      <span className="small">
                        {h.won[i]} von {h.bids[i]}
                      </span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Stand</th>
                {table.totals.map((t, i) => (
                  <td key={i}>
                    <b>{points(t)}</b>
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <div className="row end">
        <button onClick={onClose}>Schließen</button>
      </div>
    </Dialog>
  );
}
