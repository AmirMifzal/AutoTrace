import { readKey, removeKey } from "./mapsClient.ts"
import { BleElm } from "./ble.ts"
import {
  type Prices,
  updateCache,
  fetchPrices,
  malaysiaDay,
  defaultGrade,
  quote,
} from "./prices.ts"
import { openDB } from "idb"
import { Capacitor, registerPlugin } from "@capacitor/core"
import { useSyncExternalStore } from "react"
import {
  freshPoint,
  type Point,
  type Scan,
  type Vehicle,
  type Trip,
  type Entry,
  type Settings,
  settings,
  createTrip,
  velocity,
  coords,
  analyze,
  finish,
  enrich,
  located,
  distance,
  warnings,
} from "./model.ts"
import { demo, examples, preview, demoScan, sample } from "./demo.ts"

export const android = Capacitor.getPlatform() === "android"
type Device = { name: string; address: string }
type Snapshot = {
  status: string
  gps: boolean
  pids: string[]
  point: Point
  rows: Point[]
  lastId: number
  recording?: string
  error?: string
}
export const native = registerPlugin<{
  exportFile(o: { text: string; json: boolean }): Promise<void>
  devices(): Promise<{ devices: Device[] }>
  connect(o: { address: string }): Promise<void>
  gps(o: { enable: boolean }): Promise<void>
  record(o: { id: string }): Promise<void>
  poll(o: { trip: string }): Promise<Snapshot>
  ack(o: { id: number; trip: string }): Promise<void>
  disconnect(): Promise<void>
  purge(): Promise<void>
  scan(): Promise<Scan>
}>("Telemetry")
const database = openDB("autotrace", 1, {
  upgrade(d) {
    for (const name of ["state", "trips", "points"]) d.createObjectStore(name)
  },
})
type Saved = {
  vehicles: Vehicle[]
  current: string
  options: Settings
  entries: Entry[]
  scans: Record<string, Scan[]>
}
type State = Saved & {
  prices?: Prices
  refreshing?: boolean
  priceError?: string
  loaded: boolean
  trips: Trip[]
  draft?: Trip & { eco?: boolean }
  recent: Point[]
  gps: boolean
  status: string
  pids: string[]
  message: string
  devices: Device[]
  busy: boolean
  motion: boolean
  restored: boolean
}
let s: State = {
  vehicles: [demo],
  current: "demo",
  options: settings,
  entries: [],
  scans: { demo: [demoScan] },
  loaded: false,
  trips: [],
  recent: preview,
  gps: false,
  status: "Disconnected",
  pids: [],
  message: "",
  devices: [],
  busy: false,
  motion: false,
  restored: false,
}
const observers = new Set<() => void>()
export function useStore() {
  return useSyncExternalStore(
    (cb) => {
      observers.add(cb)
      return () => {
        observers.delete(cb)
      }
    },
    () => s,
  )
}
function patch(x: Partial<State>) {
  s = { ...s, ...x }
  observers.forEach((cb) => cb())
}
export const car = () => s.vehicles.find((v) => v.id === s.current)!
export const isDemo = () => s.current === "demo"
export const current = (): Point => {
  const p = s.recent.at(-1)
  return p && isDemo() ? p : freshPoint(p)
}
let timer = 0
export function tell(msg: unknown) {
  window.clearTimeout(timer)
  patch({ message: msg instanceof Error ? msg.message : String(msg) })
  timer = window.setTimeout(() => patch({ message: "" }), 6000)
}
export async function act(fn: () => unknown) {
  if (s.busy) return
  patch({ busy: true })
  try {
    await fn()
  } catch (e) {
    tell(e)
  } finally {
    patch({ busy: false })
  }
}
const storageError = () =>
  tell("Could not save locally. Check device storage and export your trip.")
function saved(): Saved {
  const { vehicles, current, options, entries, scans } = s
  return { vehicles, current, options, entries, scans }
}
export function save(x: Partial<Saved>) {
  patch(x)
  return database
    .then((d) => d.put("state", saved(), "profile"))
    .catch(storageError)
}
export function configure(x: Partial<Settings>) {
  return save({ options: { ...s.options, ...x } })
}
export function vehicle(v: Vehicle) {
  return save({ vehicles: [...s.vehicles.filter((a) => a.id !== v.id), v] })
}
export async function removeCar(id: string) {
  if (id === s.current || s.draft || id === "demo") return
  for (const t of s.trips.filter((x) => x.car === id)) await deleteTrip(t.id)
  const scans = { ...s.scans }
  delete scans[id]
  await save({
    scans,
    entries: s.entries.filter((e) => e.car !== id),
    vehicles: s.vehicles.filter((v) => v.id !== id),
  })
}
export async function select(id: string) {
  if (s.draft) throw Error("Stop the current trip before switching vehicles.")
  await disconnect()
  patch({ recent: id === "demo" ? preview : [] })
  await save({ current: id })
}
export async function deleteTrip(id: string) {
  await (await database).delete("trips", id)
  patch({ trips: s.trips.filter((x) => x.id !== id) })
}
export async function updateTrip(t: Trip) {
  await (await database).put("trips", t, t.id)
  patch({ trips: s.trips.map((x) => (x.id === t.id ? t : x)) })
}
export async function erase() {
  if (s.draft) throw Error("Stop the trip first.")
  await disconnect()
  if (android) await native.purge()
  if (readKey()) removeKey()
  const tx = (await database).transaction(
    ["points", "trips", "state"],
    "readwrite",
  )
  for (const name of ["points", "trips", "state"])
    await tx.objectStore(name).clear()
  await tx.done
  location.reload()
}
let watch: number | undefined,
  lastFix: Point | undefined,
  peak = 0,
  stationary = 0,
  moving = 0,
  polling = false,
  closing = false
function motion(e: DeviceMotionEvent) {
  const a = e.acceleration
  if (a && a.x != null && a.y != null && a.z != null)
    peak = Math.max(peak, Math.hypot(a.x, a.y, a.z))
}
export async function enableMotion() {
  if (s.motion) {
    window.removeEventListener("devicemotion", motion)
    peak = 0
    patch({ motion: false })
    return
  }
  if (!window.DeviceMotionEvent) throw Error("Motion sensor unavailable.")
  const api = DeviceMotionEvent as typeof DeviceMotionEvent & {
    requestPermission?: () => Promise<string>
  }
  if (api.requestPermission && (await api.requestPermission()) !== "granted")
    throw Error("Motion permission denied.")
  window.addEventListener("devicemotion", motion)
  patch({ motion: true })
}
export async function gps(enable: boolean) {
  if (isDemo()) throw Error("Add or select your own vehicle first.")
  if (android) await native.gps({ enable })
  else {
    if (watch != null) navigator.geolocation.clearWatch(watch)
    watch = undefined
    lastFix = undefined
    if (enable) {
      if (!navigator.geolocation)
        throw Error("GPS requires HTTPS and a supported browser.")
      watch = navigator.geolocation.watchPosition(
        ({ coords: c, timestamp: t }) => {
          if (
            !s.gps ||
            c.accuracy > 60 ||
            !Number.isFinite(t) ||
            (lastFix && t <= lastFix.t)
          )
            return
          const p: Point = {
            lat: c.latitude,
            lng: c.longitude,
            t,
            heading: c.heading ?? undefined,
            gps: c.speed != null && c.speed >= 0 ? c.speed * 3.6 : undefined,
          }
          if (lastFix && located(lastFix) && located(p) && p.gps == null) {
            const dt = (t - lastFix.t) / 1000,
              metres = 1000 * distance(lastFix, p)
            if (dt >= 1 && dt <= 10 && metres / dt < 85)
              p.gps = metres < c.accuracy ? undefined : (metres * 3.6) / dt
          }
          lastFix = p
        },
        (err) => {
          tell(err.message)
          if (err.code === 1) void gps(false)
        },
        { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 },
      )
    }
  }
  patch({ gps: enable, recent: enable ? s.recent : [] })
  if (enable && s.draft) patch({ restored: false })
  if (enable) tell("Waiting for a GPS fix…")
}
const ble = new BleElm(
  (status, pids) =>
    patch({ status, pids, ...(status !== "Connected" ? { recent: [] } : {}) }),
  tell,
)
export async function connectBle() {
  if (android || isDemo())
    throw Error("Select your own vehicle in Chrome first.")
  const name = await ble.choose()
  await vehicle({ ...car(), adapter: name + " · BLE" })
  if (s.draft) patch({ restored: false })
  tell("Connected · " + s.pids.length + " supported PIDs")
}
export async function disconnect() {
  if (s.draft) throw Error("Stop the trip before disconnecting.")
  if (android) await native.disconnect()
  else {
    ble.close()
    if (s.gps) await gps(false)
  }
  if (s.motion) await enableMotion()
  patch({
    gps: false,
    status: "Disconnected",
    pids: [],
    recent: isDemo() ? preview : [],
    devices: [],
  })
  moving = stationary = 0
}
export async function discover() {
  const { devices } = await native.devices()
  patch({ devices })
  if (!devices.length)
    tell(
      "No paired adapters. Pair the ELM327 in Android Bluetooth settings first.",
    )
}
export async function connect(device: Device) {
  await native.connect({ address: device.address })
  patch({ status: "Connecting" })
  await vehicle({ ...car(), adapter: device.name })
}
export async function scan() {
  if (!isDemo() && s.status !== "Connected")
    throw Error("Connect your ELM327 first.")
  const r = isDemo()
    ? { ...demoScan, t: Date.now() }
    : android
      ? await native.scan()
      : await ble.scan()
  r.location = isDemo() ? demoScan.location : coords(current())
  await save({
    scans: { ...s.scans, [s.current]: [r, ...(s.scans[s.current] ?? [])] },
  })
  tell(
    r.codes === null
      ? "No valid stored-code response. Check ignition and adapter."
      : "Read-only scan complete.",
  )
}
let retryAt = 0
export async function refreshPrices(force = false) {
  if (s.draft?.eco && !s.restored) return
  const day = malaysiaDay()
  if (
    s.refreshing ||
    (!force &&
      ((s.prices?.checked === day && s.prices.date <= day && !s.priceError) ||
        Date.now() < retryAt))
  )
    return
  patch({ refreshing: true, priceError: undefined })
  try {
    if (!navigator.onLine) throw Error("Offline")
    const prices = await updateCache(
      s.prices,
      day,
      async () => ({ ...(await fetchPrices(day)), checkedAt: Date.now() }),
      force || !!s.priceError,
    )
    if (!prices || prices === s.prices) throw Error("Prices unavailable")
    patch({ prices })
    const db = await database
    await db
      .put("state", prices, "fuel")
      .catch(() =>
        patch({ priceError: "Live prices · could not save offline" }),
      )
    // Resolve a first-use request that was still pending at trip start.
    const d = s.draft
    if (
      d &&
      !closing &&
      (!d.effective ||
        d.effective < prices.date ||
        (d.effective === prices.date && d.price == null)) &&
      d.grade &&
      d.grade !== "manual" &&
      prices.date <= malaysiaDay(d.start)
    ) {
      const priced = {
        ...d,
        ...quote(
          car().pricing ?? { grade: d.grade },
          prices,
          malaysiaDay(d.start),
        ),
      }
      patch({ draft: priced })
      await db.put("state", { ...priced, points: [] }, "draft")
    }
    retryAt = 0
  } catch {
    retryAt = Date.now() + 900000
    patch({
      priceError: s.prices
        ? "Refresh unavailable · cached prices"
        : "Prices unavailable · offline or service error",
    })
  } finally {
    patch({ refreshing: false })
  }
}
export async function toggleEco() {
  const d = s.draft
  if (!d || closing || s.restored) return
  const eco = !d.eco
  const db = await database
  const tx = db.transaction("state", "readwrite")
  const draft = await tx.store.get("draft")
  if (draft?.id !== d.id) throw Error("Trip no longer active")
  await tx.store.put({ ...draft, eco }, "draft")
  await tx.done
  if (s.draft?.id !== d.id || closing) return
  patch({ draft: { ...s.draft, eco } })
  if (!eco) void refreshPrices()
}

export async function start(eco = true) {
  if (s.draft || closing) return
  if (!isDemo() && !s.gps && s.status !== "Connected")
    throw Error("Enable GPS or connect your vehicle first.")
  if (navigator.storage?.persist)
    void navigator.storage.persist().catch(() => {})
  if (!eco) void refreshPrices()
  const selected = car().pricing ?? { grade: defaultGrade(car().fuel) }
  const d = {
    ...createTrip(s.current, undefined),
    eco,
    ...quote(selected, s.prices),
  }
  const db = await database
  const tx = db.transaction("state", "readwrite")
  if (await tx.store.get("draft"))
    throw Error("A recording already exists. Reload to recover it.")
  await tx.store.put(d, "draft")
  await tx.done
  patch({ draft: d, recent: [], restored: false })
  try {
    if (android && !isDemo()) await native.record({ id: d.id })
  } catch (e) {
    await db.delete("state", "draft")
    patch({ draft: undefined })
    throw e
  }
  stationary = moving = 0
  if (isDemo()) await append([{ ...sample(0), t: d.start }])
}
async function append(points: Point[]) {
  if (!points.length || (isDemo() && !s.draft)) return
  const d = s.draft,
    after = d?.points.at(-1)?.t ?? d?.start ?? 0
  points = points
    .filter((p) => p.t >= after && p.t !== d?.points.at(-1)?.t)
    .map((p) => enrich(p, car().fuel === "Petrol"))
  if (!points.length) return
  const p = points.at(-1)!
  if (d) {
    const tx = (await database).transaction("points", "readwrite")
    for (const row of points) tx.store.put(row, row.t)
    await tx.done
    if (s.draft?.id !== d.id) return
    d.points.push(...points)
  }
  const prev = warnings(current(), s.options.limits)
  patch({
    ...(d && s.draft && { draft: { ...s.draft, end: p.t } }),
    recent: [...s.recent, ...points].slice(-90),
  })
  if (s.options.alerts) {
    const warn = warnings(p, s.options.limits).filter((t) => !prev.includes(t))
    if (warn.length) tell(warn.join(" · "))
  }
  if (!s.options.auto || s.busy || isDemo() || closing || s.restored) return
  const v = velocity(p)
  if (v != null && v >= 10) {
    moving ||= p.t
    stationary = 0
    if (!s.draft && s.options.autoEco != null && p.t - moving >= 5000)
      void act(() => start(s.options.autoEco))
  } else if (v != null && v < 2) {
    stationary ||= p.t
    moving = 0
    if (s.draft && p.t - stationary >= 180000) void act(stop)
  } else {
    moving = stationary = 0
  }
}
async function readNative() {
  let more = true
  while (more) {
    const trip = s.draft?.id ?? ""
    const snap = await native.poll({ trip })
    if (isDemo()) return
    if (snap.error) tell(snap.error)
    patch({
      gps: snap.gps,
      status: snap.status,
      pids: snap.pids,
      restored: !!s.draft && !closing && snap.recording !== s.draft.id,
    })
    if (snap.rows.length) {
      if (!s.draft || trip !== s.draft.id) break
      await append(snap.rows)
      await native.ack({ id: snap.lastId, trip })
    } else if (!s.draft) await append([snap.point])
    more = snap.rows.length >= 250
  }
}
async function tick() {
  if (polling || closing || !s.loaded) return
  polling = true
  try {
    const t = Date.now()
    if (isDemo()) {
      if (s.draft && !s.restored) {
        const i = Math.floor((t - s.draft.start) / 1000) % 181
        await append([{ ...sample(i), t }])
      }
    } else if (android) await readNative()
    else if (
      s.gps ||
      s.status === "Connected" ||
      s.status === "Reconnecting" ||
      (s.draft && !s.restored)
    ) {
      const p: Point =
        lastFix && t >= lastFix.t && t - lastFix.t < 2500
          ? { ...lastFix, t }
          : { t }
      Object.assign(p, ble.snapshot(t))
      if (s.motion && peak > 0) p.motion = peak
      peak = 0
      await append([p])
    }
  } catch (e) {
    tell(e)
  } finally {
    polling = false
  }
}
export async function stop() {
  if (!s.draft) return
  closing = true
  const wasRecovered = s.restored
  try {
    while (polling) await new Promise((r) => setTimeout(r, 50))
    if (android && !isDemo()) {
      await native.record({ id: "" })
      await readNative()
    }
    const { eco, ...recorded } = s.draft
    const t = finish({
      ...recorded,
      end: s.restored || wasRecovered ? s.draft.end : Date.now(),
    })
    const report = analyze(t, s.options.limits)
    const vehicles = s.vehicles.map((v) =>
      v.id === t.car
        ? {
            ...v,
            odo: v.odo + (report.km ?? 0),
            pricing:
              t.grade === "ron95_budi95" &&
              t.remaining != null &&
              v.pricing?.grade === t.grade &&
              v.pricing.month === malaysiaDay(t.start).slice(0, 7)
                ? {
                    ...v.pricing,
                    spent:
                      (v.pricing.spent ?? 0) +
                      Math.min(t.remaining, report.litres ?? 0),
                  }
                : v.pricing,
          }
        : v,
    )
    const tx = (await database).transaction(
      ["points", "state", "trips"],
      "readwrite",
    )
    tx.objectStore("trips").put(t, t.id)
    tx.objectStore("state").put({ ...saved(), vehicles }, "profile")
    tx.objectStore("points").clear()
    tx.objectStore("state").delete("draft")
    await tx.done
    patch({
      draft: undefined,
      vehicles,
      trips: [t, ...s.trips],
      restored: false,
    })
    if (eco) void refreshPrices()
    tell("Trip saved · " + numKm(report.km))
    stationary = moving = 0
    return t
  } finally {
    closing = false
  }
}
function numKm(v?: number) {
  return v == null ? "Distance unavailable" : v.toFixed(2) + " km"
}
export async function boot() {
  const db = await database
  const profile: Saved | undefined = await db.get("state", "profile")
  const draft: State["draft"] = await db.get("state", "draft")
  if (draft) {
    draft.points = await db.getAll("points")
    draft.end = draft.points.at(-1)?.t ?? draft.start
  }
  const tx = db.transaction(["state", "trips"], "readwrite")
  if (!(await tx.objectStore("state").get("seeded"))) {
    for (const t of examples()) {
      tx.objectStore("trips").put(t, t.id)
    }
    tx.objectStore("state").put(true, "seeded")
  }
  const trips: Trip[] = await tx.objectStore("trips").getAll()
  await tx.done
  patch({
    ...profile,
    prices: await db.get("state", "fuel"),
    draft,
    trips: trips.sort((a, b) => b.start - a.start),
    recent:
      (draft ? [] : undefined) ??
      (profile && profile.current !== "demo" ? [] : preview),
    loaded: true,
    restored: !!draft,
  })
  if (draft && !android)
    tell("Recovered a trip. Stop to save it or re-enable location to continue.")
  void refreshPrices()
  window.setInterval(() => void refreshPrices(), 60000)
  window.addEventListener("online", () => {
    if (s.priceError) void refreshPrices(true)
  })
  let expired: Point | undefined
  function checkFreshness() {
    const p = s.recent.at(-1)
    if (p && p !== expired && !isDemo() && !current().t) {
      expired = p
      // Notify subscribers once without inserting synthetic history.
      patch({})
    }
  }
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      checkFreshness()
      void refreshPrices()
    }
  })
  window.setInterval(() => {
    checkFreshness()
    void tick()
  }, 1000)
  void tick()
}
