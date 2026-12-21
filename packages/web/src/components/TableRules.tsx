import type { Table } from '../useTable';
import { rulesSummary } from '../rules';
import { rulesName } from '../own-rules';
import { myPlayer, playerName } from '../table-info';
import { sitOutRule } from './Setup';
import { Dialog } from './Dialog';

/** Wer am Tisch Hilfen bekommt (Gewinnchance, Tipps), als Textzeilen. */
function helpLines(t: Table): string[] {
  const r = t.session.settings.rules;
  const names = (ps: number[] | undefined) => (ps ?? []).filter((p) => p < t.session.players.length).map((p) => playerName(t, p));
  const chance = names(r.winChancePlayers);
  const tips = names(r.tipsPlayers);
  return [...(r.revoke ? ['Falsch bedienen ist erlaubt. Wer es bemerkt, ruft „Falsch bedient!“ (unten bei deiner Hand).'] : []), `Tipps: ${tips.length ? tips.join(', ') : 'für niemanden'}`, `Gewinnchance bei der Solowahl: ${chance.length ? chance.join(', ') : 'für niemanden'}`];
}

/** Online: Beim Start sehen alle die Regeln des Tisches und wer Hilfen bekommt. */
export function TableRulesIntro({ table, onClose }: { table: Table; onClose: () => void }) {
  const r = table.session.settings.rules;
  const preset = rulesName(r, table.session.players[0]?.name ?? 'Gastgeber', myPlayer(table) === 0);
  return (
    <Dialog title="Regeln dieses Tisches" onClose={onClose}>
      <p>
        Gespielt wird nach <b>{preset}</b>.
      </p>
      <ul className="small">
        {table.session.players.length > 4 && <li>Ihr seid zu {['fünft', 'sechst', 'siebt'][table.session.players.length - 5]}. {sitOutRule(table.session.players.length)}</li>}
        {helpLines(table).map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      <details>
        <summary>Alle Regeln</summary>
        <ul className="small rules-summary">
          {rulesSummary(r).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </details>
      <div className="row end">
        <button className="primary" autoFocus onClick={onClose}>
          Los geht’s
        </button>
      </div>
    </Dialog>
  );
}
