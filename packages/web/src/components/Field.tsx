/** Bausteine für Formulare: Auswahlliste und Häkchen, gemeinsam für alle Spiele. */
import type { ReactNode, SelectHTMLAttributes } from 'react';

export type Option<T> = readonly [value: T, text: ReactNode, disabled?: boolean];

/** Einträge aus einer Liste und ihren Beschriftungen. */
export const labelled = <T extends string>(keys: readonly T[], labels: Record<T, string>): Option<T>[] => keys.map((k) => [k, labels[k]]);

/** Kopie von `list` mit `x` an Stelle `i`. */
export const setAt = <T,>(list: readonly T[], i: number, x: T): T[] => list.map((y, j) => (j === i ? x : y));

/** Auswahlliste, die den Wert so zurückgibt, wie er in `options` steht (Zahl bleibt Zahl, `null` bleibt `null`). */
export function Select<T extends string | number | null>({
  value,
  options,
  onChange,
  ...rest
}: { value: T; options: readonly Option<T>[]; onChange: (v: T) => void } & Omit<SelectHTMLAttributes<HTMLSelectElement>, 'value' | 'onChange'>) {
  const id = (v: T) => String(v ?? '');
  return (
    <select
      {...rest}
      value={id(value)}
      onChange={(e) => {
        const picked = options.find(([v]) => id(v) === e.target.value);
        if (picked) onChange(picked[0]);
      }}
    >
      {options.map(([v, text, disabled]) => (
        <option key={id(v)} value={id(v)} disabled={disabled}>
          {text}
        </option>
      ))}
    </select>
  );
}

/** Häkchen mit Beschriftung; `hint` steht klein in Klammern dahinter. */
export function Check({ checked, onChange, disabled, hint, className = '', children }: { checked: boolean; onChange: (on: boolean) => void; disabled?: boolean; hint?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <label className={`check ${className} ${disabled ? 'off' : ''}`.trim()}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {children}
        {hint && <span className="small"> ({hint})</span>}
      </span>
    </label>
  );
}
