/* 難単語爆速暗記アプリ: オフライン用の係（service worker）
   - ページ本体（index.html）は「ネット優先」: つながっていれば必ず最新を取り、取れたら端末に保存。つながらないときだけ保存分を出す。
   - アイコンなどは保存しておく。Google Fonts は、一度取れたら保存して使い回す（オフラインでも同じ字体）。
   - 学習記録・設定（localStorage）には触らない。 */
const PAGE_CACHE = 'vocab-page-v1';
const FONT_CACHE = 'vocab-fonts-v1';
const ROOT = new URL('./', self.location).href; // 例: https://〇〇.github.io/vocab-app/
const PRECACHE = ['manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'favicon.ico', 'favicon.png', 'apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(PAGE_CACHE);
    // 1つ取れなくても全体の導入は止めない
    await Promise.all(PRECACHE.map((p) => c.add(new Request(p, { cache: 'reload' })).catch(() => {})));
    try { await c.add(new Request(ROOT, { cache: 'reload' })); } catch (_) {}
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keep = [PAGE_CACHE, FONT_CACHE];
    for (const k of await caches.keys()) if (!keep.includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // 新しい版の確認（?chk=）は、そのままネットへ（保存しない）
  if (url.origin === location.origin && url.searchParams.has('chk')) return;

  // ページ本体: ネット優先 → だめなら保存分
  if (req.mode === 'navigate' && url.origin === location.origin) {
    e.respondWith((async () => {
      try {
        const res = await fetch(req, { cache: 'no-store' });
        if (res && res.ok) { const c = await caches.open(PAGE_CACHE); c.put(ROOT, res.clone()); }
        return res;
      } catch (_) {
        const hit = await caches.match(ROOT);
        if (hit) return hit;
        throw _;
      }
    })());
    return;
  }

  // フォント: 保存分があれば先に出し、裏で更新
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith((async () => {
      const c = await caches.open(FONT_CACHE);
      const hit = await c.match(req);
      const net = fetch(req).then((res) => { if (res && (res.ok || res.type === 'opaque')) c.put(req, res.clone()); return res; }).catch(() => hit);
      return hit || net;
    })());
    return;
  }

  // 同じ場所の小さなファイル（アイコンなど）: 保存分があれば先に出す
  if (url.origin === location.origin) {
    e.respondWith((async () => {
      const hit = await caches.match(req, { ignoreSearch: true });
      if (hit) { fetch(req).then(async (res) => { if (res && res.ok) (await caches.open(PAGE_CACHE)).put(req, res.clone()); }).catch(() => {}); return hit; }
      return fetch(req);
    })());
  }
});
