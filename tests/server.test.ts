import { test } from "node:test"
import assert from "node:assert/strict"
import { once } from "node:events"
import { spawn } from "node:child_process"
import { randomBytes } from "node:crypto"
import WebSocket from "ws"
test(
  "authenticated archive CRUD and live change notification",
  { timeout: 12000 },
  async () => {
    const token = randomBytes(32).toString("hex")
    const port = 19000 + Math.floor(Math.random() * 1000)
    const url = "http://127.0.0.1:" + port
    const server = spawn(process.execPath, ["server.mjs"], {
      env: {
        ...process.env,
        AUTOTRACE_DB: ":memory:",
        AUTOTRACE_TOKEN: token,
        PORT: String(port),
        AUTOTRACE_ORIGIN: url,
      },
    })
    let socket
    try {
      await once(server.stdout, "data")
      const endpoint = url + "/api/archive"
      assert.equal((await fetch(endpoint)).status, 401)
      const headers = { authorization: "Bearer " + token }
      socket = new WebSocket(url.replace("http:", "ws:") + "/api/events", {
        origin: url,
      })
      await once(socket, "open")
      socket.send(token)
      assert.equal(
        JSON.parse((await once(socket, "message"))[0].toString()).stamp,
        null,
      )
      const data = randomBytes(64)
      const change = once(socket, "message")
      assert.equal(
        (await fetch(endpoint, { method: "PUT", body: data, headers })).status,
        204,
      )
      assert.ok(JSON.parse((await change)[0].toString()).stamp)
      assert.deepEqual(
        Buffer.from(await (await fetch(endpoint, { headers })).arrayBuffer()),
        data,
      )
      assert.equal(
        (await fetch(endpoint, { method: "DELETE", headers })).status,
        204,
      )
      assert.equal((await fetch(endpoint, { headers })).status, 404)
    } finally {
      socket?.terminate()
      server.kill()
    }
  },
)
