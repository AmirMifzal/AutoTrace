// Optional single-owner, same-origin archive. Bind only to loopback behind TLS.
import { createServer } from "node:http"
import { timingSafeEqual } from "node:crypto"
import { DatabaseSync } from "node:sqlite"
import { readFile } from "node:fs/promises"
import { WebSocketServer } from "ws"
const token = process.env.AUTOTRACE_TOKEN
if (!token || token.length < 32)
  throw Error(
    "Set AUTOTRACE_TOKEN to a random token of at least 32 characters.",
  )
const port = Number(process.env.PORT ?? 8787)
const origin = process.env.AUTOTRACE_ORIGIN || "http://127.0.0.1:" + port
const db = new DatabaseSync(process.env.AUTOTRACE_DB || "archive.sqlite")
db.exec(
  "PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS archive (id INTEGER PRIMARY KEY CHECK(id=1), body BLOB NOT NULL, stamp INTEGER NOT NULL)",
)
function authorized(value) {
  const a = Buffer.from(String(value)),
    b = Buffer.from(token)
  return a.length === b.length && timingSafeEqual(a, b)
}
const mime = {
  css: "text/css",
  js: "text/javascript",
  html: "text/html",
  webmanifest: "application/manifest+json",
  png: "image/png",
  webp: "image/webp",
  svg: "image/svg+xml",
  woff2: "font/woff2",
}
const ws = new WebSocketServer({ noServer: true, maxPayload: 1024 })
const clients = new Set()
function publish() {
  for (const client of clients)
    if (client.readyState === 1)
      client.send(
        JSON.stringify(
          db.prepare("SELECT stamp FROM archive").get() ?? { stamp: null },
        ),
      )
}
const server = createServer(async (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff")
  res.setHeader("Cache-Control", "no-store")
  function send(code, body = "") {
    res.writeHead(code)
    res.end(body)
  }
  try {
    if (req.headers.origin && req.headers.origin !== origin) return send(403)
    if (req.url === "/api/archive") {
      const auth = req.headers.authorization || ""
      if (!auth.startsWith("Bearer ") || !authorized(auth.slice(7)))
        return send(401)
      if (req.method === "DELETE") {
        db.exec("DELETE FROM archive")
        publish()
        return send(204)
      }
      if (req.method === "GET") {
        const row = db.prepare("SELECT body FROM archive").get()
        if (!row) return send(404)
        res.setHeader("Content-Type", "application/octet-stream")
        return send(200, row.body)
      }
      if (req.method !== "PUT") return send(405)
      const chunks = []
      let n = 0
      for await (const piece of req) {
        n += piece.length
        if (n > 32 * 1024 * 1024) return send(413)
        chunks.push(piece)
      }
      if (n < 44) return send(400)
      db.prepare("INSERT OR REPLACE INTO archive VALUES(1,?,?)").run(
        Buffer.concat(chunks),
        Date.now(),
      )
      publish()
      return send(204)
    }
    let path = req.url.split("?")[0]
    if (path === "/") path = "/index.html"
    if (
      !/^\/(assets\/)?[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(path) ||
      req.method !== "GET"
    )
      return send(404)
    const body = await readFile("dist" + path)
    res.setHeader(
      "Content-Type",
      mime[path.split(".").at(-1)] || "application/octet-stream",
    )
    send(200, body)
  } catch (e) {
    send(e.code === "ENOENT" ? 404 : 500)
  }
})
server.on("upgrade", (req, socket, head) => {
  if (req.url !== "/api/events" || req.headers.origin !== origin)
    return socket.destroy()
  ws.handleUpgrade(req, socket, head, (client) => {
    const timeout = setTimeout(() => client.close(), 5000)
    client.on("error", () => client.terminate())
    client.once("message", (data) => {
      clearTimeout(timeout)
      if (!authorized(data.toString())) return client.close(1008)
      clients.add(client)
      publish()
    })
    client.on("close", () => {
      clearTimeout(timeout)
      clients.delete(client)
    })
  })
})
server.listen(port, "127.0.0.1", () =>
  console.log("AutoTrace listening on loopback port " + port),
)
