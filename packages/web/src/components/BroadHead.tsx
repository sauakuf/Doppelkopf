import { useBroad } from '../hooks';

/** Überschrift einer Spalte, die es nur am Computer gibt: Am Handy stehen die Felder ohne sie untereinander. */
export function BroadHead({ children }: { children: string }) {
  return useBroad() ? <h3 className="sub">{children}</h3> : null;
}
