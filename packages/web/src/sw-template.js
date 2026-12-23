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
  // Alles andere (Skripte, Karten, Schriften): aus dem Speicher, sonst aus dem Netz. Was erst bei Bedarf
  // kommt (Vierfarbenblatt), wird beim ersten Laden gespeichert und geht danach auch offline.
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(
      (r) =>
        r ||
        fetch(req).then((res) => {
          if (res.ok && new URL(req.url).pathname.includes('/cards4/')) {
            const copy = res.clone();
            event.waitUntil(caches.open(CACHE).then((c) => c.put(req, copy)));
          }
          return res;
        }),
    ),
  );
});

// Benachrichtigungen (Web Push, nur wenn in den Einstellungen eingeschaltet; siehe src/push.ts und server/push.ts).
self.addEventListener('push', (event) => {
  let m = {};
  try {
    m = event.data ? event.data.json() : {};
  } catch {
    m = {};
  }
  const title = m.title || 'Doppelkopf';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: m.body || 'Am Tisch wartet man auf dich.',
      tag: m.tag || 'doppelkopf',
      renotify: true,
      icon: './icons/icon-192.png',
      badge: './icons/favicon-32.png',
      data: { code: m.code || '', url: m.url || '' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // Einladung an einen Tisch: Der Link (…?tisch=CODE) kommt vom Server, geöffnet wird nur die eigene App.
  const url = String((event.notification.data || {}).url || '');
  const table = url.startsWith('./?tisch=') ? url : '';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      // Offenen Tab (mit dem Tisch) nach vorn holen, sonst die App öffnen.
      const open = list.find((c) => new URL(c.url).origin === self.location.origin);
      if (!open) return self.clients.openWindow(table || './');
      // Die offene App entscheidet selbst: Wer schon online spielt, wird nicht vom Tisch geholt.
      if (table) open.postMessage({ type: 'einladung', url: table });
      return open.focus();
    }),
  );
});
