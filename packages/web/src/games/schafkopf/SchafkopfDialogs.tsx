/** Dialoge für Schafkopf: neue Runde, Regeln, Spielliste und Regeln lernen. */
import { useState } from 'react';
import { parseCardId } from '@doppelkopf/skat-engine';
import { type RuleSet, type SchafkopfLevel, type SessionState, PLAYERS, SCHAFKOPF_LEVELS } from '@doppelkopf/schafkopf-engine';
import { BroadHead } from '../../components/BroadHead';
import { BotPicks } from '../../components/BotPicks';
import { Dialog } from '../../components/Dialog';
import { RematchCheck } from '../../components/Rematch';
import { RuleSetBar } from '../../components/RuleSetBar';
import { Check, Select, labelled } from '../../components/Field';
import { signed } from '../../format';
import { useBroad } from '../../hooks';
import type { SkatDeck } from '../skat/cards';
import { CardImg } from './SchafkopfScreen';
import { LEVEL_LABEL, LEVEL_TEXT, cardLabel, contractLabel, highNames } from './labels';
import { ROUND_CHOICES, type SchafkopfOptions, loadSetup, sanitizeRules, saveSetup } from './table';

export const LevelSelect = ({ level, onChange }: { level: SchafkopfLevel; onChange: (l: SchafkopfLevel) => void }) => <Select value={level} options={labelled(SCHAFKOPF_LEVELS, LEVEL_LABEL, LEVEL_TEXT)} onChange={onChange} />;

export function RoundsField({ rounds, onChange }: { rounds: number; onChange: (n: number) => void }) {
  return (
    <label className="field">
      Runden
      <Select value={rounds} options={ROUND_CHOICES.map((n) => [n, `${n} (${n * PLAYERS} Spiele)`])} onChange={onChange} />
    </label>
  );
}

export function RulesFields({ rules, onChange }: { rules: RuleSet; onChange: (r: RuleSet) => void }) {
  const set = (p: Partial<RuleSet>) => onChange({ ...rules, ...p });
  return (
    <div className="rule-form">
      <div className="rules-main">
        <RuleSetBar game="schafkopf" rules={rules} clean={sanitizeRules} onApply={onChange} />
        <label className="field">
          Wenn alle passen
          <Select value={rules.allPass} options={[['neu', 'neu geben'], ['ramsch', 'Ramsch spielen']]} onChange={(allPass) => set({ allPass })} />
        </label>
        <label className="field">
          Tarif
          <Select value={rules.soloValue} options={[[50, 'Rufspiel 10, Solo 50'], [20, 'Rufspiel 10, Solo 20']]} onChange={(soloValue) => set({ soloValue })} />
        </label>
        <Check checked={rules.kontra} onChange={(kontra) => set({ kontra })}>Kontra und Re</Check>
        <Check checked={rules.geier} hint="wie Wenz, aber die Ober bzw. Damen sind Trumpf" onChange={(geier) => set({ geier })}>Geier erlaubt</Check>
        <RematchCheck checked={rules.rematch} onChange={(rematch) => set({ rematch })} />
      </div>
    </div>
  );
}

export function SchafkopfSetup({ onStart, onCancel }: { onStart: (o: SchafkopfOptions) => void; onCancel: () => void }) {
  const [o, setO] = useState(loadSetup);
  const broad = useBroad();
  const ends = <p className="small">Die laufende Runde wird dabei beendet.</p>;
  return (
    <Dialog title="Neue Runde Schafkopf" wide={broad && 'broad'} onClose={onCancel}>
      <form
        className="wide-form"
        onSubmit={(e) => {
          e.preventDefault();
          saveSetup(o);
          onStart(o);
        }}
      >
        <p>Du spielst zu viert mit drei Computern. Eine Runde heißt: jeder gibt einmal.</p>
        <section>
          <BroadHead>Tisch</BroadHead>
          <RoundsField rounds={o.rounds} onChange={(rounds) => setO({ ...o, rounds })} />
        </section>
        <section>
          <h3 className="sub">Computergegner</h3>
          <BotPicks names={['links', 'gegenüber', 'rechts']} level={{ values: o.levels, options: labelled(SCHAFKOPF_LEVELS, LEVEL_LABEL, LEVEL_TEXT), onChange: (levels) => setO({ ...o, levels }) }} />
          <details className="levels-help">
            <summary>Was bedeuten die Stärken?</summary>
            <ul className="small levels">
              {SCHAFKOPF_LEVELS.map((l) => (
                <li key={l}>
                  <b>{LEVEL_LABEL[l]}:</b> {LEVEL_TEXT[l]}
                </li>
              ))}
            </ul>
          </details>
        </section>
        <h3 className="sub rules-head">Regeln</h3>
        <RulesFields rules={o.rules} onChange={(rules) => setO({ ...o, rules })} />
        {!broad && ends}
        <div className="row end sticky-foot">
          {broad && ends}
          <button type="button" onClick={onCancel}>
            Abbrechen
          </button>
          <button className="primary" type="submit">
            Mischen und geben
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function SheetDialog({ session, me = 0, deck, onClose }: { session: SessionState; me?: number; deck: SkatDeck; onClose: () => void }) {
  const cell = (n: number, i: number) => (
    <td key={i} className={n < 0 ? 'minus' : ''}>
      {n ? signed(n) : '0'}
    </td>
  );
  return (
    <Dialog title="Spielliste" wide onClose={onClose}>
      {session.games.length === 0 ? (
        <p>Noch keine Spiele.</p>
      ) : (
        <div className="sheet-wrap">
          <table className="sheet">
            <thead>
              <tr>
                <th>Nr.</th>
                <th>Spiel</th>
                {session.players.map((p, i) => (
                  <th key={i}>{i === me ? 'Du' : p.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {session.games.map((g, i) => (
                <tr key={i}>
                  <td>{i + 1}</td>
                  <td>{g.contract ? `${contractLabel(g.contract, deck)}${g.won ? '' : ' (verloren)'}` : g.type === 'ramsch' ? 'Ramsch' : 'alle passen'}</td>
                  {g.scores.map(cell)}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="total">
                <th />
                <th>Summe</th>
                {session.totals.map(cell)}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <div className="row end">
        <button className="primary" onClick={onClose}>
          Schließen
        </button>
      </div>
    </Dialog>
  );
}

function Cards({ ids, deck }: { ids: string; deck: SkatDeck }) {
  return (
    <div className="lesson-cards fan">
      {ids.split(' ').map((id) => (
        <span key={id} role="img" aria-label={cardLabel(parseCardId(id), deck)}>
          <CardImg card={parseCardId(id)} deck={deck} />
        </span>
      ))}
    </div>
  );
}

/** Kurze Einführung, beim ersten Mal von selbst und später über das Zahnrad-Menü. */
export function RulesDialog({ deck, onClose, onPractice }: { deck: SkatDeck; onClose: () => void; onPractice?: () => void }) {
  const { ober, unter, ass, dasAss, einAss, gerufen } = highNames(deck);
  const kreuz = cardLabel({ suit: 'kreuz', rank: 'A' }, deck);
  return (
    <Dialog title="Schafkopf: die Regeln" wide onClose={onClose}>
      <p>Vier Spieler, 32 Karten, jeder bekommt acht. Gezählt werden Augen wie bei Skat: {ass} 11, Zehn 10, König 4, {deck === 'deutsch' ? 'Ober 3, Unter 2' : 'Dame 3, Bube 2'}. Wer spielt, braucht 61 von 120 Augen.</p>
      <h3 className="sub">Trumpf</h3>
      <p>Im Rufspiel sind alle {ober}, alle {unter} und Herz Trumpf, von hoch nach niedrig:</p>
      <Cards deck={deck} ids="kreuz-D pik-D herz-D karo-D kreuz-B pik-B herz-B karo-B herz-A herz-10 herz-K herz-9 herz-8 herz-7" />
      <p>In den anderen Farben gilt: {ass}, Zehn, König, Neun, Acht, Sieben. Man muss bedienen; Trumpf zählt dabei als eigene Farbe.</p>
      <h3 className="sub">Ansagen</h3>
      <p>Links vom Geber geht es los, reihum sagt jeder einmal „weiter“ oder ein Spiel. Wer später dran ist, muss höher gehen: Rufspiel, Wenz, Solo, und darüber dieselben Spiele als Tout.</p>
      <ul>
        <li>
          <b>Rufspiel:</b> Du rufst {einAss} außer Herz, zum Beispiel {kreuz}. Wer diese Karte hat, spielt heimlich mit dir. Du brauchst selbst eine andere Karte der Farbe, die kein Trumpf ist.
        </li>
        <li>
          <b>Wenz:</b> Du allein gegen drei, nur die vier {unter} sind Trumpf.
        </li>
        <li>
          <b>Solo:</b> Du allein gegen drei, {ober}, {unter} und eine Farbe deiner Wahl sind Trumpf.
        </li>
        <li>
          <b>Tout:</b> Wenz oder Solo, in dem du alle Stiche machen musst. Zählt doppelt.
        </li>
      </ul>
      <h3 className="sub">{gerufen}</h3>
      <p>Spielt jemand die gerufene Farbe an, muss {dasAss} fallen, und der Partner ist bekannt. Vorher darf er die Karte nicht abwerfen. Selbst muss er die Farbe mit ihr anspielen, außer er hat mindestens vier Karten der Farbe: Dann darf er mit einer kleineren „davonlaufen“.</p>
      <h3 className="sub">Punkte</h3>
      <p>
        Ein Rufspiel zählt 10, ein Wenz oder Solo 50 (oder 20, je nach Tarif). Dazu je 10 für Schneider (der Spieler verliert mit höchstens 30 Augen oder seine Gegner bleiben unter 30), Schwarz (kein Stich) und jeden Laufenden: So heißen die höchsten Trümpfe ohne Lücke auf einer Seite, ab drei Stück, im Wenz ab zwei. Wer allein spielt, bekommt oder zahlt an alle drei.
      </p>
      <p>
        <b>Kontra</b> dürfen die Gegner sagen, bevor sie ihre erste Karte legen, der Spieler oder sein Partner antwortet mit <b>Re</b>. Beides verdoppelt.
      </p>
      <h3 className="sub">Hausregeln</h3>
      <p>
        Beides könnt ihr vor der Runde einschalten. <b>Geier</b> geht wie Wenz, nur sind die vier {ober} Trumpf; in der Rangfolge steht er zwischen Rufspiel und Wenz. <b>Ramsch</b> wird gespielt, wenn alle passen: Jeder spielt für sich, Trumpf wie im Rufspiel. Wer die meisten Augen hat, zahlt jedem 10, und jeder Mitspieler ganz ohne Stich verdoppelt das.
      </p>
      <div className="row end sticky-foot">
        {onPractice && <button onClick={onPractice}>Übungsspiel starten</button>}
        <button className="primary" onClick={onClose}>
          Alles klar
        </button>
      </div>
    </Dialog>
  );
}
