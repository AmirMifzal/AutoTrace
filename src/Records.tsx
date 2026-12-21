import { useState } from "react"
import { Plus, ScanLine, Trash2, Check, Activity } from "lucide-react"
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
import { due, Price } from "./Garage"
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
function Readings({ point }: { point: Point }) {
  return (
    <Facts
      items={Object.fromEntries(
        keys
          .slice(0, -2)
          .map((k) => [
            (point.derived && k === "rate" ? "Est. " : "") + fields[k][0],
            fmt(k, point[k]) + " " + fields[k][1],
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
  const warn = warnings(current(), s.options.limits)
  return (
    <div className="stack">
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
            <span>
              {date(r.t)} · {time(r.t)} · {r.location}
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
                return (
                  <div key={c} className="inset stack">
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
                      Reported in{" "}
                      {scans.filter((a) => a.codes?.includes(c)).length} scans
                    </small>
                  </div>
                )
              })
            )}
            <h3>Emissions readiness</h3>
            <p>{r.ready.join(" · ") || "Unavailable"}</p>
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
        <p>
          {(s.pids.length ? s.pids : (r?.pids ?? [])).join(" · ") ||
            "Connect an adapter to discover supported readings."}
        </p>
      </section>
      <section className="card panel stack">
        <h2>
          <Activity />
          {isDemo() ? "Sample readings" : "Live readings"}
        </h2>
        {warn.map((a) => (
          <b key={a} className="amber">
            {a}
          </b>
        ))}
        <Readings point={current()} />
      </section>
      <section className="card panel stack">
        <h2>Diagnostic history</h2>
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
    .filter((e) => e.car === s.current && (e.category === "Refuel") === fuel)
    .sort((a, b) => b.date.localeCompare(a.date))
  const rows = entries.filter((e) => e.date >= periodStart(period))
  const reports = trips
    .filter((t) => day(t.start) >= periodStart(period))
    .map((t) => ({ t, a: analyze(t, s.options.limits) }))
  const total = sum(rows.map((e) => e.amount)),
    litres = sum(reports.map((x) => x.a.litres))
  const change = (list: Entry[]) => save({ entries: list })
  return (
    <div className="stack">
      <section className="card panel stack">
        <div className="row wrap">
          <h2>{fuel ? "Fuel overview" : "Maintenance overview"}</h2>
          <Period value={period} set={set} />
        </div>
        <Facts
          items={
            fuel
              ? {
                  "Refuelling expenses": "RM " + num(total ?? 0, 2),
                  Purchased: num(sum(rows.map((e) => e.litres)) ?? 0) + " L",
                  "Est. trip fuel": num(litres, 2) + " L",
                  "Est. trip cost":
                    "RM " + num(sum(reports.map((x) => x.a.cost)), 2),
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
        {fuel ? (
          <Price />
        ) : (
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
            {entries
              .filter((e) => e.at || e.due)
              .map((e) => (
                <div className="row wrap" key={e.id}>
                  <b className={due(e, v) ? "amber" : ""}>
                    {e.category} · {due(e, v) ? "Due now" : "Reminder"} {e.due}{" "}
                    {e.at ? num(e.at, 0) + " km" : ""}
                  </b>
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
      <section className="card panel stack">
        <div className="row wrap">
          <h2>{fuel ? "Refuelling records" : "Service history"}</h2>
          <button className="primary" onClick={() => add(!form)}>
            <Plus />
            {form ? "Cancel" : fuel ? "Add refuelling" : "Add service"}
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
                category: fuel ? "Refuel" : String(f.category),
                date: String(f.date),
                amount: +f.amount,
                litres: +f.litres || 0,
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
              {fuel ? (
                <label>
                  Litres
                  <input
                    required
                    name="litres"
                    type="number"
                    min=".01"
                    step=".01"
                  />
                </label>
              ) : (
                <label>
                  Service
                  <select name="category">
                    {["Engine oil", "Battery", "Tyres", "Other"].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
              )}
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
                {fuel ? " · " + num(e.litres, 2) + " L" : ""}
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
      {fuel && (
        <section className="card panel stack">
          <h2>Estimated trip consumption</h2>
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
                km/L
              </span>
            </button>
          ))}
        </section>
      )}
    </div>
  )
}
