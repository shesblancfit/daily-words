// 인터넷이 없어도 열리게 하고, 있으면 항상 새 버전을 받는다
const C = 'words-2';
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(['./', 'app.js', 'words.js', 'idioms.js', 'exam.js', 'pics.js', 'manifest.webmanifest', 'icon-192.png', 'icon-180.png']))); });
self.addEventListener('activate', e => e.waitUntil(clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(r => { const k = r.clone(); caches.open(C).then(c => c.put(e.request, k)).catch(() => { }); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
