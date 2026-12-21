import { test } from "node:test"
import assert from "node:assert/strict"
import { screenController, type WakeStatus } from "../src/wake.ts"

class Screen extends EventTarget {
  released = false
  async release() {
    this.released = true
    this.dispatchEvent(new Event("release"))
  }
}
test("hold a single screen lock, suspend while hidden, resume and release on stop", async () => {
  const screens: Screen[] = [],
    status: WakeStatus[] = []
  const ctrl = screenController(
    async () => {
      const lock = new Screen()
      screens.push(lock)
      return lock
    },
    (s) => status.push(s),
  )
  await Promise.all([ctrl.sync(true), ctrl.sync(true)])
  assert.equal(screens.length, 1)
  assert.equal(status.at(-1), "Active")
  await ctrl.sync(false)
  assert.ok(screens[0].released)
  assert.equal(status.at(-1), "Hidden")
  await ctrl.retry()
  assert.equal(screens.length, 1)
  await ctrl.sync(true)
  assert.equal(screens.length, 2)
  ctrl.close()
  assert.ok(screens[1].released)
  await ctrl.sync(true)
  assert.equal(screens.length, 2)
})
test("power saver or system revocation permits a manual retry without a loop", async () => {
  let calls = 0
  const screen = new Screen(),
    log: WakeStatus[] = []
  const ctrl = screenController(
    async () => {
      if (++calls === 1)
        throw new DOMException("Power saving", "NotAllowedError")
      if (calls === 2) return screen
      return new Screen()
    },
    (v) => log.push(v),
  )
  await ctrl.sync(true)
  assert.equal(log.at(-1), "Denied")
  await ctrl.retry()
  assert.equal(log.at(-1), "Active")
  await screen.release()
  assert.equal(log.at(-1), "Released")
  assert.equal(calls, 2)
  await ctrl.retry()
  assert.equal(log.at(-1), "Active")
  ctrl.close()
})
test("late grants cannot leak a lock or replace a newer trip's status", async () => {
  const resolvers: ((s: Screen) => void)[] = [],
    log: WakeStatus[] = []
  const ctrl = screenController(
    () => new Promise<Screen>((resolve) => resolvers.push(resolve)),
    (v) => log.push(v),
  )
  const first = ctrl.sync(true)
  await ctrl.sync(false)
  const second = ctrl.sync(true)
  const a = new Screen(),
    b = new Screen()
  resolvers[1](b)
  await second
  resolvers[0](a)
  await first
  assert.ok(a.released && !b.released)
  assert.equal(log.at(-1), "Active")
  await ctrl.sync(false)
  const last = ctrl.sync(true),
    c = new Screen()
  ctrl.close()
  resolvers[2](c)
  await last
  assert.ok(c.released && b.released)
  assert.equal(log.at(-1), "Requesting")
})
test("unsupported and failing APIs have distinct nonfatal states", async () => {
  const log: WakeStatus[] = []
  for (const request of [
    undefined,
    async () => {
      throw Error("system failure")
    },
  ]) {
    const ctrl = screenController(request, (v) => log.push(v))
    await ctrl.sync(true)
    ctrl.close()
  }
  assert.deepEqual(log, ["Unsupported", "Requesting", "Unavailable"])
})
