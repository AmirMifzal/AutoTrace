import { fuelCost, type Choice, type Quote } from "./prices.ts"
export const fields = {
  speed: ["Vehicle speed", "km/h", "#368bff"],
  rpm: ["Engine RPM", "rpm", "#ac83ff"],
  temp: ["Coolant temp", "°C", "#ff964b"],
  fuel: ["Fuel level", "%", "#24d4a0"],
  gps: ["GPS speed", "km/h", "#24caff"],
  intake: ["Intake air", "°C", "#edb56d"],
  load: ["Engine load", "%", "#a58aff"],
  throttle: ["Throttle", "%", "#33b4ff"],
  volts: ["Module voltage", "V", "#efcf54"],
  rate: ["Fuel rate", "L/h", "#28d69b"],
  eff: ["Est. consumption", "L/100 km", "#34c7b7"],
  motion: ["Phone motion", "m/s²", "#af96ff"],
  km: ["Trip distance", "km", "#37a8ff"],
  minutes: ["Trip duration", "min", "#7ccaef"],
} as const
export type Key = keyof typeof fields
export const keys = Object.keys(fields) as Key[]
export type Point = Partial<Record<Key, number>> & {
  t: number
  lat?: number
  lng?: number
  heading?: number
  limit?: number
  maf?: number
  derived?: boolean
}
// Adapter snapshots already filter individual PIDs. A stalled sampler must
// not leave its entire last snapshot on the live dashboard.
export function freshPoint(p: Point | undefined, now = Date.now()): Point {
  return p && now >= p.t && now - p.t < 3500 ? p : { t: 0 }
}
export type Fix = Point & { lat: number; lng: number }
export const located = (p?: Point): p is Fix => p?.lat != null && p.lng != null
export const coords = (p?: Point) =>
  located(p)
    ? p.lat.toFixed(5) + ", " + p.lng.toFixed(5)
    : "Location unavailable"
export type Trip = Quote & {
  id: string
  car: string
  start: number
  end: number
  from: string
  to: string
  points: Point[]
}
export type Scan = {
  t: number
  location: string
  codes: string[] | null
  ready: string[]
  freeze: Point
  pids: string[]
}
export type Vehicle = {
  id: string
  name: string
  make: string
  model: string
  year: number
  capacity: number
  fuel: string
  transmission: string
  odo: number
  tank: number
  image: string
  pricing?: Choice
  adapter: string
}
export type Entry = {
  id: string
  car: string
  date: string
  category: string
  amount: number
  litres: number
  odo: number
  due: string
  at: number
  note: string
}
export const limits = {
  accel: 3.2,
  brake: 3.5,
  idle: 120,
  rpm: 4500,
  temp: 108,
  volts: 11.8,
  change: 5,
}
export type Limits = typeof limits
export const settings = {
  price: undefined as number | undefined,
  light: false,
  auto: false,
  autoEco: undefined as boolean | undefined,
  alerts: true,
  widgets: ["speed", "rpm", "temp", "fuel"] as Key[],
  limits,
}
export type Settings = typeof settings
export const uid = () => crypto.randomUUID()
export const num = (v?: number, n = 1) =>
  v == null || !Number.isFinite(v)
    ? "N/A"
    : v.toLocaleString("en-MY", {
        minimumFractionDigits: n,
        maximumFractionDigits: n,
      })
export const fmt = (k: Key, v?: number) =>
  num(v, ["rate", "volts", "eff", "km", "motion"].includes(k) ? 1 : 0)
export const date = (t: number) =>
  new Date(t).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  })
export const time = (t: number) =>
  new Date(t).toLocaleTimeString("en-MY", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  })
export const day = (t: number) =>
  new Date(t - new Date(t).getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10)
export const duration = (s: number) =>
  [Math.floor(s / 3600), Math.floor(s / 60) % 60, Math.floor(s) % 60]
    .map((v) => String(v).padStart(2, "0"))
    .join(":")
export const velocity = (p: Point) => p.speed ?? p.gps
export function distance(a: Fix, b: Fix) {
  const r = Math.PI / 180
  return (
    12742 *
    Math.asin(
      Math.min(
        1,
        Math.sqrt(
          Math.sin(((a.lat - b.lat) * r) / 2) ** 2 +
            Math.cos(a.lat * r) *
              Math.cos(b.lat * r) *
              Math.sin(((a.lng - b.lng) * r) / 2) ** 2,
        ),
      ),
    )
  )
}
// Broad passenger/light vehicle limits. Keep genuine zero readings.
export function validate(p: Point) {
  const bounds = {
    speed: [0, 255],
    gps: [0, 320],
    rpm: [0, 16383.75],
    fuel: [0, 100],
    temp: [-40, 215],
    intake: [-40, 215],
    load: [0, 100],
    throttle: [0, 100],
    volts: [4, 60],
    maf: [0, 655.35],
    rate: [0, 1000],
  }
  for (const k of Object.keys(bounds) as (keyof typeof bounds)[]) {
    const v = p[k],
      [lo, hi] = bounds[k]
    if (v == null || !Number.isFinite(v) || v < lo || v > hi) delete p[k]
  }
  return p
}
export function speedCheck(rows: Point[]) {
  const tail = rows.slice(-3)
  if (tail.length !== 3 || tail[2].t - tail[0].t < 1500) return false
  return tail.every(
    ({ speed, gps, t }, i) =>
      speed != null &&
      gps != null &&
      (!i || (t > tail[i - 1].t && t - tail[i - 1].t <= 2000)) &&
      Math.abs(speed - gps) > Math.max(10, Math.max(speed, gps) * 0.15),
  )
}
export function enrich(p: Point, petrol: boolean): Point {
  validate(p)
  delete p.eff
  const v = velocity(p)
  if (p.rate == null && p.maf != null && petrol) {
    p.rate = (p.maf * 3600) / (14.7 * 745)
    p.derived = true
  }
  if (p.rate != null && v != null && v >= 5) p.eff = (p.rate * 100) / v
  return p
}
export function warnings(p: Point, l: Limits) {
  const labels: string[] = []
  if (p.temp != null && p.temp >= l.temp)
    labels.push("High coolant temperature")
  if (p.volts != null && p.volts < l.volts) labels.push("Low module voltage")
  if (p.rpm != null && p.rpm >= l.rpm) labels.push("High RPM")
  if (p.limit != null && p.limit > 0 && (velocity(p) ?? 0) > p.limit)
    labels.push("Over speed limit")
  return labels
}
export function analyze(trip: Trip, l: Limits) {
  const events: { label: string; index: number }[] = []
  let km = 0,
    litres = 0,
    idle = 0,
    idleFuel = 0,
    still = 0,
    fuelSeconds = 0,
    covered = 0,
    sign = 0
  const changes: number[] = []
  const last = new Map<string, number>()
  let previous: string[] = []
  trip.points.forEach((p, i, ps) => {
    const a = ps[i - 1],
      dt = a ? (p.t - a.t) / 1000 : 0,
      v = velocity(p),
      u = a && velocity(a)
    const flags = warnings(p, l)
    if (dt > 0 && dt <= 12) {
      let d = located(a) && located(p) ? distance(a, p) : undefined
      if (u != null && v != null) d = (((u + v) / 2) * dt) / 3600
      else if (d != null && d < 0.006) d = 0
      if (d != null && (d * 3600) / dt < 320) {
        km += d
        covered += dt
      }
      const stopped = v != null && v < 2 && (p.rpm ?? 0) > 0
      if (stopped) {
        idle += dt
        still += dt
        if (still >= l.idle) flags.push("Excessive idling")
      } else still = 0
      if (p.rate != null) {
        fuelSeconds += dt
        litres += (p.rate * dt) / 3600
        if (stopped) idleFuel += (p.rate * dt) / 3600
      }
      if (v != null && u != null && (a.speed == null) === (p.speed == null)) {
        const acc = (v - u) / (dt * 3.6)
        // A phone impulse corroborates marginal changes. Direction comes from road speed.
        const factor = (p.motion ?? 0) > 2.5 ? 0.9 : 1
        if (acc >= l.accel * factor) flags.push("Harsh acceleration")
        if (acc <= -l.brake * factor) flags.push("Harsh braking")
        if (Math.abs(acc) > 1 && Math.sign(acc) !== sign) {
          sign = Math.sign(acc)
          changes.push(p.t)
        }
        while (changes.length && p.t - changes[0] > 60000) changes.shift()
        if (changes.length >= l.change) {
          flags.push("Frequent speed changes")
          changes.length = 0
        }
      }
    } else {
      still = 0
      changes.length = 0
    }
    for (const label of flags)
      if (
        !previous.includes(label) &&
        p.t - (last.get(label) ?? -Infinity) > 8000
      ) {
        events.push({ label, index: i })
        last.set(label, p.t)
      }
    previous = flags
  })
  const seconds = Math.max(0, (trip.end - trip.start) / 1000)
  const used = fuelSeconds ? litres : undefined
  const speeds = trip.points.map(velocity).filter((x) => x != null)
  const score =
    covered >= 10 && covered >= seconds * 0.6 && speeds.length > 1
      ? Math.max(
          0,
          100 -
            events.filter(
              (e) =>
                !e.label.includes("voltage") &&
                !e.label.includes("temperature"),
            ).length *
              4,
        )
      : undefined
  return {
    km: covered ? km : undefined,
    seconds,
    avg: covered ? (km * 3600) / covered : undefined,
    max: speeds.length ? speeds.reduce((a, b) => Math.max(a, b)) : undefined,
    idle: trip.points.some((p) => p.rpm != null && velocity(p) != null)
      ? idle
      : undefined,
    idleFuel:
      used != null && trip.points.some((p) => p.rpm != null)
        ? idleFuel
        : undefined,
    litres: used,
    cost: fuelCost(used, trip),
    eff:
      km && used != null && fuelSeconds >= covered * 0.9
        ? (100 * used) / km
        : undefined,
    score,
    events,
    covered,
    fuelSeconds,
  }
}
export type Report = ReturnType<typeof analyze>
export function createTrip(
  car: string,
  price: number | undefined,
  t = Date.now(),
): Trip {
  return {
    car,
    price,
    start: t,
    end: t,
    from: "",
    to: "",
    points: [],
    id: uid(),
  }
}
export function finish(trip: Trip): Trip {
  return {
    ...trip,
    from: trip.from || coords(trip.points.find(located)),
    to: trip.to || coords(trip.points.findLast(located)),
  }
}
export function exportFile(trips: Trip[], type: "json" | "csv") {
  const rows =
    [
      "trip",
      "timestamp",
      "latitude",
      "longitude",
      "heading",
      ...keys,
      "rateEstimated",
      "priceRM",
      "grade",
      "effective",
      "budiRemainingL",
      "standardRM",
    ].join(",") +
    "\n" +
    trips
      .flatMap((t) =>
        t.points.map((p) =>
          [
            t.id,
            new Date(p.t).toISOString(),
            p.lat,
            p.lng,
            p.heading,
            ...keys.map((k) => p[k]),
            p.rate == null ? "" : !!p.derived,
            t.price,
            t.grade,
            t.effective,
            t.remaining,
            t.standard,
          ].join(","),
        ),
      )
      .join("\n")
  return type === "json" ? JSON.stringify(trips, null, 2) : rows
}
