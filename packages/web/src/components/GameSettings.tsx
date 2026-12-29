import { BOT_LEVELS, type BotLevel } from '@doppelkopf/engine';
import { type TableControl, levelTargets, nextLevelOf } from '../useTable';
import { Select, labelled } from './Field';
import { LEVEL_HINT, LEVEL_LABEL, LevelSelect } from './Setup';

/** Online mit anderen Menschen: Die Spielstärke ändert sich nur per Abstimmung (alle verbundenen Menschen dafür). */
export const levelByVote = (ctl: TableControl, alone: boolean): boolean => !!ctl.proposeLevel && (!!ctl.remote || !alone);

/** Einstellungen für das laufende Spiel: Tempo und Spielstärke der Computer (`levels`: nicht im Tutorial und beim Blatt des Tages). */
export function GameSettings({ ctl, alone, levels }: { ctl: TableControl; alone: boolean; levels: boolean }) {
  const { table } = ctl;
  const byVote = levelByVote(ctl, alone);
  const bots = levelTargets(table);
  // Allein gegen Computer: Die neue Stärke wird vorgemerkt und gilt ab dem nächsten Geben.
  const setLevel = (target: number, level: BotLevel) => (byVote ? ctl.proposeLevel!(target, level) : ctl.changeLevel(target, level));
  const shownLevel = (i: number): BotLevel => (byVote ? (table.session.players[i]!.level ?? 'mittel') : nextLevelOf(table, i));
  const levelPending = !byVote && bots.some((i) => table.pendingLevels?.[i] !== undefined);
  const botLevels = new Set(bots.map(shownLevel));
  const sameLevel = botLevels.size === 1 ? [...botLevels][0]! : null;
  return (
    <>
      <label className="field">
        Tempo
        <Select value={ctl.speed} options={(['langsam', 'normal', 'schnell'] as const).map((x) => [x, x])} onChange={ctl.setSpeed} />
      </label>
      {levels && (byVote || !ctl.remote) && bots.length > 0 && (
        <>
          <label className="field">
            Spielstärke {bots.length > 1 ? '(alle Computer)' : `(${table.session.players[bots[0]!]!.name})`}
            <Select<BotLevel | null>
              value={sameLevel}
              options={[...(sameLevel === null ? [[null, 'gemischt'] as const] : []), ...labelled(BOT_LEVELS, LEVEL_LABEL, LEVEL_HINT)]}
              onChange={(l) => l && setLevel(bots.length > 1 ? -1 : bots[0]!, l)}
            />
          </label>
          {bots.length > 1 && (
            <details className="levels-each" open={sameLevel === null}>
              <summary>Einzeln einstellen</summary>
              {bots.map((i) => (
                <label key={i} className="field">
                  {table.session.players[i]!.name}
                  <LevelSelect level={shownLevel(i)} onChange={(l) => setLevel(i, l)} />
                </label>
              ))}
            </details>
          )}
          {!byVote && (
            <p className="field-note">
              {levelPending ? 'Die neue Spielstärke gilt ab dem nächsten Geben; dieses Spiel läuft noch mit der bisherigen.' : 'Eine Änderung gilt ab dem nächsten Geben. Auch über die Stärke neben dem Namen am Tisch.'}
            </p>
          )}
          {byVote && (
            <p className="field-note">
              {ctl.levelVote ? 'Eine Abstimmung über die Spielstärke läuft gerade.' : 'Am Online-Tisch wird abgestimmt: Die neue Spielstärke gilt, sobald alle verbundenen Mitspieler zustimmen.'}
            </p>
          )}
        </>
      )}
    </>
  );
}
