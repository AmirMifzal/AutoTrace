import type { Point, Scan } from "./model.ts"

interface Channel extends EventTarget {
  value?: DataView
  properties: { write: boolean; writeWithoutResponse: boolean; notify: boolean }
  startNotifications(): Promise<unknown>
  writeValueWithResponse(data: Uint8Array): Promise<void>
  writeValueWithoutResponse(data: Uint8Array): Promise<void>
}
interface Adapter extends EventTarget {
  name?: string
  gatt: {
    connect(): Promise<{
      getPrimaryService(
        id: number,
      ): Promise<{ getCharacteristic(id: number): Promise<Channel> }>
    }>
    disconnect(): void
  }
}
interface Picker {
  requestDevice(options: {
    filters: { namePrefix: string }[]
    optionalServices: number[]
  }): Promise<Adapter>
}
export function bluetooth() {
  return (navigator as Navigator & { bluetooth?: Picker }).bluetooth
}
const names = {
  "0D": "speed",
  "0C": "rpm",
  "04": "load",
  "05": "temp",
  "0F": "intake",
  "10": "maf",
  "11": "throttle",
  "2F": "fuel",
  "42": "volts",
  "5E": "rate",
} as const
type PID = keyof typeof names
const ids = Object.keys(names) as PID[]
const hex = (n: number) => n.toString(16).toUpperCase().padStart(2, "0")
const init = ["ATZ", "ATE0", "ATL0", "ATS0", "ATH0", "ATSP0"]
const allowed = new Set([
  ...init,
  "ATI",
  "0101",
  "03",
  ...ids.flatMap((k) => ["01" + k, "02" + k + "00"]),
  ...Array.from({ length: 7 }, (_, i) => "01" + hex(i * 32)),
])
function payloads(raw: string, prefix: string) {
  const lines: string[] = []
  for (let line of raw.toUpperCase().split(/[\r\n>]+/)) {
    line = line.replace(/\s/g, "").replace("SEARCHING...", "")
    if (/^[0-9A-F]:[0-9A-F]+$/.test(line)) {
      if (line.startsWith("0:")) lines.push(line.slice(2))
      else if (lines.length) lines[lines.length - 1] += line.slice(2)
    } else if (line.startsWith(prefix)) lines.push(line)
  }
  return lines
    .filter((l) => l.startsWith(prefix) && /^(?:[A-F0-9]{2})+$/.test(l))
    .map((l) => l.slice(prefix.length))
}
export function decode(pid: PID, raw: string, frame = false) {
  const size = ["0C", "10", "42", "5E"].includes(pid) ? 4 : 2
  const bytes = payloads(
    raw,
    (frame ? "42" : "41") + pid + (frame ? "00" : ""),
  ).filter((x) => x.length === size)
  if (new Set(bytes).size !== 1) return
  const value = bytes[0]
  if (!value) return
  const n = parseInt(value, 16)
  if (pid === "42" && (n < 4000 || n > 60000)) return
  if (pid === "5E" && n > 20000) return
  switch (pid) {
    case "0C":
      return n / 4
    case "0D":
      return n
    case "10":
      return n / 100
    case "42":
      return n / 1000
    case "5E":
      return n / 20
    case "0F":
    case "05":
      return n - 40
    default:
      return (n * 100) / 255
  }
}
export function codes(raw: string) {
  const result = new Set<string>()
  let valid = false
  for (let s of payloads(raw, "43")) {
    if (!s) continue
    if (s.length % 4 === 2) {
      const size = parseInt(s.slice(0, 2), 16) * 4
      if (s.length < size + 2) continue
      s = s.slice(2, size + 2)
    }
    valid = true
    for (let i = 0; i < s.length; i += 4) {
      const n = parseInt(s.slice(i, i + 4), 16)
      if (n)
        result.add(
          "PCBU"[n >> 14] +
            (n & 16383).toString(16).toUpperCase().padStart(4, "0"),
        )
    }
  }
  return valid ? [...result] : null
}
function readiness(raw: string) {
  const result: string[] = []
  for (const s of payloads(raw, "4101")) {
    if (s.length !== 8) continue
    const [a, b, c, d] = [0, 2, 4, 6].map((i) =>
      parseInt(s.slice(i, i + 2), 16),
    )
    result.push((a & 128 ? "MIL on" : "MIL off") + " (" + (a & 127) + " codes)")
    const add = (labels: string[], supported: number, incomplete: number) =>
      labels.forEach((label, i) => {
        if (label && supported & (1 << i))
          result.push(
            label + (incomplete & (1 << i) ? " incomplete" : " ready"),
          )
      })
    add(["Misfire", "Fuel system", "Components"], b, b >> 4)
    add(
      b & 8
        ? [
            "NMHC catalyst",
            "NOx/SCR",
            "",
            "Boost",
            "",
            "Exhaust sensor",
            "PM filter",
            "EGR",
          ]
        : [
            "Catalyst",
            "Heated catalyst",
            "EVAP",
            "Secondary air",
            "A/C",
            "Oxygen sensor",
            "Oxygen heater",
            "EGR",
          ],
      c,
      d,
    )
  }
  return result
}

// One ELM prompt per request, even when BLE notifications split a response.
class Port {
  private closed = false
  private pending?: { finish: (err?: Error) => void; text: string }
  private receive = () => {
    const p = this.pending
    const data = this.rx.value
    if (!p || !data) return
    p.text += new TextDecoder().decode(data)
    if (p.text.length > 8192) p.finish(Error("Oversized adapter response"))
    else if (p.text.includes(">")) p.finish()
  }
  constructor(privateRx: Channel, privateTx: Channel) {
    this.rx = privateRx
    this.tx = privateTx
    this.rx.addEventListener("characteristicvaluechanged", this.receive)
  }
  rx: Channel
  tx: Channel
  close() {
    this.closed = true
    this.rx.removeEventListener("characteristicvaluechanged", this.receive)
    this.pending?.finish(Error("Bluetooth disconnected"))
  }
  ask(command: string, ms = 4000) {
    if (this.closed || !allowed.has(command) || this.pending)
      throw Error("Invalid or overlapping OBD-II request")
    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(
        () =>
          p.finish(
            Error("No ELM327 prompt. Check ignition and close other OBD apps."),
          ),
        ms,
      )
      const p = {
        text: "",
        finish: (err?: Error) => {
          if (this.pending !== p) return
          this.pending = undefined
          clearTimeout(timer)
          if (err) reject(err)
          else resolve(p.text.split(">")[0])
        },
      }
      this.pending = p
      const data = new TextEncoder().encode(command + "\r")
      const write = this.tx.properties.write
        ? this.tx.writeValueWithResponse(data)
        : this.tx.writeValueWithoutResponse(data)
      write.catch((e) => p.finish(e))
    })
  }
}
async function deadline<T>(task: Promise<T>, ms = 10000) {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      task,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Error("Bluetooth setup timed out")), ms)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}
export class BleElm {
  private device?: Adapter
  private port?: Port
  private cache = new Map<PID, { value: number; time: number }>()
  private timer?: ReturnType<typeof setTimeout>
  private retries = 0
  private pids: string[] = []
  private queue: PID[] = []
  private index = 0
  private misses = 0
  private operation: Promise<void> = Promise.resolve()
  private active = false
  private connecting = false
  private status: (label: string, pids: string[]) => void
  private message: (message: string) => void
  constructor(
    status: (label: string, pids: string[]) => void,
    message: (message: string) => void,
  ) {
    this.status = status
    this.message = message
  }
  async choose(picker = bluetooth()) {
    if (!picker)
      throw Error(
        "Open the HTTPS site in Chrome on Android to use Web Bluetooth.",
      )
    this.close()
    const device = await picker.requestDevice({
      filters: ["OBD", "obd", "ELM", "HH OBD", "V-LINK"].map((namePrefix) => ({
        namePrefix,
      })),
      optionalServices: [0xfff0],
    })
    this.device = device
    this.status("Connecting", [])
    device.addEventListener("gattserverdisconnected", this.lost)
    try {
      await this.open(device)
      return device.name ?? "OBDII"
    } catch (e) {
      this.close()
      throw e
    }
  }
  private async open(device: Adapter) {
    this.connecting = true
    try {
      const server = await deadline(device.gatt.connect())
      const service = await deadline(server.getPrimaryService(0xfff0))
      const rx = await deadline(service.getCharacteristic(0xfff1))
      const tx = await deadline(
        service.getCharacteristic(0xfff2).catch(() => rx),
      )
      if (
        !rx.properties.notify ||
        !(tx.properties.write || tx.properties.writeWithoutResponse)
      )
        throw Error("Incompatible BLE characteristics")
      await deadline(rx.startNotifications())
      if (device !== this.device) throw Error("Connection cancelled")
      const port = (this.port = new Port(rx, tx))
      // Some adapters expose both a combined serial channel and a write-only channel.
      try {
        if (
          !/(ELM|OBD|STN|VLINK|VIECAR|VGATE)/i.test(await port.ask("ATI", 2500))
        )
          throw Error("Unrecognised ELM327 adapter")
      } catch (e) {
        if (
          tx === rx ||
          !device.gatt ||
          this.device !== device ||
          !(rx.properties.write || rx.properties.writeWithoutResponse)
        )
          throw e
        port.tx = rx
        if (
          !/(ELM|OBD|STN|VLINK|VIECAR|VGATE)/i.test(await port.ask("ATI", 2500))
        )
          throw Error("Unrecognised ELM327 adapter")
      }
      for (const cmd of init) {
        const reply = await port.ask(cmd)
        if (
          cmd === "ATZ"
            ? !/(ELM|OBD|STN|VLINK|VIECAR|VGATE|OK)/i.test(reply)
            : !/^OK$/im.test(reply.trim())
        )
          throw Error("Adapter setup failed at " + cmd)
      }
      const supported: string[] = []
      for (let base = 0; base <= 192; base += 32) {
        const pid = hex(base)
        const raw = await port.ask("01" + pid, base ? 4000 : 15000)
        const mask = payloads(raw, "41" + pid)
          .filter((v) => v.length === 8)
          .reduce((a, v) => a | parseInt(v.slice(0, 8), 16), 0)
        if (!base && !mask)
          throw Error(
            "BLE linked but no ECU response. Switch the ignition on and retry.",
          )
        for (let i = 1; i <= 32; i++)
          if (mask & (1 << (32 - i))) supported.push(hex(base + i))
        if (!(mask & 1)) break
      }
      if (this.port !== port) throw Error("Connection cancelled")
      this.pids = supported
      const fast = ids.filter(
        (k) => supported.includes(k) && ["0C", "0D"].includes(k),
      )
      const slow = ids.filter((k) => supported.includes(k) && !fast.includes(k))
      this.queue = slow.length ? slow.flatMap((k) => [...fast, k]) : fast
      this.index = this.misses = 0
      let valid = false
      for (const k of [...fast, ...slow]) {
        const value = decode(k, await port.ask("01" + k))
        if (value != null) {
          this.cache.set(k, { value, time: Date.now() })
          valid = true
          break
        }
      }
      if (!valid || this.port !== port)
        throw Error(
          "No valid supported sensor readings. Check ignition and adapter.",
        )
      this.active = true
      this.status("Connected", supported)
      this.schedule()
    } finally {
      this.connecting = false
    }
  }
  private schedule() {
    if (!this.active || !this.queue.length) return
    this.timer = setTimeout(() => {
      const port = this.port
      if (!port || !this.active) return
      const k = this.queue[this.index++ % this.queue.length]
      this.operation = this.operation
        .then(async () => {
          if (this.port !== port || !this.active) return
          const value = decode(k, await port.ask("01" + k))
          if (this.port !== port) return
          if (value == null) {
            this.cache.delete(k)
            if (++this.misses >= 10) throw Error("No vehicle response")
          } else {
            this.retries = 0
            this.cache.set(k, { value, time: Date.now() })
            this.misses = 0
          }
          this.schedule()
        })
        .catch(() => {
          if (this.port === port) this.lost()
        })
    }, 130)
  }
  snapshot(now: number) {
    const point: Partial<Point> = {}
    for (const [k, r] of this.cache)
      if (
        this.active &&
        now >= r.time &&
        now - r.time < (["0C", "0D"].includes(k) ? 3000 : 10000)
      )
        point[names[k]] = r.value
    return point
  }
  async scan(): Promise<Scan> {
    const port = this.port
    if (!port || !this.active) throw Error("Connect a BLE adapter first.")
    clearTimeout(this.timer)
    await this.operation
    clearTimeout(this.timer)
    if (this.port !== port) throw Error("Adapter disconnected")
    try {
      const result = codes(await port.ask("03", 7000))
      const ready = this.pids.includes("01")
        ? readiness(await port.ask("0101"))
        : []
      const freeze: Point = { t: 0 }
      if (result?.length)
        for (const k of ids)
          if (this.pids.includes(k))
            freeze[names[k]] = decode(k, await port.ask("02" + k + "00"), true)
      return {
        codes: result,
        ready,
        freeze,
        pids: this.pids,
        location: "",
        t: Date.now(),
      }
    } catch (e) {
      if (this.port === port) this.lost()
      throw e
    } finally {
      if (this.port === port) this.schedule()
    }
  }
  private reset() {
    this.active = false
    clearTimeout(this.timer)
    this.port?.close()
    this.port = undefined
    this.cache.clear()
  }
  private lost = () => {
    const d = this.device
    if (!d || !this.active) return
    this.reset()
    d.gatt.disconnect()
    if (this.retries >= 3) {
      this.close()
      this.message("Bluetooth lost. Reconnect OBDII while parked.")
      return
    }
    this.status("Reconnecting", [])
    this.timer = setTimeout(
      async () => {
        if (this.device !== d || this.connecting) return
        try {
          await this.open(d)
        } catch {
          if (this.device === d) {
            this.active = true
            this.lost()
          }
        }
      },
      2000 * 2 ** this.retries++,
    )
  }
  close() {
    const d = this.device
    this.device = undefined
    this.retries = 0
    this.reset()
    d?.removeEventListener("gattserverdisconnected", this.lost)
    d?.gatt.disconnect()
    this.status("Disconnected", [])
  }
}
