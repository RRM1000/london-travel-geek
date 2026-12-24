// Keeps /my-trip/ opening with no signal. Controls that page only (scope /my-trip/).
// The page is asked for fresh first and the kept copy is the fallback; built assets never change, so the kept
// copy is used first. The plan itself is kept by the page, in localStorage.
// ignoreVary: scripts and fonts are asked for with an Origin header, which the kept copy was not.
const CACHE = "my-trip-v2";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("my-trip-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});
const shell = new URL("/my-trip/", self.location.origin).href;
self.addEventListener("message", (e) => {
  if (!e.data || e.data.type !== "keep") return;
  const own = e.data.urls.filter((u) => new URL(u).origin === self.location.origin);
  e.waitUntil(
    caches.open(CACHE).then(async (c) => {
      await c.add(new Request(shell, { cache: "reload" })).catch(() => {});
      await Promise.all(own.map(async (u) => { if (!(await c.match(u, { ignoreVary: true }))) await c.add(u).catch(() => {}); }));
      // Drop the built files of an older version of the page.
      for (const r of await c.keys()) if (r.url !== shell && !own.includes(r.url)) await c.delete(r);
    }),
  );
});
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== self.location.origin) return;
  if (e.request.mode === "navigate") {
    e.respondWith(fetch(e.request).catch(() => caches.match(shell, { ignoreVary: true }).then((r) => r || Response.error())));
  } else {
    e.respondWith(caches.match(e.request, { ignoreVary: true }).then((hit) => (hit && u.pathname.startsWith("/_astro/") ? hit : fetch(e.request).catch(() => hit || Response.error()))));
  }
});
