/* Service worker: immutable static assets + a self-contained offline page only.
   Page HTML, API responses, sign-in traffic and Supabase requests are never cached:
   they carry per-reader content, and a stale copy could mislead or leak on a shared device. */
const VERSION = "v3";
const STATIC = `static-${VERSION}`;
const OFFLINE_URL = "/offline.html";
const PRECACHE = [OFFLINE_URL, "/icons/icon-192.png"];
const MAX_ENTRIES = 120;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC)
      // No cookies: nothing precached may depend on who is signed in.
      .then((c) => c.addAll(PRECACHE.map((url) => new Request(url, { cache: "reload", credentials: "omit" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  // Deleting older versions also removes the signed-in page copy that v2 could have stored.
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("static-") && k !== STATIC).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

/* Old build files pile up across releases; drop the oldest beyond the limit. */
async function trim(cache) {
  const keys = (await cache.keys()).filter((r) => !PRECACHE.includes(new URL(r.url).pathname));
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES)).map((k) => cache.delete(k)));
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(async () => (await caches.match(OFFLINE_URL)) || Response.error()));
    return;
  }
  // Content-hashed build files never change; icons are revalidated in the background.
  const hashed = url.pathname.startsWith("/_next/static/");
  if (!hashed && !url.pathname.startsWith("/icons/")) return;
  event.respondWith(
    caches.open(STATIC).then(async (cache) => {
      const hit = await cache.match(req);
      if (hit && hashed) return hit;
      const network = fetch(req).then(async (res) => {
        if (res.ok) { await cache.put(req, res.clone()); await trim(cache); }
        return res;
      });
      if (!hit) return network;
      event.waitUntil(network.catch(() => {}));
      return hit;
    }),
  );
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
      badge: "/icons/badge-96.png",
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
