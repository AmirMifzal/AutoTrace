import { test } from "node:test"
import assert from "node:assert/strict"
import {
  analyze,
  finish,
  freshPoint,
  enrich,
  exportFile,
  createTrip,
  limits,
  distance,
  type Point,
} from "../src/model.ts"
import { examples } from "../src/demo.ts"
function trip(points: Point[]) {
  return finish({
    ...createTrip("test", 2, 0),
    points,
    end: points.at(-1)?.t ?? 0,
  })
}
test("speed integration, fuel cost, idle and sensor availability", () => {
  const a = analyze(
    trip(
      Array.from({ length: 61 }, (_, i) => ({
        t: i * 1000,
        speed: 60,
        rate: 6,
        rpm: 2000,
      })),
    ),
    limits,
  )
  assert.ok(Math.abs(a.km! - 1) < 1e-6)
  assert.ok(Math.abs(a.cost! - 0.2) < 1e-6)
  assert.ok(Math.abs(a.eff! - 10) < 1e-6)
  assert.equal(a.idle, 0)
  assert.equal(a.score, 100)
})
test("a GPS-only trip has no ECU or fuel readings", () => {
  const p = trip([
    { t: 0, lat: 3, lng: 100, gps: 36 },
    { t: 10000, gps: 36, lat: 3.001, lng: 100 },
  ])
  const a = analyze(p, limits)
  assert.equal(a.avg, 36)
  assert.equal(a.km, 0.1)
  assert.equal(a.litres, undefined)
  assert.equal(a.idle, undefined)
  assert.match(p.to, /3.00100/)
  assert.ok(
    Math.abs(
      distance({ t: 0, lat: 0, lng: 0 }, { t: 0, lat: 0, lng: 1 }) - 111.195,
    ) < 0.001,
  )
})
test("gaps do not fabricate distance or efficiency", () => {
  const a = analyze(
    trip([
      { t: 0, speed: 48, rate: 4 },
      { t: 35000, speed: 100, rate: 4 },
    ]),
    limits,
  )
  assert.equal(a.km, undefined)
  assert.equal(a.score, undefined)
  assert.equal(a.eff, undefined)
})
test("behaviour episodes are debounced, limits must be explicit", () => {
  const ps = Array.from({ length: 140 }, (_, i) => ({
    t: i * 1000,
    speed: i === 0 ? 50 : 0,
    rpm: i < 3 ? 5100 : 900,
    volts: 11,
  }))
  const labels = analyze(trip(ps), limits).events.map((e) => e.label)
  assert.deepEqual(labels, [
    "Low module voltage",
    "High RPM",
    "Harsh braking",
    "Excessive idling",
  ])
  assert.equal(
    analyze(trip([{ t: 0, speed: 60, limit: 50 }]), limits).events[0].label,
    "Over speed limit",
  )
})
test("petrol MAF is estimated, measured rate wins", () => {
  assert.equal(enrich({ t: 0, maf: 10 }, false).rate, undefined)
  assert.equal(enrich({ t: 0, maf: 10 }, true).derived, true)
  assert.equal(enrich({ t: 0, maf: 10, rate: 3, speed: 60 }, true).eff, 5)
})
test("exports retain blank values and route points", () => {
  const t = trip([{ t: 0, speed: 0 }])
  assert.equal(JSON.parse(exportFile([t], "json"))[0].points[0].speed, 0)
  assert.match(exportFile([t], "csv"), /Z,,,,0,/)
  assert.equal(analyze(examples()[0], limits).score, 92)
})

test("live snapshots expire without changing recorded data or losing a real zero", () => {
  const stopped = { t: 5000, speed: 0, rpm: 720 }
  assert.equal(freshPoint(stopped, 8499).speed, 0)
  for (const p of [
    freshPoint(stopped, 4999),
    freshPoint(stopped, 8500),
    freshPoint(undefined, 5000),
  ])
    assert.deepEqual(p, { t: 0 })
  assert.equal(stopped.rpm, 720)
})
