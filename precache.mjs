import fs from "node:fs"

// A real HTML entry can open Settings even under an older cache-first worker.
fs.copyFileSync("dist/index.html", "dist/settings.html")
const assets = fs
  .readdirSync("dist", { recursive: true })
  .filter((f) => fs.statSync("dist/" + f).isFile() && f !== "sw.js")
  .map((f) => "/" + f.replaceAll("\\", "/"))
fs.writeFileSync(
  "dist/sw.js",
  `const VERSION="at-${Date.now()}", files=${JSON.stringify(assets)};

// Only replace the offline build once all its assets are available.
// Existing tabs keep running without interrupting an active recording.
self.addEventListener("install", event => event.waitUntil((async () => {
  const cache = await caches.open(VERSION)
  await cache.addAll(files.map(path => new Request(path, { cache: "reload" })))
  await self.skipWaiting()
})()))

self.addEventListener("activate", event => event.waitUntil((async () => {
  const keys = await caches.keys()
  await Promise.all(keys.filter(k => k.startsWith("at-") && k !== VERSION).map(k => caches.delete(k)))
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
  const path = url.pathname === "/" ? "/index.html" : url.pathname
  if (files.includes(path)) event.respondWith(serve(event.request, path))
})
`,
)
