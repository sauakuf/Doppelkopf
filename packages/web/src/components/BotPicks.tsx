/** Stärke (und Spielweise) der Computer in einem neuen Spiel: eine Wahl für alle, auf Wunsch jeder einzeln. */
import { useState } from 'react';
import { commonLevel } from '../games/common-level';
import { type Option, Select, setAt } from './Field';

/** Eine Eigenschaft der Computer. `values` darf mehr Plätze haben, als gerade am Tisch sitzen. */
export interface BotPick<T extends string> {
  values: readonly T[];
  options: readonly Option<T>[];
  onChange: (values: T[]) => void;
}

/** Vor einem Wechsel der Tischgröße: Haben die `shown` Computer am Tisch alle dasselbe, bekommen es auch die, die dazukommen. */
export function spreadCommon<T extends string>(values: readonly T[], shown: number): T[] {
  const common = commonLevel(values.slice(0, shown));
  return values.map((v) => common ?? v);
}

function AllSelect<T extends string>({ pick, count, label }: { pick: BotPick<T>; count: number; label: string }) {
  const common = commonLevel(pick.values.slice(0, count));
  const mixed: Option<T | null>[] = common === null ? [[null, 'gemischt']] : [];
  return <Select<T | null> aria-label={label} value={common} options={[...mixed, ...pick.options]} onChange={(v) => v && pick.onChange(pick.values.map(() => v))} />;
}

/** `names`: die Computer am Tisch, einer je Platz. */
export function BotPicks<L extends string, S extends string = never>({ names, level, style }: { names: readonly string[]; level: BotPick<L>; style?: BotPick<S> }) {
  const count = names.length;
  // Offen, wenn beim letzten Mal verschieden gewählt wurde. Danach klappt nur noch der Mensch auf und zu.
  const [open, setOpen] = useState(() => [level, style].some((p) => p && commonLevel<string>(p.values.slice(0, count)) === null));
  return (
    <>
      <label className="field">
        Alle Computer
        <AllSelect pick={level} count={count} label="Spielstärke aller Computer" />
        {style && <AllSelect pick={style} count={count} label="Spielweise aller Computer" />}
      </label>
      <details className="levels-each" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary>Einzeln einstellen</summary>
        {names.map((name, i) => (
          <label key={name} className="field">
            {name}
            <Select aria-label={`Spielstärke ${name}`} value={level.values[i]!} options={level.options} onChange={(v) => level.onChange(setAt(level.values, i, v))} />
            {style && <Select aria-label={`Spielweise ${name}`} value={style.values[i]!} options={style.options} onChange={(v) => style.onChange(setAt(style.values, i, v))} />}
          </label>
        ))}
      </details>
    </>
  );
}
