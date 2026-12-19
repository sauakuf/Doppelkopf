import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config';

// Einige Tests spielen ganze Partien durch (Tutorial, Bots); auf den
// CI-Rechnern dauert das mit Vitest 5 knapp über den Standard von 5 Sekunden.
export default mergeConfig(viteConfig, defineConfig({ test: { testTimeout: 20_000 } }));
