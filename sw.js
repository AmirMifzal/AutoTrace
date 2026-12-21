const VERSION="autotrace-pages-1797891245097", files=["/AutoTrace/app.webmanifest","/AutoTrace/civic.webp","/AutoTrace/icon-180.png","/AutoTrace/icon-192.png","/AutoTrace/icon-512.png","/AutoTrace/icon-transparent.png","/AutoTrace/index.html","/AutoTrace/mark.svg","/AutoTrace/settings.html","/AutoTrace/assets/index-BMw30cuL.js","/AutoTrace/assets/index-DrGn1ryl.css","/AutoTrace/assets/inter-cyrillic-ext-wght-normal-msQlbvh4.woff2","/AutoTrace/assets/inter-cyrillic-wght-normal-2agz58b6.woff2","/AutoTrace/assets/inter-greek-ext-wght-normal-B3KD7d9_.woff2","/AutoTrace/assets/inter-greek-wght-normal-Cya7PFu9.woff2","/AutoTrace/assets/inter-latin-ext-wght-normal-D1UEuuI2.woff2","/AutoTrace/assets/inter-latin-wght-normal-B-_oQOMI.woff2","/AutoTrace/assets/inter-vietnamese-wght-normal-DhWuCktV.woff2"];

// Only replace the offline build once all its assets are available.
// Existing tabs keep running without interrupting an active recording.
self.addEventListener("install", event => event.waitUntil((async () => {
  const cache = await caches.open(VERSION)
  await cache.addAll(files.map(path => new Request(path, { cache: "reload" })))
  await self.skipWaiting()
})()))

self.addEventListener("activate", event => event.waitUntil((async () => {
  const keys = await caches.keys()
  await Promise.all(keys.filter(k => k.startsWith("autotrace-pages-") && k !== VERSION).map(k => caches.delete(k)))
  await self.clients.claim()
})()))

async function serve(request, path) {
  if (path.endsWith(".html")) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 4000)
    try {
      const response = await fetch(request, { cache: "no-cache", signal: controller.signal })
      if (response.ok && response.headers.get("content-type")?.includes("text/html")) return response
    } catch {
      // No connection. Use the HTML that matches the installed bundle.
    } finally {
      clearTimeout(timer)
    }
  }
  const cache = await caches.open(VERSION)
  return await cache.match(path) || fetch(request)
}

self.addEventListener("fetch", event => {
  const url = new URL(event.request.url)
  if (event.request.method !== "GET" || url.origin !== location.origin) return
  const path = url.pathname === "/AutoTrace/" ? "/AutoTrace/index.html" : url.pathname
  if (files.includes(path)) event.respondWith(serve(event.request, path))
})
