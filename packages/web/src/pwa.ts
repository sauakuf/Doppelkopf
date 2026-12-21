import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';

/**
 * Smartphone-App (PWA): Service Worker anmelden, Installation anbieten, neue Versionen melden.
 * Nur in einer echten Seite über https (oder localhost), nicht eingebettet (z. B. als Artifact).
 */

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: InstallPromptEvent | null = null;
let waiting: ServiceWorker | null = null;
/** Sitzt dieser Tab gerade an einem Online-Tisch? Dann nie neu laden: Beim Gastgeber wäre das Spiel weg. */
let onlineTable = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

const topLevel = (): boolean => {
  try {
    return window.self === window.top;
  } catch {
    return false;
  }
};

/** So oft fragt eine offene Seite nach einer neuen Version (sw.js, eine kleine Datei ohne Worker-Aufruf). */
const UPDATE_CHECK_MS = 10 * 60_000;

/** Vom App-Rahmen gemeldet: Online-Tisch offen (auch im Warteraum) oder wieder verlassen. */
export function setOnlineTable(on: boolean): void {
  if (onlineTable === on) return;
  onlineTable = on;
  emit();
}

/** Läuft die Seite als installierte App (ohne Browserleiste)? */
const isStandalone = (): boolean =>
  typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true);

/** iPhone/iPad: dort gibt es keinen Installieren-Dialog, nur „Teilen → Zum Home-Bildschirm“. */
const isIOS = (): boolean => typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent);

export function setupPwa(): void {
  // In der Android-/iOS-App (Capacitor) liegt alles schon im Paket: kein Service Worker, kein Installieren.
  if (typeof window === 'undefined' || !topLevel() || Capacitor.isNativePlatform()) return;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    emit();
  });
  const secure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (!('serviceWorker' in navigator) || !secure || !import.meta.env.PROD) return;
  navigator.serviceWorker
    .register('./sw.js')
    .then((reg) => {
      const track = (sw: ServiceWorker | null) => {
        if (!sw) return;
        const check = () => {
          // Nur melden, wenn schon eine Version läuft (beim allerersten Besuch ist nichts zu aktualisieren).
          if (sw.state === 'installed' && navigator.serviceWorker.controller) {
            waiting = sw;
            emit();
          }
        };
        check();
        sw.addEventListener('statechange', check);
      };
      track(reg.waiting);
      reg.addEventListener('updatefound', () => track(reg.installing));
      // Von selbst prüft der Browser nur beim Laden der Seite; wer lange spielt, erführe sonst nichts.
      const look = () => void reg.update().catch(() => undefined);
      setInterval(look, UPDATE_CHECK_MS);
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && look());
    })
    .catch(() => {
      // Ohne Service Worker läuft die Seite einfach online weiter.
    });
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Auch ein anderer Tab kann die neue Version aktiviert haben: Ein Online-Tisch läuft dann hier weiter.
    if (reloaded || !waiting || onlineTable) return;
    reloaded = true;
    location.reload();
  });
}

/** Zustand für die Oberfläche: Installation möglich, neue Version bereit. */
export function usePwa() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const l = () => setTick((t) => t + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return {
    canInstall: deferred !== null,
    /** Auf dem iPhone muss man selbst „Zum Home-Bildschirm“ wählen. */
    iosHint: isIOS() && !isStandalone() && topLevel() && !Capacitor.isNativePlatform(),
    install: async () => {
      if (!deferred) return;
      await deferred.prompt();
      await deferred.userChoice.catch(() => null);
      deferred = null;
      emit();
    },
    updateReady: waiting !== null,
    onlineTable,
    applyUpdate: () => {
      // Schon aktiv (über einen anderen Tab): Dann genügt neu laden.
      if (waiting && waiting.state !== 'installed') location.reload();
      else waiting?.postMessage('skipWaiting');
    },
  };
}
