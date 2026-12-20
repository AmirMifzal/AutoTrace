import { useState, useEffect } from "react"
import { act, useStore, tell } from "./store"
import { exportFile } from "./model"
const utf = new TextEncoder()
async function derive(password: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey(
    "raw",
    utf.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  )
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: 600000 },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  )
}
export function Archive() {
  const s = useStore(),
    [token, auth] = useState(""),
    [password, pass] = useState(""),
    [status, set] = useState("Disconnected")
  useEffect(() => {
    if (token.length < 32) return
    const ws = new WebSocket(
      (location.protocol === "https:" ? "wss://" : "ws://") +
        location.host +
        "/api/events",
    )
    ws.onopen = () => ws.send(token)
    ws.onmessage = (e) => {
      const t = JSON.parse(e.data).stamp
      set(
        t
          ? "Last backup · " + new Date(t).toLocaleString()
          : "No remote backup",
      )
    }
    ws.onclose = () => set("Disconnected")
    return () => {
      ws.onclose = null
      ws.close()
    }
  }, [token])
  async function send(method: "PUT" | "DELETE" | "GET") {
    if (!window.isSecureContext) throw Error("Use HTTPS for backups.")
    if (
      method !== "GET" &&
      !confirm(
        method === "DELETE"
          ? "Delete the remote backup permanently?"
          : "Replace the server backup with all trips for this vehicle, including locations?",
      )
    )
      return
    let body
    if (method === "PUT") {
      const salt = crypto.getRandomValues(new Uint8Array(16)),
        iv = crypto.getRandomValues(new Uint8Array(12))
      const key = await derive(password, salt)
      const data = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        key,
        utf.encode(
          exportFile(
            s.trips.filter((t) => t.car === s.current),
            "json",
          ),
        ),
      )
      body = new Blob([salt, iv, data])
    }
    const res = await fetch("/api/archive", {
      method,
      body,
      headers: { Authorization: "Bearer " + token },
      redirect: "error",
    })
    if (!res.ok) throw Error("Archive request failed (" + res.status + ").")
    if (method === "GET") {
      const data = await res.arrayBuffer()
      const key = await derive(password, new Uint8Array(data, 0, 16))
      const plain = await crypto.subtle
        .decrypt(
          { name: "AES-GCM", iv: new Uint8Array(data, 16, 12) },
          key,
          data.slice(28),
        )
        .catch(() => {
          throw Error("Check your archive password.")
        })
      const a = document.createElement("a")
      a.href = URL.createObjectURL(
        new Blob([plain], { type: "application/json" }),
      )
      a.download = "autotrace-backup.json"
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 5000)
    }
    tell("Archive request complete")
  }
  return (
    <section className="card panel stack">
      <h2>Private trip backup</h2>
      <p>
        One encrypted backup on this server. Upload replaces the previous copy.
        Keep the password separate from the access token. Local deletion leaves
        the remote backup intact.
      </p>
      <label>
        Server access token
        <input
          type="password"
          autoComplete="off"
          value={token}
          onChange={(e) => auth(e.target.value)}
        />
      </label>
      <small>{status}</small>
      <label>
        Archive password · 12+ characters
        <input
          type="password"
          autoComplete="off"
          value={password}
          onChange={(e) => pass(e.target.value)}
        />
      </label>
      <div className="tools">
        {(["PUT", "GET", "DELETE"] as const).map((method) => (
          <button
            key={method}
            disabled={
              token.length < 32 || (method !== "DELETE" && password.length < 12)
            }
            onClick={() => act(() => send(method))}
          >
            {
              {
                PUT: "Back up vehicle trips",
                GET: "Download JSON",
                DELETE: "Delete backup",
              }[method]
            }
          </button>
        ))}
      </div>
    </section>
  )
}
