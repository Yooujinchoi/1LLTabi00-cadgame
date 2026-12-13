/* 앱 설치용 서비스 워커
   - 인터넷이 되면 항상 새 파일을 받아서 씀 (그래야 업데이트가 바로 적용되고 방장과 버전이 맞음)
   - 인터넷이 끊겼을 때만 저장해 둔 파일을 보여줌
   - 이 게임 파일만 다룸. Firebase·PeerJS 같은 다른 서버 요청은 건드리지 않음 */
const CACHE = 'ulpid';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((r) => r || caches.match('./')))
  );
});
