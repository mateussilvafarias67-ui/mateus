const CACHE_PREFIX = 'educonnect-shell-';
const CACHE_NAME = `${CACHE_PREFIX}v18`;
const APP_SHELL = [
  './',
  './educonnect_site_profissional.html',
  './recursos.html',
  './entrar.html',
  './painel-aluno.html',
  './educonnect.js',
  './recursos.js',
  './entrar.js',
  './painel-aluno.js',
  './manifest.webmanifest',
  './supabase-config.js',
  './icons/educonnect-192.png',
  './icons/educonnect-512.png'
];
const APP_SHELL_URLS = APP_SHELL.map(path => new URL(path, self.registration.scope).href);
const APP_SHELL_PATHS = new Set(APP_SHELL_URLS.map(url => new URL(url).pathname));
const PAGE_PATHS = new Set([
  new URL('./', self.registration.scope).pathname,
  new URL('./educonnect_site_profissional.html', self.registration.scope).pathname,
  new URL('./recursos.html', self.registration.scope).pathname,
  new URL('./entrar.html', self.registration.scope).pathname,
  new URL('./painel-aluno.html', self.registration.scope).pathname
]);
const HOME_URL = new URL('./educonnect_site_profissional.html', self.registration.scope).href;

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const requestUrl = new URL(request.url);
  if (request.method !== 'GET' || requestUrl.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    if (!PAGE_PATHS.has(requestUrl.pathname)) return;
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const canonicalUrl = new URL(requestUrl.pathname, self.registration.scope).href;
      try {
        const response = await fetch(request);
        if (response.ok && !requestUrl.search) {
          await cache.put(canonicalUrl, response.clone());
        }
        return response;
      } catch {
        return await cache.match(canonicalUrl) || await cache.match(HOME_URL);
      }
    })());
    return;
  }

  if (!APP_SHELL_PATHS.has(requestUrl.pathname) || requestUrl.search) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(requestUrl.href);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok) await cache.put(requestUrl.href, response.clone());
    return response;
  })());
});
