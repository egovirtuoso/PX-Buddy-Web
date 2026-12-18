const CACHE_NAME = "px-buddy-offline-v5";
const ASSET_LIST = "./offline-assets.json";

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const response = await fetch(ASSET_LIST, { cache: "no-store" });
      if (!response.ok) throw new Error("Offline asset list is unavailable.");
      const paths = await response.json();
      const urls = Array.isArray(paths) ? paths : [];
      await Promise.all(urls.map(async (path) => {
        try { await cache.add(new Request(new URL(path, self.registration.scope), { cache: "reload" })); }
        catch (error) { console.warn("PX Buddy could not cache an optional offline file:", path, error); }
      }));
      await cache.add(new Request(new URL(ASSET_LIST, self.registration.scope), { cache: "reload" }));
    } catch (error) { console.warn("PX Buddy offline cache setup did not finish:", error); }
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith("px-buddy-offline-") && name !== CACHE_NAME).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    if (request.mode === "navigate") {
      try {
        const response = await fetch(request);
        if (response.ok) cache.put(request, response.clone()).catch(() => {});
        return response;
      } catch (_error) {
        return (await cache.match(request)) || (await cache.match(new URL("./index.html", self.registration.scope).href)) || Response.error();
      }
    }
    const cached = await cache.match(request);
    if (cached) return cached;
    try { return await fetch(request); } catch (_error) { return Response.error(); }
  })());
});
