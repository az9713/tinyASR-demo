// Two jobs: keep every file of the app for offline use, and add the headers that allow threads (static hosts cannot).
const CACHE = "voice-v1", SHELL = ["./", "app.js", "asr-worker.js", "helper.js", "llm-worker.js"];
const BIG = /\/(engine|models|vendor)\//; // cache first: give CACHE a new name when one of these files changes
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL))); });
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("voice-") && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
const isolated = r => {
  const h = new Headers(r.headers);
  h.set("Cross-Origin-Opener-Policy", "same-origin");
  h.set("Cross-Origin-Embedder-Policy", "require-corp");
  h.set("Cross-Origin-Resource-Policy", "same-origin");
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
};
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== "GET") return; // the AI model: Transformers.js keeps it itself
  e.respondWith((async () => {
    const c = await caches.open(CACHE), key = u.origin + u.pathname;
    if (BIG.test(u.pathname)) { const hit = await c.match(key); if (hit) return isolated(hit); }
    try {
      const r = await fetch(e.request, { cache: "no-cache" }); // ask the server, so an app update is seen at once
      if (r.status === 200) e.waitUntil(c.put(key, r.clone()));
      return isolated(r);
    } catch (err) { const hit = await c.match(key); if (hit) return isolated(hit); throw err; }
  })());
});
