import { defineConfig } from 'vitest/config';

// Die Bot-Tests spielen ganze Partien durch; auf den CI-Rechnern dauert das
// mit Vitest 5 knapp über den Standard von 5 Sekunden.
export default defineConfig({
  test: { testTimeout: 20_000 },
});
