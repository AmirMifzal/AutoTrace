import { useEffect, useMemo, useState, memo } from "react"
import {
  Download,
  Pause,
  Play,
  Clock3,
  Route,
  Trash2,
  ChevronDown,
  ChartSpline,
  ChevronLeft,
  Pencil,
} from "lucide-react"
import {
  android,
  native,
  useStore,
  act,
  deleteTrip,
  updateTrip,
  tell,
} from "./store"
import {
  fields,
  keys,
  fmt,
  day,
  num,
  date,
  time,
  duration,
  analyze,
  type Key,
  type Trip,
  exportFile,
  type Report,
} from "./model"
import { Facts, useNav } from "./ui"
import { Graph, Score, SensorGraph } from "./charts"
import { MapPanel, Plot } from "./Map"
export function download(trips: Trip[], type: "json" | "csv") {
  if (android) {
    void act(() =>
      native.exportFile({
        text: exportFile(trips, type),
        json: type === "json",
      }),
    )
    return
  }
  const blob = new Blob([exportFile(trips, type)], {
    type: type === "json" ? "application/json" : "text/csv",
  })
  const a = document.createElement("a")
  a.href = URL.createObjectURL(blob)
  a.download = "autotrace-" + day(Date.now()) + "." + type
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
function Exports({ trips }: { trips: Trip[] }) {
  return (
    <div className="tools">
      {(["csv", "json"] as const).map((type) => (
        <button
          disabled={!trips.length}
          key={type}
          onClick={() => download(trips, type)}
        >
          <Download />
          {type.toUpperCase()}
        </button>
      ))}
    </div>
  )
}
function Replay({ trip: t, trips }: { trip: Trip; trips: Trip[] }) {
  const { go } = useNav(),
    s = useStore(),
    [play, run] = useState(false),
    [pos, seek] = useState(0),
    [rate, speed] = useState(1),
    [metric, select] = useState<Key>("speed"),
    [compare, set] = useState(""),
    [edit, change] = useState(false),
    [remove, del] = useState(false)
  const a = useMemo(() => analyze(t, s.options.limits), [t, s.options.limits]),
    other = trips.find((x) => x.id === compare),
    ps = t.points,
    last = ps.length - 1,
    p = ps[pos]
  useEffect(() => {
    if (!play) return
    let offset = (p?.t ?? t.start) - t.start,
      stamp = performance.now()
    const timer = setInterval(() => {
      const target = t.start + offset + (performance.now() - stamp) * rate
      seek((i) => {
        while (i < last && ps[i + 1].t <= target) i++
        return i
      })
      if (target >= t.end) run(false)
    }, 100)
    return () => clearInterval(timer)
  }, [play, rate, t])
  function jump(i: number) {
    seek(i)
    run(false)
  }
  return (
    <div className="stack">
      <div className="row wrap">
        <button onClick={() => go("Trips")}>
          <ChevronLeft />
          All trips
        </button>
        <Exports trips={[t]} />
      </div>
      <section className="card panel stack">
        <div className="row wrap">
          <h2>
            {t.from} – {t.to}
          </h2>
          <button
            className="icon"
            aria-label="Edit route names"
            onClick={() => change(!edit)}
          >
            <Pencil />
          </button>
        </div>
        {edit && (
          <form
            className="tools"
            onSubmit={(e) => {
              e.preventDefault()
              const f = new FormData(e.currentTarget)
              void act(async () => {
                await updateTrip({
                  ...t,
                  from: String(f.get("from")),
                  to: String(f.get("to")),
                })
                change(false)
              })
            }}
          >
            <input name="from" required defaultValue={t.from} />
            <input name="to" required defaultValue={t.to} />
            <button>Save</button>
          </form>
        )}
        <span>
          {date(t.start)} · {time(t.start)} – {time(t.end)}
        </span>
        <TripFacts a={a} />
        <div className="tools">
          <select
            aria-label="Compare trips"
            value={compare}
            onChange={(e) => set(e.target.value)}
          >
            <option value="">Compare with another trip</option>
            {trips
              .filter((x) => x.id !== t.id)
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {date(x.start)} · {x.from} – {x.to}
                </option>
              ))}
          </select>
        </div>
        {other && <TripFacts a={analyze(other, s.options.limits)} />}
      </section>
      {p && (
        <>
          <MapPanel trip={t} index={pos} onIndex={jump} />
          <section className="card panel stack">
            <div className="row">
              <h2>Journey replay</h2>
              <span>{time(p.t)}</span>
            </div>
            <div className="tools playback">
              <button
                className="primary"
                aria-label={play ? "Pause" : "Play"}
                onClick={() => {
                  if (pos === last) seek(0)
                  run(!play)
                }}
              >
                {play ? <Pause /> : <Play />}
              </button>
              <input
                aria-label="Journey timeline"
                type="range"
                min={0}
                max={last}
                value={pos}
                onChange={(e) => jump(+e.target.value)}
              />
              <select
                aria-label="Replay speed"
                value={rate}
                onChange={(e) => speed(+e.target.value)}
              >
                {[0.5, 1, 2, 5, 10, 30, 60].map((v) => (
                  <option value={v} key={v}>
                    {v}×
                  </option>
                ))}
              </select>
            </div>
            <Facts
              items={Object.fromEntries(
                keys
                  .filter((k) => !["km", "minutes"].includes(k))
                  .map((k) => [
                    (p.derived && k === "rate" ? "Est. " : "") + fields[k][0],
                    fmt(k, p[k]) + " " + fields[k][1],
                  ]),
              )}
            />
          </section>
          <section className="card panel stack">
            <MetricSelect value={metric} set={select} />
            <SensorGraph k={metric} points={ps} compare={other?.points} />
            {other && <small>Compared by relative sample position.</small>}
          </section>
        </>
      )}
      <section className="card panel">
        <h2>Driving score</h2>
        <Score report={a} />
        <small>
          100 minus four points per driving event. Based on available sensors
          and current thresholds.
        </small>
      </section>
      {remove ? (
        <div className="tools">
          <button onClick={() => del(false)}>Cancel</button>
          <button
            className="danger"
            onClick={() =>
              act(async () => {
                await deleteTrip(t.id)
                go("Trips")
                tell("Trip deleted")
              })
            }
          >
            Confirm permanent deletion
          </button>
        </div>
      ) : (
        <button onClick={() => del(true)}>
          <Trash2 />
          Delete trip
        </button>
      )}
    </div>
  )
}
function TripFacts({ a }: { a: Report }) {
  return (
    <>
      <Facts
        items={{
          Distance: num(a.km, 2) + " km",
          Duration: duration(a.seconds),
          "Average speed": num(a.avg) + " km/h",
          "Top speed": num(a.max) + " km/h",
          "Idle time": a.idle == null ? "N/A" : duration(a.idle),
          "Est. fuel": num(a.litres, 2) + " L",
          "Est. idle fuel": num(a.idleFuel, 2) + " L",
          "Est. cost": a.cost == null ? "N/A" : "RM " + num(a.cost, 2),
          "Est. consumption": num(a.eff) + " L/100 km",
          "Est. economy": num(a.eff ? 100 / a.eff : undefined) + " km/L",
          Score: num(a.score, 0),
          Events: a.events.length,
        }}
      />
      {a.seconds - a.covered > 5 && (
        <small>
          Incomplete distance coverage · {duration(a.covered)} measured
        </small>
      )}
      {a.litres != null && a.seconds - a.fuelSeconds > 5 && (
        <small>Partial fuel data · {duration(a.fuelSeconds)} covered</small>
      )}
    </>
  )
}
export function MetricSelect({
  value,
  set,
}: {
  value: Key
  set: (k: Key) => void
}) {
  return (
    <select
      aria-label="Sensor"
      value={value}
      onChange={(e) => set(e.target.value as Key)}
    >
      {keys.slice(0, -2).map((k) => (
        <option key={k} value={k}>
          {fields[k][0]}
        </option>
      ))}
    </select>
  )
}
export function periodStart(period: string) {
  const now = new Date()
  now.setHours(0, 0, 0, 0)
  if (period === "Weekly") now.setDate(now.getDate() - ((now.getDay() + 6) % 7))
  if (period === "Monthly") now.setDate(1)
  return period === "All time" ? "" : day(+now)
}
export function Period({
  value,
  set,
}: {
  value: string
  set: (p: string) => void
}) {
  return (
    <select
      aria-label="Summary period"
      value={value}
      onChange={(e) => set(e.target.value)}
    >
      {["All time", "Daily", "Weekly", "Monthly"].map((x) => (
        <option key={x}>{x}</option>
      ))}
    </select>
  )
}
export function sum(a: (number | undefined)[]) {
  const b = a.filter((n) => n != null)
  return b.length ? b.reduce((x, y) => x + y, 0) : undefined
}
const Journey = memo(function Journey({
  trip: t,
  report: a,
}: {
  trip: Trip
  report: Report
}) {
  const { go } = useNav()
  return (
    <details className="card journey">
      <summary>
        <div className="routeThumb" aria-hidden>
          <Plot points={t.points} demo={t.car === "demo"} mini thumbnail />
        </div>
        <div className="routeText">
          <small>
            {date(t.start)} · {time(t.start)}
          </small>
          <b>
            {t.from} → {t.to}
          </b>
          <div className="tools">
            <small>
              <Route />
              {num(a.km)} km
            </small>
            <small>
              <Clock3 />
              {duration(a.seconds)}
            </small>
          </div>
        </div>
        <ChevronDown />
      </summary>
      <div className="journeyDetail">
        <Facts
          items={{
            "Est. consumption": num(a.eff) + " L/100 km",
            "Est. cost": a.cost == null ? "N/A" : "RM " + num(a.cost, 2),
            "Driving score": a.score ?? "N/A",
            Events: a.events.length,
          }}
        />
        <button className="primary" onClick={() => go("Trips", t)}>
          <Play />
          Trip details & replay
        </button>
      </div>
    </details>
  )
})
function previousRange(start: string, period: string) {
  if (!start) return
  const end = new Date(start + "T00:00:00")
  const before = new Date(end)
  if (period === "Monthly") before.setMonth(before.getMonth() - 1)
  else before.setDate(before.getDate() - (period === "Weekly" ? 7 : 1))
  end.setDate(end.getDate() - 1)
  return [day(+before), day(+end)]
}
export function Trips({
  trips,
  analytics,
  id,
}: {
  trips: Trip[]
  analytics: boolean
  id?: string
}) {
  const s = useStore(),
    [query, search] = useState(""),
    [from, start] = useState(""),
    [to, end] = useState(""),
    [period, set] = useState("All time"),
    [sensor, change] = useState<Key>("speed"),
    [metric, trend] = useState("Distance"),
    [sel, choose] = useState("")
  const first = periodStart(period)
  const filtered = useMemo(
    () =>
      trips.filter((t) =>
        (t.from + " " + t.to).toLowerCase().includes(query.toLowerCase()),
      ),
    [trips, query],
  )
  const matches = useMemo(
    () =>
      filtered.filter(
        (t) =>
          day(t.start) >= from &&
          day(t.start) >= first &&
          (!to || day(t.start) <= to),
      ),
    [filtered, from, first, to],
  )
  const stats = useMemo(
    () => matches.map((t) => analyze(t, s.options.limits)),
    [matches, s.options.limits],
  )
  const prior = useMemo(() => {
    if (!analytics || from || to) return
    const range = previousRange(first, period)
    if (!range) return
    const previous = filtered.filter(
      (t) => day(t.start) >= range[0] && day(t.start) <= range[1],
    )
    return {
      range,
      count: previous.length,
      km: sum(previous.map((t) => analyze(t, s.options.limits).km)),
    }
  }, [analytics, from, to, first, period, filtered, s.options.limits])
  const t = trips.find((x) => x.id === id),
    chosen = matches.find((x) => x.id === sel) ?? matches[0]
  if (t) return <Replay trip={t} trips={trips} />
  const scans =
    s.scans[s.current]
      ?.filter(
        (x) =>
          day(x.t) >= from &&
          day(x.t) >= periodStart(period) &&
          (!to || day(x.t) <= to),
      )
      .slice()
      .reverse() ?? []
  const totalKm = sum(stats.map((a) => a.km)),
    totalCost = sum(stats.map((a) => a.cost))
  const series: Record<string, [(number | undefined)[], string]> = {
    Distance: [stats.map((a) => a.km), "km"],
    "Fuel consumption": [stats.map((a) => a.eff), "L/100 km est."],
    "Driving score": [stats.map((a) => a.score), "/ 100"],
    Events: [stats.map((a) => a.events.length), "events"],
    Faults: [scans.map((x) => x.codes?.length), "DTCs"],
  }
  return (
    <div className="stack">
      <section className="card panel stack">
        <div className="row wrap">
          <h2>
            {analytics ? <ChartSpline /> : <Route />}
            {analytics ? "Historical trends" : "Trip history"}
          </h2>
          <Exports trips={matches} />
        </div>
        <div className="tools filter">
          <input
            type="search"
            value={query}
            placeholder="Search trips"
            onChange={(e) => search(e.target.value)}
          />
          <Period value={period} set={set} />
          <label>
            From
            <input
              type="date"
              value={from}
              onChange={(e) => start(e.target.value)}
            />
          </label>
          <label>
            To
            <input
              type="date"
              value={to}
              onChange={(e) => end(e.target.value)}
            />
          </label>
        </div>
        <Facts
          items={{
            Trips: matches.length,
            Distance: totalKm == null ? "N/A" : num(totalKm) + " km",
            Duration: duration(sum(stats.map((a) => a.seconds)) ?? 0),
            "Est. fuel cost":
              totalCost == null ? "N/A" : "RM " + num(totalCost, 2),
          }}
        />
        {analytics && (
          <div className="comparison">
            {prior ? (
              <>
                <small>Previous period · {prior.range.join(" – ")}</small>
                <b>
                  {prior.count} trips · {num(prior.km)} km
                </b>
                <small>
                  Change to date · {matches.length - prior.count > 0 ? "+" : ""}
                  {matches.length - prior.count} trips
                  {prior.km != null &&
                    totalKm != null &&
                    " · " + num(totalKm - prior.km) + " km change"}
                </small>
              </>
            ) : (
              <small>
                {from || to
                  ? "Clear custom dates to compare calendar periods."
                  : "Select Daily, Weekly or Monthly to compare with the previous calendar period."}
              </small>
            )}
          </div>
        )}
      </section>
      {analytics && (
        <>
          <section className="card panel stack">
            <select
              aria-label="Trend"
              value={metric}
              onChange={(e) => trend(e.target.value)}
            >
              {Object.keys(series).map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <Graph
              key={metric + period}
              title={metric}
              unit={series[metric][1]}
              data={
                metric === "Faults"
                  ? series[metric][0]
                  : series[metric][0].slice().reverse()
              }
              labels={
                metric === "Faults"
                  ? scans.map((x) => date(x.t))
                  : matches.map((t) => date(t.start)).reverse()
              }
            />
          </section>
          {chosen && (
            <section className="card panel stack">
              <div className="tools">
                <select
                  aria-label="Trip"
                  value={chosen.id}
                  onChange={(e) => choose(e.target.value)}
                >
                  {matches.map((x) => (
                    <option value={x.id} key={x.id}>
                      {date(x.start)} · {x.from} – {x.to}
                    </option>
                  ))}
                </select>
                <MetricSelect value={sensor} set={change} />
              </div>
              <SensorGraph k={sensor} points={chosen.points} />
            </section>
          )}
        </>
      )}
      {!matches.length && (
        <p className="card empty">No journeys match this view.</p>
      )}
      <div className="journeyList">
        {matches.map((t, i) => (
          <Journey key={t.id} trip={t} report={stats[i]} />
        ))}
      </div>
    </div>
  )
}
