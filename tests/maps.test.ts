import { test } from "node:test"
import assert from "node:assert/strict"
import { routeSegments, shade, colours } from "../src/mapRoute.ts"
import {
  attachMap,
  saveKey,
  readKey,
  removeKey,
  needsReload,
} from "../src/mapsClient.ts"

test("speed colouring uses zero, GPS fallback and missing data correctly", () => {
  assert.equal(shade({ t: 0, speed: 0, gps: 120 }, "speed"), colours[0])
  assert.equal(shade({ t: 0, gps: 30 }, "speed"), colours[1])
  assert.equal(shade({ t: 0, speed: 60 }, "speed"), colours[2])
  assert.equal(shade({ t: 0, speed: 90 }, "speed"), colours[3])
  assert.equal(shade({ t: 0 }, "speed"), "#8994a8")
})
test("route batches retain transition points, omit other sensors, and break across missing GPS", () => {
  const p = (t: number, speed: number) => ({
    t,
    lat: 3,
    lng: t,
    speed,
    rpm: 2000,
  })
  const result = routeSegments(
    [p(0, 5), p(1, 6), p(2, 11), p(3, 40), { t: 4 }, p(5, 50), p(6, 54)],
    "speed",
  )
  assert.deepEqual(
    result.map((x) => x.path.map((p) => p.lng)),
    [
      [0, 1, 2],
      [2, 3],
      [5, 6],
    ],
  )
  assert.deepEqual(result[0].path[0], { lat: 3, lng: 0 })
})

test("browser key lifecycle, map reuse, authentication and offline failures", async () => {
  const storage = new Map<string, string>()
  const win = Object.assign(new EventTarget(), {
    setTimeout,
    autoTraceMapReady: () => {},
    gm_authFailure: () => {},
  })
  let scripts = 0,
    maps = 0,
    tiles = () => {},
    failures: string[] = [],
    success: boolean[] = []
  const node = () => ({
    style: {},
    remove() {},
    append() {},
    replaceChildren() {},
  })
  const host = node() as unknown as HTMLElement
  Object.assign(globalThis, {
    localStorage: {
      getItem: (k: string) => storage.get(k),
      setItem: (k: string, v: string) => storage.set(k, v),
      removeItem: (k: string) => storage.delete(k),
    },
    window: win,
    document: {
      createElement: node,
      head: {
        append() {
          scripts++
          queueMicrotask(() => win.autoTraceMapReady())
        },
      },
    },
    google: {
      maps: {
        Map: class {
          el: HTMLElement
          constructor(el: HTMLElement) {
            this.el = el
            el.style.cssText += ";position:relative"
            maps++
          }
          getDiv() {
            return this.el
          }
        },
        event: {
          trigger(map: google.maps.Map) {
            assert.match(map.getDiv().style.cssText, /position:relative/)
          },
          addListenerOnce(_: unknown, event: string, fn: () => void) {
            assert.equal(event, "tilesloaded")
            tiles = fn
            return { remove() {} }
          },
        },
      },
    },
  })
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { onLine: true },
  })
  const mount = () =>
    attachMap(
      host,
      (_, reused) => success.push(reused),
      (m) => failures.push(m),
    )
  const settle = () => new Promise((resolve) => setImmediate(resolve))
  mount()
  assert.match(failures.pop()!, /Add a browser key/)
  assert.throws(() => saveKey("  "))
  const dummy = "test-only-".repeat(3)
  saveKey(" " + dummy + " ")
  assert.equal(readKey(), dummy)
  const close = mount()
  await settle()
  assert.deepEqual(success, [])
  tiles()
  assert.deepEqual(success, [false])
  close()
  mount()
  await settle()
  assert.deepEqual(success, [false, true])
  assert.equal(maps, 1)
  assert.equal(scripts, 1)
  win.dispatchEvent(
    Object.assign(new Event("storage"), { key: "other-setting" }),
  )
  assert.deepEqual(failures, [])
  win.dispatchEvent(new Event("offline"))
  assert.match(failures.pop()!, /offline/)
  mount()
  await settle()
  win.gm_authFailure()
  assert.match(failures.pop()!, /rejected/)
  assert.ok(needsReload())
  saveKey(dummy + "B")
  mount()
  assert.match(failures.pop()!, /Reload/)
  removeKey()
  assert.equal(readKey(), "")
  assert.equal(storage.size, 0)
})
