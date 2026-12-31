/*
 * 관리자 앱의 서비스 워커 — 방문 알림을 받는 일만 한다.
 *
 * fetch 를 가로채지 않고 아무것도 저장해 두지 않는다. 그래서 배포한 뒤에 옛 화면이 남는
 * 일이 없다. 등록 범위는 `/admin` 이라 손님이 보는 화면에는 닿지 않는다
 * (등록은 `src/app/admin/_lib/push.ts`).
 */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event =>
  event.waitUntil(self.clients.claim())
);

self.addEventListener("push", event => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {body: event.data ? event.data.text() : ""};
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "마을 배전반", {
      body: data.body || "",
      tag: data.tag || "visit",
      renotify: true,
      icon: "/android-chrome-192x192.png",
      badge: "/android-chrome-192x192.png",
      data: {url: data.url || "/admin"}
    })
  );
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/admin";
  event.waitUntil(
    self.clients
      .matchAll({type: "window", includeUncontrolled: true})
      .then(list => {
        const open = list.find(c => new URL(c.url).pathname.startsWith("/admin"));
        if (open) {
          open.postMessage({type: "open-visits"});
          return open.focus();
        }
        return self.clients.openWindow(url);
      })
  );
});
