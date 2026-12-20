import fs from "node:fs"
const assets = fs
  .readdirSync("dist", { recursive: true })
  .filter((f) => fs.statSync("dist/" + f).isFile() && f !== "sw.js")
  .map((f) => "/" + f.replaceAll("\\", "/"))
fs.writeFileSync(
  "dist/sw.js",
  `const VERSION="at-${Date.now()}", files=${JSON.stringify(assets)};
self.addEventListener('install',e=>e.waitUntil(caches.open(VERSION).then(c=>c.addAll(files))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('at-')&&k!==VERSION).map(k=>caches.delete(k)))).then(()=>clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method==='GET'&&u.origin===location.origin&&files.includes(u.pathname==='/'?'/index.html':u.pathname)) e.respondWith(caches.open(VERSION).then(async c=>await c.match(u.pathname==='/'?'/index.html':u.pathname)||fetch(e.request)))})
`,
)
