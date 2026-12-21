import { useEffect, useState, useRef } from "react"
import {
  Leaf,
  Gauge,
  BatteryMedium,
  Sun,
  RotateCw,
  Play,
  Check,
  Radio,
} from "lucide-react"
import { screenController, type WakeStatus } from "./wake"
import { act, configure, isDemo, start, toggleEco, useStore } from "./store"
import { useNav } from "./ui"

export function useScreenLock(tripId?: string) {
  const [status, report] = useState<WakeStatus>("Off")
  const ref = useRef<ReturnType<typeof screenController> | null>(null)
  useEffect(() => {
    if (!tripId) {
      report("Off")
      return
    }
    const manager = screenController(
      "wakeLock" in navigator && navigator.wakeLock
        ? () => navigator.wakeLock.request("screen")
        : undefined,
      report,
    )
    ref.current = manager
    const sync = () => void manager.sync(document.visibilityState === "visible")
    const hide = () => void manager.sync(false)
    document.addEventListener("visibilitychange", sync)
    window.addEventListener("pageshow", sync)
    window.addEventListener("pagehide", hide)
    sync()
    return () => {
      document.removeEventListener("visibilitychange", sync)
      window.removeEventListener("pageshow", sync)
      window.removeEventListener("pagehide", hide)
      ref.current = null
      manager.close()
    }
  }, [tripId])
  return { status, retry: () => void ref.current?.retry() }
}

export function RecordingPrompt({
  automatic = false,
}: {
  automatic?: boolean
}) {
  const s = useStore(),
    { show } = useNav()
  const [eco, setEco] = useState(automatic ? (s.options.autoEco ?? true) : true)
  return (
    <>
      <div className="batteryNote">
        <BatteryMedium />
        <p>
          Keeping the screen awake increases battery use. GPS, Bluetooth and
          motion sensors also use power. Trips use local storage.
        </p>
      </div>
      <small>
        {automatic
          ? "Authorise future automatic trips while connected."
          : isDemo()
            ? "Demo trip · Simulated readings only."
            : s.gps
              ? "This trip includes GPS location and available telemetry."
              : "This trip records telemetry without location."}{" "}
        Keep AutoTrace visible. Battery saver may release the wake lock and
        background browser recording can pause.
      </small>
      <div className="modeChoices" role="group" aria-label="Recording mode">
        {([true, false] as const).map((value) => {
          const Icon = value ? Leaf : Gauge
          return (
            <button
              key={String(value)}
              aria-pressed={eco === value}
              onClick={() => setEco(value)}
            >
              <Icon />
              <div>
                <b>{value ? "Eco Recording" : "Standard Recording"}</b>
                <small>
                  {value
                    ? "Black screen with essential readings. Maps and charts pause."
                    : "Full dashboard, maps and charts."}
                </small>
              </div>
              {eco === value && <Check />}
            </button>
          )
        })}
      </div>
      <small>
        Both modes request a screen wake lock and use the same sensor sampling
        rates.
      </small>
      <button
        className="primary"
        disabled={s.busy}
        onClick={() =>
          act(async () => {
            if (automatic) await configure({ auto: true, autoEco: eco })
            else await start(eco)
            show()
          })
        }
      >
        <Play />
        {automatic ? "Enable automatic recording" : "Start Recording"}
      </button>
      <button disabled={s.busy} onClick={() => show()}>
        Cancel
      </button>
      {automatic && s.options.auto && s.options.autoEco == null && (
        <button
          className="link"
          onClick={() => {
            void configure({ auto: false })
            show()
          }}
        >
          Disable automatic recording
        </button>
      )}
      {!automatic && isDemo() && (
        <button className="link" onClick={() => show("Vehicles")}>
          Use my vehicle
        </button>
      )}
    </>
  )
}

export function RecordingBar({
  lock,
}: {
  lock: ReturnType<typeof useScreenLock>
}) {
  const s = useStore(),
    eco = !!s.draft?.eco
  const { status, retry } = lock
  const problem = ["Unsupported", "Denied", "Released", "Unavailable"].includes(
    status,
  )
  return (
    <div className="recordingBar">
      <div className="tools">
        <b className="rec">
          <Radio />
          {isDemo() ? "Demo recording" : "Recording"}
        </b>
        <small role="status" className={problem ? "amber" : ""}>
          <Sun />
          Wake lock · {status}
        </small>
      </div>
      <button
        role="switch"
        aria-label="Eco recording"
        aria-checked={eco}
        disabled={s.busy}
        onClick={() => act(toggleEco)}
      >
        <Leaf />
        {eco ? "Eco on" : "Eco off"}
      </button>
      {eco && (
        <small className="ecoHint">Turn Eco off for the full dashboard.</small>
      )}
      {problem && (
        <div className="wakeWarning">
          <small>The screen may turn off. Keep this page visible.</small>
          {status !== "Unsupported" && (
            <button className="textBtn" onClick={retry}>
              <RotateCw />
              Retry
            </button>
          )}
        </div>
      )}
    </div>
  )
}
