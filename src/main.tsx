import { useState, useEffect, useMemo, useCallback } from "react"
import { createRoot } from "react-dom/client"
import "@fontsource-variable/inter/index.css"
import "./style.css"
import {
  Bell,
  Bluetooth,
  CarFront,
  ChevronDown,
  ChevronRight,
  Clock3,
  Ellipsis,
  FlaskConical,
  Gauge,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Route,
  SlidersHorizontal,
  Square,
  Sun,
  Radio,
  ShieldCheck,
} from "lucide-react"
import {
  analyze,
  date,
  duration,
  fields,
  fmt,
  keys,
  num,
  type Key,
  type Trip,
  velocity,
} from "./model"
import {
  act,
  boot,
  car,
  configure,
  current,
  erase,
  isDemo,
  stop,
  tell,
  useStore,
} from "./store"
import {
  Modal,
  Navigation,
  pages,
  useNav,
  type Dialog,
  type Page,
  Facts,
} from "./ui"
import { Metric, Score, SensorGraph } from "./charts"
import { MapPanel, Plot } from "./Map"
import { Trips } from "./Trips"
import {
  Connections,
  Settings,
  useAlerts,
  VehicleForm,
  Vehicles,
} from "./Garage"
import { Diagnostics, Records } from "./Records"

import { RecordingBar, RecordingPrompt, useScreenLock } from "./Recording"
import { speedCheck } from "./model"
function Home({ last }: { last?: Trip }) {
  const s = useStore(),
    v = car(),
    { go, show } = useNav(),
    t = s.draft ?? last,
    r = useMemo(() => t && analyze(t, s.options.limits), [t, s.options.limits]),
    demo = isDemo(),
    active = !!s.draft
  const live = current()
  const list = s.recent.map((p, i) => ({
    ...p,
    km: active && i === s.recent.length - 1 ? r?.km : undefined,
    minutes: active && t ? (p.t - t.start) / 60000 : undefined,
  }))
  if (!live.t && list.length)
    list.push({ t: 0, km: undefined, minutes: undefined })
  const link = () => t && go(active ? "Map" : "Trips", active ? undefined : t)
  return (
    <div className="home">
      <section className={"hero card " + (demo ? "sample" : "")}>
        {v.image ? (
          <img src={v.image} alt={v.name} />
        ) : (
          <CarFront className="carIcon" />
        )}
        <div className="vehicleInfo">
          <div className="eyebrow">
            <CarFront />
            {demo ? "Demo vehicle" : "Active vehicle"}
          </div>
          <button className="carName" onClick={() => show("Vehicles")}>
            {v.name}
            <ChevronDown />
          </button>
          <div className="spec">
            {v.year}
            <i />
            {v.capacity}L{demo ? " Turbo" : ""}
            <i />
            {num(v.odo, 0)} km
          </div>
          <div className="signals" aria-label="Sensor status">
            <span className={!demo && s.status === "Connected" ? "on" : ""}>
              <Bluetooth />
              OBD-II ·{" "}
              {demo ? "Demo" : s.status === "Disconnected" ? "Off" : s.status}
            </span>
            <span className={!demo && live.lat != null ? "on" : ""}>
              <Radio />
              GPS ·{" "}
              {demo
                ? "Demo"
                : !s.gps
                  ? "Off"
                  : live.lat != null
                    ? "Fix"
                    : "Searching"}
            </span>
          </div>
          <div className="actions">
            <button
              className={active ? "stop" : "primary"}
              disabled={s.busy}
              onClick={() => show(active ? "Stop trip" : "Start trip")}
            >
              {active ? (
                <>
                  <Square fill="currentColor" />
                  {s.restored ? "Save trip" : "Stop trip"}
                </>
              ) : (
                <>
                  <Play fill="currentColor" />
                  Start trip
                </>
              )}
            </button>
            <button onClick={() => show("Connect vehicle")}>
              <Bluetooth />
              {s.status === "Connected"
                ? "Connected"
                : s.gps
                  ? "GPS enabled"
                  : "Connect vehicle"}
            </button>
          </div>
        </div>
      </section>
      {active && t && r && (
        <div className="card strip row wrap">
          <b className="green">
            {s.restored ? "Paused" : demo ? "Recording demo" : "Recording"} ·{" "}
            {duration(r.seconds)}
          </b>
          <span>{num(r.km, 2)} km</span>
          <span>Est. {num(r.litres, 2)} L</span>
          <button onClick={() => go("Map")}>View route</button>
        </div>
      )}
      {!demo && s.gps && s.status === "Connected" && (
        <div className="card strip row wrap" role="status">
          <span>
            OBD-II {fmt("speed", current().speed)} km/h · GPS{" "}
            {fmt("gps", current().gps)} km/h
          </span>
          {!!live.t && speedCheck(s.recent) && (
            <b className="amber">
              Speed mismatch · check GPS reception and adapter
            </b>
          )}
        </div>
      )}
      <div className="sectionHead row">
        <h2>{demo ? "Demo telemetry" : "Vehicle telemetry"}</h2>
        <button className="textBtn" onClick={() => show("Customise widgets")}>
          <SlidersHorizontal />
          Customise
        </button>
      </div>
      <div className="metrics">
        {s.options.widgets.map((k) => (
          <Metric
            demo={demo}
            key={k}
            k={k}
            points={list}
            click={() => show(k)}
          />
        ))}
      </div>
      <div className="lower">
        <section className="card latest">
          <div className="row">
            <h2>
              <Route />
              {active ? "Current trip" : "Last trip"}
            </h2>
            <button
              className="link"
              onClick={() => go(active ? "Map" : "Trips")}
            >
              {active ? "View map" : "View trips"}
              <ChevronRight />
            </button>
          </div>
          {t && r ? (
            <button className="tripPreview" onClick={link}>
              <Plot points={t.points} demo={demo} mini />
              <div className="tripInfo">
                <b>
                  {active
                    ? s.restored
                      ? "Recovered journey"
                      : "Recording journey"
                    : t.from + " – " + t.to}
                </b>
                <div>
                  <span>
                    <Route />
                    {num(r.km)} km
                  </span>
                  <span>
                    <Clock3 />
                    {duration(r.seconds)}
                  </span>
                  <span>{date(t.start)}</span>
                </div>
              </div>
            </button>
          ) : (
            <p className="empty">
              Start your first trip to see its route here.
            </p>
          )}
        </section>
        <section className="card scoring">
          <div className="row">
            <h2>
              <Gauge />
              Driving score
            </h2>
            <button className="link" onClick={() => go("Analytics")}>
              Analytics
              <ChevronRight />
            </button>
          </div>
          <Score report={r} />
          <div className="scoringFoot">
            <ShieldCheck />
            {!r
              ? "No trip recorded"
              : (active ? "Current trip" : "Last trip") +
                " · " +
                r.events.length +
                " recorded events"}
          </div>
        </section>
      </div>
    </div>
  )
}
function DialogBody({ d }: { d: Dialog }) {
  const { go, show } = useNav(),
    s = useStore(),
    alerts = useAlerts(),
    widgets = s.options.widgets,
    [chosen, choose] = useState(widgets)
  if (d === "Vehicles") return <Vehicles />
  if (d === "Data source")
    return (
      <>
        <p>
          {isDemo()
            ? "Demo mode uses simulated telemetry, journeys and scans. Your real vehicle records are kept separate."
            : "Only available sensor readings appear on this profile. Missing readings appear as N/A."}
        </p>
        <Vehicles />
      </>
    )
  if (d === "Edit vehicle" || d === "Add vehicle")
    return <VehicleForm edit={d === "Edit vehicle"} />
  if (d === "More")
    return (
      <>
        {all.slice(4).map((p) => {
          const Icon = pages[p]
          return (
            <button key={p} onClick={() => go(p)}>
              <Icon />
              {p}
            </button>
          )
        })}
      </>
    )
  if (d === "Connect vehicle") return <Connections />
  if (d === "Automatic recording") return <RecordingPrompt automatic />
  if (d === "Start trip")
    return !isDemo() && !s.gps && s.status !== "Connected" ? (
      <Connections />
    ) : (
      <RecordingPrompt />
    )
  if (d === "Stop trip")
    return (
      <>
        <p>
          {s.restored
            ? "Save this recovered journey to"
            : "End the recording and save it to"}{" "}
          {car().name}?
        </p>
        <button
          className="primary"
          onClick={() =>
            act(async () => {
              const t = await stop()
              go("Trips", t)
            })
          }
        >
          {s.restored ? "Save recovered trip" : "Stop and save trip"}
        </button>
        <button onClick={() => show()}>
          {s.restored ? "Cancel" : "Keep recording"}
        </button>
      </>
    )
  if (d === "Notifications")
    return (
      <>
        {alerts.length ? (
          alerts.map((a, i) => <p key={i}>{a}</p>)
        ) : (
          <p>No current alerts or service reminders.</p>
        )}
        <button onClick={() => go("Settings")}>Alert settings</button>
      </>
    )
  if (d === "Delete data")
    return (
      <>
        <p>
          This permanently removes all local vehicles, locations, trips,
          expenses, scans and settings. The demo profile will reset.
        </p>
        <button className="danger" onClick={() => act(erase)}>
          Delete all local records
        </button>
      </>
    )
  if (d === "Customise widgets")
    return (
      <>
        <div className="formGrid">
          {keys.map((k) => (
            <label className="row" key={k}>
              {fields[k][0]}
              <input
                type="checkbox"
                checked={chosen.includes(k)}
                onChange={() =>
                  choose(
                    chosen.includes(k)
                      ? chosen.filter((x) => x !== k)
                      : [...chosen, k],
                  )
                }
              />
            </label>
          ))}
        </div>
        <button
          className="primary"
          disabled={!chosen.length}
          onClick={() => {
            void configure({ widgets: chosen })
            show()
          }}
        >
          Save widgets
        </button>
      </>
    )
  const k = d as Key,
    trip = s.draft,
    points =
      k === "minutes" || k === "km"
        ? (trip?.points.map((p, i) => ({
            ...p,
            minutes: (p.t - trip.start) / 60000,
            km:
              i === trip.points.length - 1
                ? analyze(trip, s.options.limits).km
                : undefined,
          })) ?? [])
        : s.recent
  return (
    <>
      <SensorGraph k={k} points={points} />
      <p>
        {isDemo()
          ? "Simulated data"
          : k === "rate" && current().derived
            ? "Estimated from mass airflow"
            : !current().t && s.recent.length
              ? "Stale · recent history"
              : "Recent readings"}{" "}
        · {fields[k][1]}
      </p>
      <button onClick={() => go("Analytics")}>Historical analytics</button>
    </>
  )
}
const all = Object.keys(pages) as Page[]
function Drive({
  trip,
  onExit,
  lock,
  eco,
}: {
  trip: Trip
  onExit: () => void
  lock: ReturnType<typeof useScreenLock>
  eco: boolean
}) {
  const { show } = useNav(),
    p = current()
  return (
    <div className={"drive stack" + (eco ? " ecoDrive" : "")}>
      <RecordingBar lock={lock} />
      <div className="row">
        <b>{duration((trip.end - trip.start) / 1000)}</b>
        <span>
          {isDemo()
            ? "Simulated speed"
            : p.speed != null
              ? "OBD-II"
              : p.gps != null
                ? "GPS"
                : "No speed data"}
        </span>
      </div>
      <div className="driveSpeed">
        {num(velocity(p), 0)}
        <small>km/h</small>
      </div>
      <Facts
        items={{
          "Engine RPM": fmt("rpm", p.rpm),
          Coolant: fmt("temp", p.temp) + " °C",
          "Fuel level": fmt("fuel", p.fuel) + " %",
          "GPS speed": fmt("gps", p.gps) + " km/h",
        }}
      />
      <button className="stop" onClick={() => show("Stop trip")}>
        <Square />
        Stop trip
      </button>
      {!eco && <button onClick={onExit}>Exit driving view</button>}
    </div>
  )
}
function App() {
  const [dismissed, dismiss] = useState(""),
    [drive, focus] = useState("")
  const s = useStore(),
    [page, set] = useState<Page>(() =>
      location.pathname.endsWith("/settings.html") ? "Settings" : "Home",
    ),
    [dialog, show] = useState<Dialog>(),
    [collapsed, toggle] = useState(false),
    [id, detail] = useState<string>(),
    alerts = useAlerts()
  const active = s.restored ? undefined : s.draft,
    lock = useScreenLock(active?.id),
    eco = !!active?.eco
  const driving =
    active &&
    (eco || (!isDemo() && dismissed !== active.id && drive === active.id))
  useEffect(() => {
    if (!s.draft && dialog === "Stop trip") show(undefined)
    if (
      active &&
      (dialog === "Start trip" || (eco && dialog && dialog !== "Stop trip"))
    )
      show(undefined)
  }, [active?.id, s.draft?.id, dialog, eco])
  useEffect(() => {
    if (!isDemo() && !eco && s.draft && (velocity(current()) ?? 0) > 10)
      focus(s.draft.id)
  }, [s.draft])
  const go = useCallback((p: Page, t?: Trip) => {
    if (p !== "Settings" && location.pathname.endsWith("/settings.html"))
      history.replaceState(null, "", "./")
    set(p)
    detail(t?.id)
    show(undefined)
    window.scrollTo(0, 0)
  }, [])
  const navigation = useMemo(() => ({ go, show }), [go])
  useEffect(() => {
    document.documentElement.classList.toggle("light", s.options.light)
  }, [s.options.light])
  const trips = useMemo(
    () => s.trips.filter((t) => t.car === s.current),
    [s.trips, s.current],
  )
  if (!s.loaded)
    return (
      <div className="launch">
        <img src="/mark.svg" alt="AutoTrace" width="128" />
        {s.message}
      </div>
    )
  const latest = trips[0],
    demo = isDemo()
  function nav(p: Page) {
    const Icon = pages[p]
    return (
      <button
        key={p}
        title={p}
        aria-current={page === p ? "page" : undefined}
        onClick={() => go(p)}
      >
        <Icon />
        <span>{p}</span>
      </button>
    )
  }
  return (
    <Navigation.Provider value={navigation}>
      <div
        className={
          "shell " + (collapsed ? "collapsed" : "") + (eco ? " eco" : "")
        }
      >
        {driving && active ? (
          <Drive
            trip={active}
            lock={lock}
            eco={eco}
            onExit={() => dismiss(active.id)}
          />
        ) : (
          <>
            <aside>
              <button
                aria-label="AutoTrace home"
                className="brand"
                onClick={() => go("Home")}
              >
                <img src="/mark.svg" alt="" />
                <b>AutoTrace</b>
              </button>
              <nav>
                <small>Overview</small>
                {all.slice(0, 5).map(nav)}
                <small>Vehicle</small>
                {[all[5], all[6], all[7]].map(nav)}
              </nav>
              <nav className="bottom">
                {nav("Settings")}
                <button
                  title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                  onClick={() => toggle(!collapsed)}
                >
                  {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
                  <span>Collapse</span>
                </button>
              </nav>
            </aside>
            <main>
              <header>
                <h1>
                  {page === "Home" ? (
                    <>
                      <img
                        className="mobileMark"
                        src="/mark.svg"
                        alt="AutoTrace"
                      />
                      Dashboard
                    </>
                  ) : (
                    page
                  )}
                </h1>
                <div
                  className={
                    "tools top" +
                    (active && page !== "Home" ? " recording" : "")
                  }
                >
                  {active && page !== "Home" && (
                    <button
                      className="stop compact"
                      onClick={() => show("Stop trip")}
                    >
                      <Square />
                      Stop
                    </button>
                  )}
                  <button
                    className={"source " + (demo ? "demo" : "")}
                    onClick={() =>
                      show(demo ? "Data source" : "Connect vehicle")
                    }
                  >
                    {demo ? <FlaskConical /> : <Radio />}
                    {demo
                      ? "Demo mode"
                      : s.gps && s.status !== "Connected"
                        ? "GPS enabled"
                        : s.status}
                    <ChevronDown />
                  </button>
                  <div className="divider" />
                  <button
                    className="icon theme"
                    aria-label="Switch theme"
                    onClick={() => configure({ light: !s.options.light })}
                  >
                    {s.options.light ? <Moon /> : <Sun />}
                  </button>
                  <button
                    aria-label="Notifications"
                    className="icon relative"
                    onClick={() => show("Notifications")}
                  >
                    <Bell />
                    {alerts.length > 0 && <i className="dot" />}
                  </button>
                </div>
              </header>
              {active && <RecordingBar lock={lock} />}
              {!s.draft && s.options.auto && s.options.autoEco == null && (
                <button
                  className="strip"
                  onClick={() => show("Automatic recording")}
                >
                  Review power settings to resume automatic recording
                </button>
              )}
              {s.restored && (
                <div className="row wrap strip card">
                  <span>Recovered trip · Recording paused</span>
                  {page !== "Home" && (
                    <button onClick={() => show("Stop trip")}>Save trip</button>
                  )}
                </div>
              )}
              {page === "Home" ? (
                <Home last={latest} />
              ) : page === "Map" ? (
                <MapPanel
                  key={s.draft?.id ?? s.current}
                  trip={s.draft ?? (demo ? latest : undefined)}
                />
              ) : page === "Trips" || page === "Analytics" ? (
                <Trips
                  id={id}
                  trips={trips}
                  analytics={page === "Analytics"}
                  key={page}
                />
              ) : page === "Diagnostics" ? (
                <Diagnostics key={s.current} />
              ) : page === "Settings" ? (
                <Settings />
              ) : page === "Vehicles" ? (
                <Vehicles garage />
              ) : (
                <Records
                  key={page + s.current}
                  trips={trips}
                  fuel={page === "Fuel & costs"}
                />
              )}
            </main>
            <nav className="mobileNav">
              {all.slice(0, 4).map(nav)}
              <button
                aria-current={all.indexOf(page) > 3 ? "page" : undefined}
                onClick={() => show("More")}
              >
                <Ellipsis />
                <span>More</span>
              </button>
            </nav>
          </>
        )}
        {dialog && (
          <Modal
            title={
              keys.includes(dialog as Key) ? fields[dialog as Key][0] : dialog
            }
          >
            <DialogBody key={dialog} d={dialog} />
          </Modal>
        )}
        {s.message && (
          <button className="toast" role="status" onClick={() => tell("")}>
            {s.message}
          </button>
        )}
        {s.busy && <div className="loading" />}
      </div>
    </Navigation.Provider>
  )
}
createRoot(document.getElementById("root")!).render(<App />)
boot().catch(() =>
  tell("Local storage could not open. Allow site storage and reload."),
)
if (
  import.meta.env.PROD &&
  "serviceWorker" in navigator &&
  !(location.hostname === "localhost" && !location.port)
)
  navigator.serviceWorker
    .register("/sw.js", { updateViaCache: "none" })
    .catch(() => tell("Offline cache unavailable."))
