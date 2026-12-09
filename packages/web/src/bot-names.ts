/**
 * Namen der Computergegner: Adjektiv und Tier mit gleichem Anfangslaut, z. B. „Wildes Wiesel“.
 * Jede Spielrunde bekommt neue, verschiedene Namen.
 */
export const BOT_NAMES: readonly string[] = [
  'Wildes Wiesel',
  'Waschechter Waschbär',
  'Fluffiger Flamingo',
  'Flauschiger Fuchs',
  'Pfiffiger Pinguin',
  'Kecke Krabbe',
  'Mutiger Maulwurf',
  'Listige Libelle',
  'Dösender Dachs',
  'Hüpfendes Huhn',
  'Freche Fledermaus',
  'Gemütliches Gürteltier',
  'Schlaue Schnecke',
  'Tapferer Tapir',
  'Kichernde Kuh',
  'Brummiger Bär',
  'Eitler Esel',
  'Zappelige Ziege',
  'Rasante Robbe',
  'Lässiges Lama',
  'Pummeliger Panda',
  'Sture Stute',
  'Kesse Krähe',
  'Listiger Luchs',
  'Mutiges Murmeltier',
  'Rasantes Rentier',
  'Erhabener Elch',
  'Beherzter Biber',
  'Gewiefter Gecko',
  'Hurtiger Hase',
  'Kühnes Känguru',
  'Emsiges Eichhörnchen',
  'Sanfte Seekuh',
  'Zackiger Zaunkönig',
];

/** `n` verschiedene Namen, zufällig gezogen. Namen aus `taken` (z. B. Menschen am Tisch) werden ausgelassen. */
export function randomBotNames(n: number, taken: readonly string[] = [], rand: () => number = Math.random): string[] {
  const lower = new Set(taken.map((t) => t.trim().toLowerCase()));
  const pool = BOT_NAMES.filter((x) => !lower.has(x.toLowerCase()));
  const out: string[] = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]!);
  return out;
}
