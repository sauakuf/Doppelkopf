// Service Worker (beim Build erzeugt aus src/sw-template.js): speichert die App beim ersten Besuch
// vollständig, danach läuft sie auch ohne Internet. Neue Versionen werden im Hintergrund geladen und
// beim nächsten Start aktiv.
const VERSION = '__VERSION__';
const FILES = __FILES__;
const CACHE = `doppelkopf-${VERSION}`;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('doppelkopf-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  // Seitenaufrufe: zuerst das Netz (frische Version), ohne Netz die gespeicherte Startseite.
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(() => caches.match('./', { ignoreSearch: true }).then((r) => r || caches.match('./index.html'))));
    return;
  }
  // Alles andere (Skripte, Karten, Schriften): aus dem Speicher, sonst aus dem Netz.
  event.respondWith(caches.match(req, { ignoreSearch: true }).then((r) => r || fetch(req)));
});
