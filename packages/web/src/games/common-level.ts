/** Die Stärke, die alle Computer am Tisch gemeinsam haben (`undefined` in der Liste: ein Mensch), sonst null. */
export function commonLevel<L extends string>(levels: readonly (L | undefined)[]): L | null {
  const all = [...new Set(levels.filter((l) => l !== undefined))];
  return all.length === 1 ? all[0]! : null;
}
