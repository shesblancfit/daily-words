// 인터넷이 없어도 열리게 하고, 있으면 항상 새 버전을 받는다
const C = 'words-2';
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(['./', 'app.js', 'words.js', 'idioms.js', 'exam.js', 'pics.js', 'manifest.webmanifest', 'icon-192.png', 'icon-180.png']))); });
self.addEventListener('activate', e => e.waitUntil(clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  if (/\/audio\/.+\.mp3$/.test(new URL(e.request.url).pathname)) return e.respondWith(sound(e.request));
  e.respondWith(fetch(e.request).then(r => { const k = r.clone(); caches.open(C).then(c => c.put(e.request, k)).catch(() => { }); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
// 발음 파일: 한 번 받으면 저장해 둔다. 아이폰은 소리를 조각(Range)으로 달라고 하므로 잘라서 준다
async function sound(q) {
  const c = await caches.open('audio-1');
  let r = await c.match(q.url);
  if (!r) { r = await fetch(q.url); if (r.status !== 200) return r; await c.put(q.url, r.clone()); }
  const m = /bytes=(\d*)-(\d*)/.exec(q.headers.get('range') || ''); if (!m) return r;
  const b = await r.arrayBuffer(), n = b.byteLength, from = m[1] ? +m[1] : Math.max(0, n - +m[2]), to = m[1] && m[2] ? Math.min(+m[2], n - 1) : n - 1;
  if (from >= n) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${n}` } });
  return new Response(b.slice(from, to + 1), { status: 206, headers: { 'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${from}-${to}/${n}`, 'Content-Length': String(to - from + 1) } });
}
