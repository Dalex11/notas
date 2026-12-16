/* Service worker: funciona sin conexión (caché de la app) y recibe notificaciones push de Firebase. */
const CACHE = 'mipanel-v13';
const SHELL = ['./', 'index.html', 'css/app.css', 'css/tema-magno.css', 'js/config.js', 'js/app.js', 'js/ui.js', 'js/store.js', 'js/finanzas.js', 'js/agenda.js',
  'js/notify.js', 'js/ajustes.js', 'js/importar.js', 'js/reportes.js', 'js/editar.js', 'js/grupos.js', 'js/deudas.js', 'js/cuentas.js', 'js/resumen.js', 'js/demo.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => Promise.allSettled(SHELL.map((u) => c.add(u)))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// Red primero para archivos propios (así ves siempre la última versión), caché si no hay conexión.
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.origin === location.origin) {
    e.respondWith(fetch(e.request).then((r) => { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
  } else if (u.hostname === 'www.gstatic.com' || u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') { // SDK de Firebase y fuentes: caché primero
    e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request).then((res) => { const cp = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); return res; })));
  }
});

// ---- Push (Firebase Cloud Messaging) ----
try {
  importScripts('js/config.js');
  const cfg = self.APP_CONFIG;
  if (cfg?.firebase?.apiKey) {
    const v = cfg.firebaseVersion || '10.14.1';
    importScripts(`https://www.gstatic.com/firebasejs/${v}/firebase-app-compat.js`, `https://www.gstatic.com/firebasejs/${v}/firebase-messaging-compat.js`);
    firebase.initializeApp(cfg.firebase);
    firebase.messaging(); // muestra automáticamente las notificaciones enviadas por el Apps Script
  }
} catch (e) { console.warn('push no disponible', e); }

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = e.notification.data?.url || e.notification.data?.FCM_MSG?.notification?.click_action || './#/hoy';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    const c = cs.find((x) => x.url.startsWith(self.registration.scope));
    if (c) { c.focus(); return c.navigate ? c.navigate(new URL(url, self.registration.scope).href) : null; }
    return self.clients.openWindow(new URL(url, self.registration.scope).href);
  }));
});
