/* Degen Pig service worker: lets the game open with no signal and be installed as an app.
   - The game page: always tries the network first (so a new deploy shows up right away), and falls back to the saved copy offline.
   - Pictures, icons, dice, tables, badges and fonts: shown from the saved copy at once and refreshed quietly in the background.
   - Never touched: /api, the live table websockets, the admin page, Stripe/Supabase, videos, and anything that is not a GET.
   Bump VERSION to throw away every saved copy. */
const VERSION = 'v1';
const SHELL = 'dp-shell-' + VERSION;
const FILES = 'dp-files-' + VERSION;
const SHELL_URLS = ['/', '/manifest.webmanifest', '/favicon.svg', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png'];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_URLS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('dp-') && k !== SHELL && k !== FILES).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  const sameSite = url.origin === self.location.origin;
  if (!sameSite && !FONT_HOSTS.includes(url.hostname)) return;
  if (sameSite && (url.pathname.startsWith('/api/') || url.pathname.startsWith('/ws/') || url.pathname.startsWith('/admin') || url.pathname.startsWith('/dev/') || url.pathname === '/sw.js')) return;
  if (sameSite && /\.(mp4|webm|mov)$/i.test(url.pathname)) return;

  if (req.mode === 'navigate') {
    /* only the game page itself is saved; legal pages etc. just go to the network */
    if (url.pathname !== '/' && url.pathname !== '/index.html') return;
    e.respondWith(
      fetch(req).then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(SHELL).then(c => c.put('/', copy)); }
        return res;
      }).catch(() => caches.match('/'))
    );
    return;
  }

  e.respondWith(
    caches.open(FILES).then(cache =>
      cache.match(req).then(hit => {
        const refresh = fetch(req).then(res => {
          if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
          return res;
        }).catch(() => hit);
        return hit || refresh;
      })
    )
  );
});
