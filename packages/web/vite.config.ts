import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative Pfade (base './'), damit derselbe Build im Browser, als Artifact und später in Capacitor läuft.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { target: 'es2020' },
});
