
const CACHE_NAME = 'eclipse-v1';
const urlsToCache = [
  '/',
  '/index.html',
  '/CSS/style.css',
  '/JS/app.js',
  '/JS/config.js',
  '/Logo/icon-192.png',
  '/Logo/icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(urlsToCache))
  );
  self.skipWaiting();
});

self.addEventListener('fetch', event => {
  event.respondWith(
    caches.match(event.request)
      .then(response => {
        if (response) {
          return response;
        }
        return fetch(event.request);
      })
  );
});
