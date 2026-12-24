// 설치한 앱이 인터넷 없이도 열리도록 파일을 저장해 둔다.
// VERSION과 ?v= 값은 node tools/stamp.js가 채운다.
const VERSION = '915fe5f6';
const CACHE_PREFIX = 'metronome-'; // 같은 도메인의 다른 앱이 만든 캐시는 건드리지 않는다
const CACHE = CACHE_PREFIX + VERSION;
const PAGE_TIMEOUT_MS = 3000;

const FILES = [
  './',
  'manifest.webmanifest',
  'manifest.en.webmanifest',
  'manifest.ja.webmanifest',
  'css/style.css?v=3437ddec',
  'js/app.js?v=d47850a5',
  'js/clicks.js?v=05fa0c4b',
  'js/engine.js?v=82417749',
  'js/i18n.js?v=2f4485ea',
  'js/install.js?v=b138f87f',
  'js/inputs.js?v=a4471bdc',
  'js/pitch.js?v=fe023b88',
  'js/strings.js?v=cd1031bc',
  'js/tempo.js?v=fd7a69e4',
  'js/timer-worker.js',
  'js/led.js?v=5427eb11',
  'js/tuner.js?v=d912f955',
  'assets/bodoni-moda-600.woff2',
  'assets/logo-apple-180.png',
  'assets/logo-192.png',
  'assets/logo-512.png',
  'assets/logo-maskable-512.png',
  'assets/logo.svg',
  'assets/wood-body.jpg',
  'assets/wood-panel.jpg',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    const old = names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE);
    await Promise.all(old.map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(request.mode === 'navigate' ? loadPage(request) : loadFile(request));
});

// 새 버전을 바로 받도록 페이지는 네트워크를 먼저 쓰고, 안 되거나 느리면 저장본을 연다.
async function loadPage(request) {
  try {
    return await fetch(request, { signal: AbortSignal.timeout(PAGE_TIMEOUT_MS) });
  } catch {
    const cache = await caches.open(CACHE);
    return (await cache.match('./')) ?? Response.error();
  }
}

async function loadFile(request) {
  const cache = await caches.open(CACHE);
  return (await cache.match(request)) ?? fetch(request);
}
