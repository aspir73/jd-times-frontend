/**
 * JD Times 서비스 워커 — 최소 구성.
 * 뉴스는 실시간 데이터라 API 응답이나 페이지는 캐시하지 않는다(항상 네트워크).
 * 오프라인일 때 페이지 이동 요청에만 미리 저장해둔 안내 화면(offline.html)을 보여준다.
 */
const CACHE = 'jd-times-offline-v1';
const OFFLINE_URL = '/offline.html';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(OFFLINE_URL)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// 긴급 속보 푸시 알림 (백엔드 src/webPush.js가 보냄 — { title, body, url, tag })
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'JD Times', {
      body: data.body || '',
      icon: '/icons/icon-192.png',

      tag: data.tag || 'jd-times',
      renotify: true,
      data: { url: data.url || '/' },
    })
  );
});

// 알림을 누르면 열려 있는 앱 창으로 가거나 새로 연다 (긴급 속보 카드가 맨 위에 있음)
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => new URL(c.url).origin === self.location.origin);
      if (open) return open.focus().then((c) => (c && 'navigate' in c ? c.navigate(url) : c));
      return self.clients.openWindow(url);
    })
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(fetch(event.request).catch(() => caches.match(OFFLINE_URL)));
});
