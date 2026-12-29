const C = 'himbing-v38';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'health-script.txt'];
// Always fetch fresh copies when installing, never the browser's 10-minute-old ones.
self.addEventListener('install', e => {
  e.waitUntil(caches.open(C).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => (k.startsWith('himbing-') && k !== C) || (k.startsWith('snd-') && k !== SOUNDS)).map(k => caches.delete(k))))
    .then(() => caches.open(SOUNDS)).then(c => c.keys().then(rs => Promise.all(rs.filter(r => /\/intro-\d+\.mp4$/.test(r.url) && !/\/intro-6\.mp4$/.test(r.url)).map(r => c.delete(r))))) // old films
    .then(() => self.clients.claim()));
});
// Online: always the newest app. Offline or slow: the saved copy.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // The four sounds live in their own cache, which app updates leave alone. A player asks for a sound in
  // slices (Range), so slices are cut from the saved whole file. That is what lets them play offline.
  if (/\/snd-[a-z]+\.m4a$|\/intro-[0-9]+\.mp4$/.test(new URL(e.request.url).pathname)) return e.respondWith(sound(e.request));
  if (e.request.headers.has('range')) return;
  if (/\.shortcut$|\/get\.html$/.test(new URL(e.request.url).pathname)) return; // downloads go straight to the network
  e.respondWith(caches.open(C).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (!hit) return net;
    const slow = new Promise(res => setTimeout(() => res(hit), 3000));
    return Promise.race([net.catch(() => hit), slow]);
  }));
});

const SOUNDS = 'snd-v2';
async function sound(req) {
  const url = req.url.split('?')[0], c = await caches.open(SOUNDS);
  let hit = await c.match(url);
  if (!hit) {
    const r = await fetch(url, { cache: 'no-cache' });
    if (r.status !== 200) return r;
    await c.put(url, r.clone());
    hit = r;
  }
  const range = req.headers.get('range');
  if (!range) return hit;
  const type = /\.mp4$/.test(url) ? 'video/mp4' : 'audio/mp4';
  const blob = await hit.blob(), size = blob.size, m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (!m || (m[1] === '' && m[2] === '')) return new Response(blob, { status: 200, headers: { 'Content-Type': type, 'Accept-Ranges': 'bytes' } });
  let start, end;
  if (m[1] === '') { start = Math.max(0, size - +m[2]); end = size - 1; }
  else { start = +m[1]; end = m[2] === '' ? size - 1 : Math.min(+m[2], size - 1); }
  if (start >= size || start > end) return new Response('', { status: 416, headers: { 'Content-Range': 'bytes */' + size } });
  return new Response(blob.slice(start, end + 1, type), { status: 206, headers: {
    'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': String(end - start + 1),
    'Content-Range': 'bytes ' + start + '-' + end + '/' + size } });
}
