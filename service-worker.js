// Service worker sederhana untuk ikii05_
// - Cache-first : aset statis (shell + CDN Tailwind)
// - Network-first: request lain milik situs sendiri (fallback ke cache saat offline)
// - Tidak pernah menyentuh: API (tikwm, cobalt, allorigins, corsproxy, codetabs, nexoracle),
//   file video/audio/gambar hasil unduhan, blob:, dan request non-GET.
const CACHE = 'ikii05-v1';
const TAILWIND = 'https://cdn.tailwindcss.com/3.4.17';
const SHELL = ['./index.html', './manifest.json', './icons/icon-192.png', './icons/icon-512.png'];

const API_HOSTS = /(tikwm\.com|cobalt|co\.wuk\.sh|allorigins|corsproxy|codetabs|nexoracle)/i;
const MEDIA_EXT = /\.(mp4|webm|mov|m4v|mp3|m4a|aac|ogg|opus|wav|flac|jpe?g|webp|gif|avif)(\?|$)/i;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL);
    // CDN lintas-origin: simpan sebagai opaque; gagal tidak boleh membatalkan instalasi
    try { await cache.add(new Request(TAILWIND, { mode: 'no-cors' })); } catch (e) { /* abaikan */ }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

function isStatic(url) {
  if (url.href === TAILWIND) return true;
  if (url.origin !== self.location.origin) return false;
  return /\.(png|ico|svg|css|js|json|woff2?)$/i.test(url.pathname) && !/service-worker\.js$/.test(url.pathname);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;                                   // POST (Cobalt) dll: biarkan lewat
  const url = new URL(req.url);
  if (!/^https?:$/.test(url.protocol)) return;                        // blob:, data:, dll
  if (API_HOSTS.test(url.hostname) || API_HOSTS.test(url.href)) return;   // API & proxy: jangan cache
  if (MEDIA_EXT.test(url.pathname) && url.origin !== self.location.origin) return;   // file media
  if (req.headers.has('range')) return;                               // streaming video

  // Cache-first untuk aset statis
  if (isStatic(url)) {
    event.respondWith((async () => {
      const hit = await caches.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res && (res.ok || res.type === 'opaque')) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    })());
    return;
  }

  // Network-first untuk sisanya (termasuk halaman utama), hanya milik situs sendiri
  if (url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    } catch (e) {
      const hit = await caches.match(req);
      if (hit) return hit;
      if (req.mode === 'navigate') {
        const shell = await caches.match('./index.html');
        if (shell) return shell;
      }
      throw e;
    }
  })());
});
