import { useState, useMemo } from "react"
import { Graph } from "./charts"
import {
  Wrench,
  ChartSpline,
  History,
  Fuel,
  Plus,
  ScanLine,
  Trash2,
  Check,
  Activity,
} from "lucide-react"
import {
  act,
  car,
  save,
  scan,
  useStore,
  current,
  vehicle,
  isDemo,
  tell,
} from "./store"
import {
  analyze,
  day,
  num,
  date,
  time,
  fields,
  keys,
  fmt,
  uid,
  type Entry,
  type Trip,
  type Point,
  warnings,
} from "./model"
import { Facts, useNav } from "./ui"
import { Period, periodStart, sum } from "./Trips"
import { due } from "./Garage"
import { FuelPrices } from "./FuelPrices"
const definitions: Record<string, string[]> = {
  P0300: [
    "Random or multiple cylinder misfire",
    "Ignition, fuelling or compression issues",
    "Review freeze-frame conditions and have a technician check ignition and fuel delivery.",
  ],
  P0171: [
    "System too lean, bank 1",
    "Unmetered air or fuel supply issue",
    "Inspect intake connections and review fuel trims.",
  ],
  P0420: [
    "Catalyst efficiency below threshold, bank 1",
    "Exhaust leak, sensor or catalyst issue",
    "Inspect for leaks and review oxygen sensor data before replacing parts.",
  ],
  P0118: [
    "Engine coolant temperature circuit high",
    "Open circuit or sensor connection",
    "Inspect the wiring and compare readings on a cold engine.",
  ],
  P0128: [
    "Coolant below regulating temperature",
    "Thermostat or sensor issue",
    "Check warm-up data against manufacturer specifications.",
  ],
  P0562: [
    "System voltage low",
    "Charging or power supply issue",
    "Have supply voltage and terminal connections checked.",
  ],
  U0100: [
    "Lost communication with engine controller",
    "Controller power or network interruption",
    "Check supply history and seek manufacturer-specific diagnostics.",
  ],
}
function Readings({
  point,
  history = [],
}: {
  point: Point
  history?: Point[]
}) {
  return (
    <Facts
      items={Object.fromEntries(
        keys
          .slice(0, -2)
          .map((k) => [
            (point.derived && k === "rate" ? "Est. " : "") + fields[k][0],
            point[k] == null
              ? history.some((p) => p[k] != null)
                ? "N/A · Stale"
                : "N/A"
              : fmt(k, point[k]) + " " + fields[k][1],
          ]),
      )}
    />
  )
}
export function Diagnostics() {
  const s = useStore(),
    { show } = useNav(),
    scans = s.scans[s.current] ?? [],
    [selected, choose] = useState(0),
    r = scans[selected],
    connected = isDemo() || s.status === "Connected"
  const point = current(),
    warn = warnings(point, s.options.limits)
  return (
    <div className="stack diagnosticLayout">
      <section className="card panel stack">
        <div className="row wrap">
          <h2>
            <ScanLine />
            Read-only diagnostics
          </h2>
          <button
            className="primary"
            disabled={s.busy}
            onClick={() =>
              connected
                ? act(async () => {
                    await scan()
                    choose(0)
                  })
                : show("Connect vehicle")
            }
          >
            {!connected
              ? "Connect vehicle"
              : s.busy
                ? "Scanning…"
                : isDemo()
                  ? "Run demo scan"
                  : "Read fault codes"}
          </button>
        </div>
        <p>
          {isDemo() ? "Simulated scan · sample vehicle" : s.status} · Standard
          OBD-II access. Manufacturer-specific modules may be unavailable.
        </p>
        {r ? (
          <>
            <Facts
              items={{
                "Stored DTCs": r.codes?.length ?? "N/A",
                "Reported PIDs": r.pids.length || "N/A",
                "Readiness monitors":
                  r.ready.filter((x) => !x.startsWith("MIL")).length || "N/A",
              }}
            />
            <span>
              {isDemo() ? "Demo scan" : "Saved scan"} · {date(r.t)} ·{" "}
              {time(r.t)} · {r.location}
            </span>
            {r.codes === null ? (
              <p>Stored codes unavailable</p>
            ) : !r.codes.length ? (
              <b className="green">No stored codes reported</b>
            ) : (
              r.codes.map((c) => {
                const [title, cause, step] = definitions[c] ?? [
                  "Definition unavailable",
                  "Vehicle-specific fault",
                  "Look up this exact code in the manufacturer’s service information.",
                ]
                const recurring = scans.filter((a) =>
                  a.codes?.includes(c),
                ).length
                const lamp = r.ready.some((x) => /^MIL on/i.test(x))
                return (
                  <div
                    key={c}
                    className={
                      "fault stack" + (lamp || recurring > 1 ? " priority" : "")
                    }
                  >
                    <small className="amber">
                      {lamp
                        ? "MIL on · Prioritise inspection"
                        : recurring > 1
                          ? "Recurring · Review history"
                          : "Review required"}{" "}
                      · Code severity unavailable
                    </small>
                    <b className="amber">
                      {c} ·{" "}
                      {
                        (
                          {
                            P: "Powertrain",
                            C: "Chassis",
                            B: "Body",
                            U: "Network",
                          } as Record<string, string>
                        )[c[0]]
                      }{" "}
                      · {title}
                    </b>
                    <p>Possible cause — {cause}</p>
                    <p>{step}</p>
                    <small>
                      Reported in {recurring}{" "}
                      {recurring === 1 ? "scan" : "scans"}
                    </small>
                  </div>
                )
              })
            )}
            <h3>Emissions readiness</h3>
            <div className="tools chips">
              {r.ready.length
                ? r.ready.map((x) => (
                    <small
                      key={x}
                      className={
                        /incomplete|MIL on|not ready/i.test(x)
                          ? "amber"
                          : / ready|MIL off/i.test(x)
                            ? "green"
                            : ""
                      }
                    >
                      {x}
                    </small>
                  ))
                : "Unavailable"}
            </div>
            <h3>Freeze frame</h3>
            {Object.keys(r.freeze).some((k) => k !== "t") ? (
              <Readings point={r.freeze} />
            ) : (
              <p>No freeze-frame data reported.</p>
            )}
          </>
        ) : (
          <p>No diagnostic scans recorded.</p>
        )}
        <h3>
          Supported PIDs{" "}
          {s.pids.length ? "· current ECU" : r ? "· saved scan" : ""}
        </h3>
        {s.pids.length > 0 && (
          <small>
            Fuel level (2F) ·{" "}
            {s.pids.includes("2F") ? "Supported" : "Not reported"} · Fuel rate
            (5E) · {s.pids.includes("5E") ? "Supported" : "Not reported"} ·
            Airflow (10) ·{" "}
            {s.pids.includes("10") ? "Supported" : "Not reported"}
          </small>
        )}
        <div className="tools chips">
          {(s.pids.length ? s.pids : (r?.pids ?? [])).map((id) => (
            <small key={id}>
              {id}{" "}
              {
                (
                  {
                    "01": "Readiness",
                    "04": "Load",
                    "05": "Coolant",
                    "0C": "RPM",
                    "0D": "Speed",
                    "0F": "Intake",
                    "10": "Airflow",
                    "11": "Throttle",
                    "2F": "Fuel",
                    "42": "Voltage",
                    "5E": "Fuel rate",
                  } as Record<string, string>
                )[id]
              }
            </small>
          ))}
          {!s.pids.length && !r?.pids.length && (
            <p>Connect an adapter to discover supported readings.</p>
          )}
        </div>
      </section>
      <section className="card panel stack">
        <h2>
          <Activity />
          {isDemo()
            ? "Sample readings"
            : keys.some((k) => point[k] != null)
              ? "Live readings"
              : s.recent.some((p) => keys.some((k) => p[k] != null))
                ? "Stale readings"
                : "Readings unavailable"}
        </h2>
        {warn.map((a) => (
          <b key={a} className="amber">
            {a}
          </b>
        ))}
        <Readings point={point} history={s.recent} />
      </section>
      <section className="card panel stack">
        <h2>
          <History />
          Diagnostic history
        </h2>
        {scans.map((r, i) => (
          <button
            key={r.t}
            aria-pressed={selected === i}
            onClick={() => {
              choose(i)
              window.scrollTo(0, 0)
            }}
          >
            {date(r.t)} · {time(r.t)} · {r.codes?.length ?? "N/A"} codes
          </button>
        ))}
        {!scans.length && <p>No previous scans</p>}
      </section>
    </div>
  )
}
export function Records({ fuel, trips }: { fuel: boolean; trips: Trip[] }) {
  const s = useStore(),
    v = car(),
    [period, set] = useState("All time"),
    [form, add] = useState(false),
    { go } = useNav()
  const entries = s.entries
    .filter((e) => e.car === s.current && e.category !== "Refuel")
    .sort((a, b) => b.date.localeCompare(a.date))
  const rows = entries.filter((e) => e.date >= periodStart(period))
  const first = periodStart(period)
  const reports = useMemo(
    () =>
      !fuel
        ? []
        : trips
            .filter((t) => day(t.start) >= first)
            .map((t) => ({ t, a: analyze(t, s.options.limits) })),
    [fuel, trips, first, s.options.limits],
  )
  const reminders = entries
    .filter((e) => e.at || e.due)
    .sort(
      (a, b) =>
        Number(!!due(b, v)) - Number(!!due(a, v)) ||
        (a.due || "9999").localeCompare(b.due || "9999") ||
        (a.at || Infinity) - (b.at || Infinity),
    )
  const total = sum(rows.map((e) => e.amount)),
    litres = sum(reports.map((x) => x.a.litres))
  const change = (list: Entry[]) => save({ entries: list })
  return (
    <div className="stack">
      {fuel && (
        <section className="card panel">
          <FuelPrices key={v.id} litres={litres} />
        </section>
      )}
      <section className="card panel stack">
        <div className="row wrap">
          <h2>
            {fuel ? <Fuel /> : <Wrench />}
            {fuel ? "Trip fuel & costs" : "Maintenance overview"}
          </h2>
          <Period value={period} set={set} />
        </div>
        <Facts
          items={
            fuel
              ? {
                  "Recorded trips": reports.length,
                  "Est. trip fuel": num(litres, 2) + " L",
                  "Saved trip costs": reports.some((x) => x.a.cost != null)
                    ? "RM " + num(sum(reports.map((x) => x.a.cost)), 2)
                    : "N/A",
                  "Est. idle fuel":
                    num(sum(reports.map((x) => x.a.idleFuel)), 2) + " L",
                }
              : {
                  Odometer: num(v.odo) + " km",
                  "Service expenses": "RM " + num(total ?? 0, 2),
                  "Reminders due": entries.filter((e) => due(e, v)).length,
                  "Latest coolant": fmt("temp", current().temp) + " °C",
                  "Latest voltage": fmt("volts", current().volts) + " V",
                }
          }
        />
        {!fuel && (
          <>
            <form
              className="tools"
              onSubmit={(e) => {
                e.preventDefault()
                void vehicle({
                  ...v,
                  odo: Number(new FormData(e.currentTarget).get("odo")),
                })
                tell("Odometer updated")
              }}
            >
              <label>
                Manual mileage (km)
                <input
                  required
                  type="number"
                  name="odo"
                  min="0"
                  step="any"
                  defaultValue={v.odo}
                />
              </label>
              <button>Update</button>
            </form>
            <h3>Upcoming service</h3>
            {!reminders.length && (
              <small>
                Add a service with a mileage or date reminder to track it here.
              </small>
            )}
            {reminders.map((e) => (
              <div className="row wrap" key={e.id}>
                <div className="serviceProgress">
                  <b className={due(e, v) ? "amber" : ""}>
                    {e.category} · {due(e, v) ? "Due now" : "Reminder"} {e.due}{" "}
                    {e.at ? num(e.at, 0) + " km" : ""}
                  </b>
                  {e.at > e.odo && (
                    <>
                      <progress
                        aria-label={e.category + " service interval"}
                        value={Math.max(0, v.odo - e.odo)}
                        max={e.at - e.odo}
                      />
                      <small>
                        {num(Math.abs(e.at - v.odo), 0)} km{" "}
                        {v.odo > e.at ? "overdue" : "remaining"} · serviced at{" "}
                        {num(e.odo, 0)} km
                      </small>
                    </>
                  )}
                </div>
                <button
                  onClick={() =>
                    change(
                      s.entries.map((x) =>
                        x.id === e.id ? { ...x, at: 0, due: "" } : x,
                      ),
                    )
                  }
                >
                  <Check />
                  Dismiss
                </button>
              </div>
            ))}
          </>
        )}
      </section>
      {!fuel && (
        <section className="card panel stack">
          <div className="row wrap">
            <h2>
              <History />
              Service history
            </h2>
            <button className="primary" onClick={() => add(!form)}>
              <Plus />
              {form ? "Cancel" : "Add service"}
            </button>
          </div>
          {form && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault()
                const f = Object.fromEntries(new FormData(e.currentTarget))
                const entry: Entry = {
                  id: uid(),
                  car: s.current,
                  category: String(f.category),
                  date: String(f.date),
                  amount: +f.amount,
                  litres: 0,
                  odo: +f.odo,
                  due: String(f.due ?? ""),
                  at: +f.at || 0,
                  note: String(f.note),
                }
                void change([entry, ...s.entries])
                add(false)
              }}
            >
              <div className="formGrid">
                <label>
                  Date
                  <input
                    required
                    name="date"
                    type="date"
                    defaultValue={day(Date.now())}
                  />
                </label>
                <label>
                  Service
                  <select name="category">
                    {["Engine oil", "Battery", "Tyres", "Other"].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Amount (RM)
                  <input
                    name="amount"
                    type="number"
                    step=".01"
                    min="0"
                    required
                  />
                </label>
                <label>
                  Odometer (km)
                  <input
                    name="odo"
                    required
                    type="number"
                    min="0"
                    step="any"
                    defaultValue={Math.round(v.odo)}
                  />
                </label>
                {!fuel && (
                  <>
                    <label>
                      Next due date
                      <input type="date" name="due" />
                    </label>
                    <label>
                      Next due (km)
                      <input type="number" min="0" name="at" />
                    </label>
                  </>
                )}
                <label>
                  Notes
                  <input name="note" />
                </label>
              </div>
              <button>Save record</button>
            </form>
          )}
          {!rows.length && <p>No records in this period.</p>}
          {rows.map((e) => (
            <div className="row wrap" key={e.id}>
              <div>
                <b>
                  {e.category} · RM {num(e.amount, 2)}{" "}
                </b>
                <small>
                  {e.date} · {num(e.odo)} km · {e.note}
                </small>
              </div>
              <button
                className="icon"
                aria-label="Delete record"
                onClick={() => {
                  if (confirm("Delete this record?"))
                    void change(s.entries.filter((x) => x.id !== e.id))
                }}
              >
                <Trash2 />
              </button>
            </div>
          ))}
        </section>
      )}
      {fuel && (
        <section className="card panel stack">
          <h2>
            <ChartSpline />
            Efficiency trend
          </h2>
          {reports.length > 0 && (
            <Graph
              key={period}
              title="Est. consumption"
              unit="L/100 km"
              data={reports.map((r) => r.a.eff).reverse()}
              labels={reports.map((r) => date(r.t.start)).reverse()}
            />
          )}
          <h3>Estimated trip consumption</h3>
          {!reports.length && <p>No trips recorded</p>}
          {reports.map(({ t, a }) => (
            <button
              className="row wrap"
              key={t.id}
              onClick={() => go("Trips", t)}
            >
              {date(t.start)} · {t.from}
              <span>
                {num(a.eff)} L/100 km · {num(a.eff ? 100 / a.eff : undefined)}{" "}
                km/L {a.cost != null && " · RM " + num(a.cost, 2)}
              </span>
            </button>
          ))}
        </section>
      )}
    </div>
  )
}
