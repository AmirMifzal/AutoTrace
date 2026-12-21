export type WakeStatus =
  | "Off"
  | "Requesting"
  | "Active"
  | "Hidden"
  | "Unsupported"
  | "Denied"
  | "Released"
  | "Unavailable"

type Sentinel = Pick<
  WakeLockSentinel,
  "released" | "release" | "addEventListener"
>
type RequestLock = () => Promise<Sentinel>

// One controller per recording. A browser can resolve a request after the
// page was hidden, the trip ended, or another request already succeeded.
export function screenController(
  request: RequestLock | undefined,
  report: (status: WakeStatus) => void,
) {
  let generation = 0,
    visible = false,
    closed = false,
    pending = false
  let held: Sentinel | undefined
  function discard(lock: Sentinel) {
    if (!lock.released) void lock.release().catch(() => {})
  }
  function suspend() {
    generation++
    pending = false
    const lock = held
    held = undefined
    if (lock) discard(lock)
  }
  async function acquire() {
    if (closed || !visible || pending || held) return
    if (!request) {
      report("Unsupported")
      return
    }
    const id = ++generation
    pending = true
    report("Requesting")
    try {
      const lock = await request()
      if (id !== generation) {
        discard(lock)
        return
      }
      if (lock.released) {
        report("Released")
        return
      }
      held = lock
      lock.addEventListener(
        "release",
        () => {
          if (held !== lock) return
          held = undefined
          // Respect system power policy. A manual retry or visibility
          // transition may request another lock without a retry loop.
          report("Released")
        },
        { once: true },
      )
      report("Active")
    } catch (error) {
      if (id === generation)
        report(
          error instanceof Error && error.name === "NotAllowedError"
            ? "Denied"
            : "Unavailable",
        )
    } finally {
      if (id === generation) pending = false
    }
  }
  return {
    sync(show: boolean) {
      if (closed) return
      visible = show
      if (show) return acquire()
      suspend()
      report("Hidden")
    },
    retry: acquire,
    close() {
      closed = true
      suspend()
    },
  }
}
