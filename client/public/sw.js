// Minimal network-first Service Worker so Samartha Bricks is installable as a PC/Mobile PWA
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  // Always let API and navigation requests go straight to network
  if (event.request.url.includes('/api/')) return;
  event.respondWith(fetch(event.request));
});
