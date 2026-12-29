/* CDM-MB Qualidade — service worker da casca (pacote P2)
   Objetivo: instalar como app e abrir sem internet.
   Estratégia: rede primeiro para HTML/CSS/JS (atualização chega na hora),
   cache como reserva offline. Dados do Supabase nunca passam por aqui:
   lançar continua precisando de conexão. */
const CACHE = 'cdm-mb-qualidade-v1';
const CASCA = [
  './',
  './index.html',
  './css/styles.css',
  './js/config.js',
  './js/seed-data.js',
  './js/app.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(CASCA))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase/CDN: direto na rede
  event.respondWith(
    fetch(req)
      .then((resp) => {
        if (resp.ok) {
          const copia = resp.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copia));
        }
        return resp;
      })
      .catch(() => caches.match(req, { ignoreSearch: true })
        .then((hit) => hit || caches.match('./index.html')))
  );
});
