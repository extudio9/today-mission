const CACHE_NAME = 'today-mission-v2.7.18';
const CORE_ASSETS = [
  './',
  './index.html',
  './intro.html',
  './style.css',
  './store.js',
  './app.js',
  './manifest.json'
];
const STATIC_ASSETS = [
  './avatar.html',
  './updates.json',
  './catalog/season90_catalog.json',
  './assets/avatar/img_00.webp',
  './assets/avatar/img_01.webp',
  './assets/avatar/img_02.webp',
  './assets/avatar/img_03.webp',
  './assets/avatar/img_04.webp',
  './assets/avatar/img_05.webp',
  './assets/avatar/img_06.webp',
  './assets/avatar/img_07.webp',
  './assets/avatar/img_08.webp',
  './assets/avatar/img_09.webp',
  './assets/avatar/img_10.webp',
  './assets/avatar/img_11.webp',
  './assets/avatar/img_12.webp',
  './assets/avatar/img_13.webp',
  './assets/avatar/img_14.webp',
  './assets/season90_hq/season90_lt_explore.webp',
  './assets/season90_hq/season90_lt_signature.webp',
  './assets/season90_hq/season90_lt_starlab.webp',
  './assets/season90_hq/season90_lt_studio.webp',
  './assets/season90_hq/season90_mid_backpack.webp',
  './assets/season90_hq/season90_mid_lamp.webp',
  './assets/season90_hq/season90_mid_rug.webp',
  './assets/season90_hq/season90_mid_shelf.webp',
  './assets/season90_hq/season90_st_badge.webp',
  './assets/season90_hq/season90_st_hat.webp',
  './assets/season90_hq/season90_st_lamp.webp',
  './assets/season90_hq/season90_st_scarf.webp',
  './assets/season90_hq/season90_w01_a.webp',
  './assets/season90_hq/season90_w01_b.webp',
  './assets/season90_hq/season90_w01_c.webp',
  './assets/season90_hq/season90_w01_d.webp',
  './assets/season90_hq/season90_w01_free.webp',
  './assets/season90_hq/season90_w02_a.webp',
  './assets/season90_hq/season90_w02_b.webp',
  './assets/season90_hq/season90_w02_c.webp',
  './assets/season90_hq/season90_w02_d.webp',
  './assets/season90_hq/season90_w02_free.webp',
  './assets/season90_hq/season90_w03_a.webp',
  './assets/season90_hq/season90_w03_b.webp',
  './assets/season90_hq/season90_w03_c.webp',
  './assets/season90_hq/season90_w03_d.webp',
  './assets/season90_hq/season90_w03_free.webp',
  './assets/season90_hq/season90_w04_a.webp',
  './assets/season90_hq/season90_w04_b.webp',
  './assets/season90_hq/season90_w04_c.webp',
  './assets/season90_hq/season90_w04_d.webp',
  './assets/season90_hq/season90_w04_free.webp',
  './assets/season90_hq/season90_w05_a.webp',
  './assets/season90_hq/season90_w05_b.webp',
  './assets/season90_hq/season90_w05_c.webp',
  './assets/season90_hq/season90_w05_d.webp',
  './assets/season90_hq/season90_w05_free.webp',
  './assets/season90_hq/season90_w06_a.webp',
  './assets/season90_hq/season90_w06_b.webp',
  './assets/season90_hq/season90_w06_c.webp',
  './assets/season90_hq/season90_w06_d.webp',
  './assets/season90_hq/season90_w06_free.webp',
  './assets/season90_hq/season90_w07_a.webp',
  './assets/season90_hq/season90_w07_b.webp',
  './assets/season90_hq/season90_w07_c.webp',
  './assets/season90_hq/season90_w07_d.webp',
  './assets/season90_hq/season90_w07_free.webp',
  './assets/season90_hq/season90_w08_a.webp',
  './assets/season90_hq/season90_w08_b.webp',
  './assets/season90_hq/season90_w08_c.webp',
  './assets/season90_hq/season90_w08_d.webp',
  './assets/season90_hq/season90_w08_free.webp',
  './assets/season90_hq/season90_w09_a.webp',
  './assets/season90_hq/season90_w09_b.webp',
  './assets/season90_hq/season90_w09_c.webp',
  './assets/season90_hq/season90_w09_d.webp',
  './assets/season90_hq/season90_w09_free.webp',
  './assets/season90_hq/season90_w10_a.webp',
  './assets/season90_hq/season90_w10_b.webp',
  './assets/season90_hq/season90_w10_c.webp',
  './assets/season90_hq/season90_w10_d.webp',
  './assets/season90_hq/season90_w10_free.webp',
  './assets/season90_hq/season90_w11_a.webp',
  './assets/season90_hq/season90_w11_b.webp',
  './assets/season90_hq/season90_w11_c.webp',
  './assets/season90_hq/season90_w11_d.webp',
  './assets/season90_hq/season90_w11_free.webp',
  './assets/season90_hq/season90_w12_a.webp',
  './assets/season90_hq/season90_w12_b.webp',
  './assets/season90_hq/season90_w12_c.webp',
  './assets/season90_hq/season90_w12_d.webp',
  './assets/season90_hq/season90_w12_free.webp',
  './assets/season90_hq/season90_w13_a.webp',
  './assets/season90_hq/season90_w13_b.webp',
  './assets/season90_hq/season90_w13_c.webp',
  './assets/season90_hq/season90_w13_d.webp',
  './assets/season90_hq/season90_w13_free.webp',
  './presets/primary-low-standard.tm-preset.json',
  './presets/primary-low-light.tm-preset.json',
  './presets/primary-high-standard.tm-preset.json',
  './presets/primary-high-light.tm-preset.json',
  './presets/middle-standard.tm-preset.json',
  './presets/middle-light.tm-preset.json',
  './icons/icon-192.png',
  './icons/icon-512.png'
];
const SEASON90_SVG_ASSETS = [
  "./assets/season90/season90_lt_explore.svg",
  "./assets/season90/season90_lt_signature.svg",
  "./assets/season90/season90_lt_starlab.svg",
  "./assets/season90/season90_lt_studio.svg",
  "./assets/season90/season90_mid_backpack.svg",
  "./assets/season90/season90_mid_lamp.svg",
  "./assets/season90/season90_mid_rug.svg",
  "./assets/season90/season90_mid_shelf.svg",
  "./assets/season90/season90_st_badge.svg",
  "./assets/season90/season90_st_hat.svg",
  "./assets/season90/season90_st_lamp.svg",
  "./assets/season90/season90_st_scarf.svg",
  "./assets/season90/season90_w01_a.svg",
  "./assets/season90/season90_w01_b.svg",
  "./assets/season90/season90_w01_c.svg",
  "./assets/season90/season90_w01_d.svg",
  "./assets/season90/season90_w01_free.svg",
  "./assets/season90/season90_w02_a.svg",
  "./assets/season90/season90_w02_b.svg",
  "./assets/season90/season90_w02_c.svg",
  "./assets/season90/season90_w02_d.svg",
  "./assets/season90/season90_w02_free.svg",
  "./assets/season90/season90_w03_a.svg",
  "./assets/season90/season90_w03_b.svg",
  "./assets/season90/season90_w03_c.svg",
  "./assets/season90/season90_w03_d.svg",
  "./assets/season90/season90_w03_free.svg",
  "./assets/season90/season90_w04_a.svg",
  "./assets/season90/season90_w04_b.svg",
  "./assets/season90/season90_w04_c.svg",
  "./assets/season90/season90_w04_d.svg",
  "./assets/season90/season90_w04_free.svg",
  "./assets/season90/season90_w05_a.svg",
  "./assets/season90/season90_w05_b.svg",
  "./assets/season90/season90_w05_c.svg",
  "./assets/season90/season90_w05_d.svg",
  "./assets/season90/season90_w05_free.svg",
  "./assets/season90/season90_w06_a.svg",
  "./assets/season90/season90_w06_b.svg",
  "./assets/season90/season90_w06_c.svg",
  "./assets/season90/season90_w06_d.svg",
  "./assets/season90/season90_w06_free.svg",
  "./assets/season90/season90_w07_a.svg",
  "./assets/season90/season90_w07_b.svg",
  "./assets/season90/season90_w07_c.svg",
  "./assets/season90/season90_w07_d.svg",
  "./assets/season90/season90_w07_free.svg",
  "./assets/season90/season90_w08_a.svg",
  "./assets/season90/season90_w08_b.svg",
  "./assets/season90/season90_w08_c.svg",
  "./assets/season90/season90_w08_d.svg",
  "./assets/season90/season90_w08_free.svg",
  "./assets/season90/season90_w09_a.svg",
  "./assets/season90/season90_w09_b.svg",
  "./assets/season90/season90_w09_c.svg",
  "./assets/season90/season90_w09_d.svg",
  "./assets/season90/season90_w09_free.svg",
  "./assets/season90/season90_w10_a.svg",
  "./assets/season90/season90_w10_b.svg",
  "./assets/season90/season90_w10_c.svg",
  "./assets/season90/season90_w10_d.svg",
  "./assets/season90/season90_w10_free.svg",
  "./assets/season90/season90_w11_a.svg",
  "./assets/season90/season90_w11_b.svg",
  "./assets/season90/season90_w11_c.svg",
  "./assets/season90/season90_w11_d.svg",
  "./assets/season90/season90_w11_free.svg",
  "./assets/season90/season90_w12_a.svg",
  "./assets/season90/season90_w12_b.svg",
  "./assets/season90/season90_w12_c.svg",
  "./assets/season90/season90_w12_d.svg",
  "./assets/season90/season90_w12_free.svg",
  "./assets/season90/season90_w13_a.svg",
  "./assets/season90/season90_w13_b.svg",
  "./assets/season90/season90_w13_c.svg",
  "./assets/season90/season90_w13_d.svg",
  "./assets/season90/season90_w13_free.svg"
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll([...CORE_ASSETS, ...STATIC_ASSETS]);
      // Resilient precache for all 77 Season 90 SVGs so a single transient network blip never fails install
      await Promise.allSettled(SEASON90_SVG_ASSETS.map((url) => cache.add(url)));
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

function isCoreShell(pathname) {
  return pathname === '/' || pathname.endsWith('/') || /\/(index\.html|intro\.html|app\.js|store\.js|style\.css|manifest\.json)$/.test(pathname);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Core app shell & intro.html: Network-First with exact offline page match
  if (req.mode === 'navigate' || isCoreShell(url.pathname)) {
    event.respondWith(
      fetch(new Request(req, { cache: 'no-cache' }))
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => {
          if (hit) return hit;
          if (/\/intro\.html$/i.test(url.pathname)) return caches.match('./intro.html');
          if (/\/avatar\.html$/i.test(url.pathname)) return caches.match('./avatar.html');
          return caches.match('./index.html');
        }))
    );
    return;
  }

  // Static assets (avatar.html, catalog, presets, updates.json, 77 Season 90 SVGs, PNG icons): Stale-While-Revalidate
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      const net = fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || net;
    })
  );
});
