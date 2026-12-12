import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Android- und iOS-App: derselbe Build (dist/) wie im Browser, eingebettet in eine native Hülle.
 * Die App-Kennung ist vorläufig; vor dem ersten Store-Upload festlegen (später nicht mehr änderbar).
 */
const config: CapacitorConfig = {
  appId: 'app.doppelkopf.spiel',
  appName: 'Doppelkopf',
  webDir: 'dist',
  backgroundColor: '#123726',
  android: { backgroundColor: '#123726' },
  ios: { backgroundColor: '#123726', contentInset: 'never' },
};

export default config;
