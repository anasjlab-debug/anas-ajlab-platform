/* Service worker: static assets + offline fallback only.
   Page HTML is never cached: chapter and account pages carry per-reader content,
   and caching them could expose it on a shared device. */
const VERSION = "v2";
const STATIC = `static-${VERSION}`;
const OFFLINE_URL = "/offline";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(STATIC).then((c) => c.add(new Request(OFFLINE_URL, { cache: "reload" }))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("static-") && k !== STATIC).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE_URL)));
    return;
  }
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.open(STATIC).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      }),
    );
  }
});

/* ---------- Web Push ---------- */
function sitePath(value) {
  try {
    const url = new URL(value || "/", self.location.origin);
    return url.origin === self.location.origin ? url.pathname + url.search + url.hash : "/";
  } catch {
    return "/";
  }
}

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { /* show the generic notice below */ }
  event.waitUntil(
    self.registration.showNotification(data.title || "أنس أجلاب", {
      body: data.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      image: data.image,
      dir: "rtl",
      lang: "ar",
      tag: data.tag,
      renotify: Boolean(data.tag),
      data: { url: sitePath(data.url), token: data.token },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const { url = "/", token } = event.notification.data || {};
  const target = new URL(sitePath(url), self.location.origin).href;
  const open = self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
    const match = windows.find((w) => w.url === target);
    return match ? match.focus() : self.clients.openWindow(target);
  });
  const count = token
    ? fetch("/api/push/click", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) }).catch(() => {})
    : Promise.resolve();
  event.waitUntil(Promise.all([open, count]));
});

/* The push service may rotate a subscription; register the replacement and retire the old one. */
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil((async () => {
    const old = event.oldSubscription;
    let next = event.newSubscription;
    if (!next && old?.options?.applicationServerKey) {
      next = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: old.options.applicationServerKey });
    }
    const send = (method, body) => fetch("/api/push/subscribe", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    let topics;
    if (old) {
      // Keep the reader's chosen topics: read them from the old registration before removing it.
      const res = await send("POST", old.toJSON());
      if (res.ok) topics = (await res.json()).topics;
    }
    if (next) await send("POST", { ...next.toJSON(), topics });
    if (old && old.endpoint !== next?.endpoint) await send("DELETE", { endpoint: old.endpoint });
  })());
});
