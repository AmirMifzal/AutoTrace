import { MapIntegration } from "./MapIntegration"
import { FuelPrices } from "./FuelPrices"
import { bluetooth } from "./ble"
import { Archive } from "./Archive"
import { useState } from "react"
import {
  Bluetooth,
  CarFront,
  Check,
  Plus,
  Pencil,
  Trash2,
  LocateFixed,
  Smartphone,
  Settings2,
  ShieldCheck,
  Ruler,
  Database,
  SlidersHorizontal,
} from "lucide-react"
import {
  type Vehicle,
  type Limits,
  uid,
  num,
  warnings,
  day,
  type Entry,
} from "./model"
import {
  act,
  car,
  configure,
  current,
  select,
  vehicle,
  android,
  connect,
  connectBle,
  disconnect,
  discover,
  gps,
  isDemo,
  removeCar,
  enableMotion,
  tell,
  useStore,
} from "./store"
import { useNav } from "./ui"
export function Vehicles({ garage = false }: { garage?: boolean }) {
  const s = useStore(),
    { show } = useNav()
  return (
    <div className={garage ? "garage" : "stack"}>
      {s.vehicles.map((v) => {
        const active = v.id === s.current,
          connected = active && s.status === "Connected" && s.pids.length > 0
        const pids = connected ? s.pids : s.scans[v.id]?.[0]?.pids
        return (
          <div
            className={
              garage ? "card profile" + (active ? " active" : "") : "tools"
            }
            key={v.id}
          >
            <button
              className="vehicle"
              disabled={!!s.draft}
              aria-pressed={v.id === s.current}
              onClick={() =>
                act(async () => {
                  if (v.id !== s.current) await select(v.id)
                  show()
                })
              }
            >
              {v.image ? <img src={v.image} alt="" /> : <CarFront />}
              <div>
                {garage && (
                  <small className="profileStatus">
                    {active ? "Active vehicle" : "Select vehicle"}
                  </small>
                )}
                <b>{v.name}</b>
                <small>
                  {v.year} ·{" "}
                  {v.id === "demo" ? "Demo data" : num(v.odo, 0) + " km"}
                </small>
              </div>
              {active && <Check />}
            </button>
            {garage && (
              <div className="profileSpec">
                <small>
                  {v.make} · {v.model} · {v.capacity} L · {v.fuel} ·{" "}
                  {v.transmission}
                </small>
                <b>
                  {v.id === "demo"
                    ? "Demo"
                    : connected
                      ? "Connected"
                      : "Last scan"}{" "}
                  ·{" "}
                  {pids?.length
                    ? pids.length + " supported PIDs"
                    : "PID compatibility unknown"}
                </b>
                {pids?.length ? (
                  <small>
                    {[
                      ["0D", "Speed"],
                      ["0C", "RPM"],
                      ["2F", "Fuel level"],
                      ["5E", "Fuel rate"],
                    ]
                      .map(
                        ([id, name]) =>
                          name + " " + (pids.includes(id) ? "✓" : "N/A"),
                      )
                      .join("  ·  ")}
                  </small>
                ) : null}
              </div>
            )}
            {v.id !== "demo" &&
              (v.id === s.current ? (
                <button
                  className="icon"
                  aria-label="Edit vehicle"
                  disabled={!!s.draft}
                  onClick={() => show("Edit vehicle")}
                >
                  <Pencil />
                </button>
              ) : (
                <button
                  className="icon"
                  aria-label={"Delete " + v.name}
                  disabled={!!s.draft}
                  onClick={() => {
                    if (
                      window.confirm(
                        "Delete " + v.name + " and all of its local records?",
                      )
                    )
                      void act(() => removeCar(v.id))
                  }}
                >
                  <Trash2 />
                </button>
              ))}
          </div>
        )
      })}
      <button
        disabled={!!s.draft}
        className="primary"
        onClick={() => show("Add vehicle")}
      >
        <Plus />
        Add vehicle
      </button>
      {s.draft && <small>Stop recording to change profiles.</small>}
    </div>
  )
}
export function VehicleForm({ edit }: { edit: boolean }) {
  const { show } = useNav(),
    v = edit ? car() : undefined,
    [image, set] = useState(v?.image ?? "")
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        const data = Object.fromEntries(new FormData(e.currentTarget))
        const x: Vehicle = {
          id: v?.id ?? uid(),
          name: String(data.name).trim(),
          make: String(data.make),
          model: String(data.model),
          fuel: String(data.fuel),
          transmission: String(data.transmission),
          year: +data.year,
          capacity: +data.capacity,
          tank: +data.tank,
          odo: +data.odo,
          pricing: v?.fuel === data.fuel ? v?.pricing : undefined,
          adapter: String(data.adapter),
          image,
        }
        void act(async () => {
          if (!x.name) throw Error("Enter a vehicle name.")
          await vehicle(x)
          if (!edit) await select(x.id)
          show()
          tell("Vehicle saved")
        })
      }}
    >
      <div className="formGrid">
        {Object.entries({
          name: "Vehicle name",
          make: "Manufacturer",
          model: "Model",
          year: "Year",
          capacity: "Engine capacity (L)",
          odo: "Odometer (km)",
          tank: "Tank capacity (L)",
          transmission: "Transmission",
          adapter: "Adapter info",
        }).map(([k, label]) => (
          <label key={k}>
            {label}
            <input
              required={k !== "adapter"}
              name={k}
              type={
                ["year", "capacity", "odo", "tank"].includes(k)
                  ? "number"
                  : "text"
              }
              min={k === "year" ? 1886 : 0}
              max={k === "year" ? new Date().getFullYear() + 2 : undefined}
              step={k === "year" ? 1 : "any"}
              defaultValue={v?.[k as Exclude<keyof Vehicle, "pricing">]}
            />
          </label>
        ))}
        <label>
          Fuel type
          <select name="fuel" defaultValue={v?.fuel}>
            {["Petrol", "Diesel", "Hybrid", "Electric", "Other"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Vehicle image · up to 3 MB
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (!file) return
            if (
              file.size > 3000000 ||
              !["image/jpeg", "image/png", "image/webp"].includes(file.type)
            ) {
              tell("Choose a JPG, PNG or WebP under 3 MB.")
              e.target.value = ""
              return
            }
            const r = new FileReader()
            r.onload = () => set(String(r.result))
            r.readAsDataURL(file)
          }}
        />
      </label>
      {image && (
        <button type="button" onClick={() => set("")}>
          Remove image
        </button>
      )}
      <button className="primary">Save vehicle</button>
    </form>
  )
}
export function Connections() {
  const s = useStore(),
    { show } = useNav()
  return (
    <div className="stack">
      <h3>
        <Bluetooth />
        OBD-II · {s.status}
      </h3>
      {isDemo() ? (
        <>
          <p>
            This profile uses sample readings. Select or add your vehicle for
            real GPS and OBD-II data.
          </p>
          <Vehicles />
        </>
      ) : (
        <>
          {android ? (
            <>
              <p>
                Pair your ELM327 Classic SPP adapter in Android settings first.
                AutoTrace requests access to paired devices and reads standard
                OBD-II data only.
              </p>
              <button onClick={() => act(discover)}>
                <Bluetooth />
                Find paired adapters
              </button>
              {s.devices.map((d) => (
                <button
                  key={d.address}
                  disabled={!!s.draft}
                  onClick={() => act(() => connect(d))}
                >
                  {d.name} · {d.address}
                </button>
              ))}
            </>
          ) : (
            <>
              {bluetooth() ? (
                <>
                  <p>
                    While parked, switch the ignition on and disconnect nRF
                    Connect. Choose OBDII in the Bluetooth picker. Keep this
                    page open for recording.
                  </p>
                  {s.status === "Connected" ? (
                    <b className="green">
                      BLE · {s.pids.length} supported PIDs
                    </b>
                  ) : (
                    <button
                      className="primary"
                      disabled={s.busy || s.status === "Reconnecting"}
                      onClick={() => act(connectBle)}
                    >
                      <Bluetooth />
                      {s.status === "Connecting"
                        ? "Checking adapter…"
                        : s.status === "Reconnecting"
                          ? "Reconnecting…"
                          : "Connect Bluetooth LE"}
                    </button>
                  )}
                </>
              ) : (
                <p>
                  Open this site directly in Chrome on Android to connect a BLE
                  adapter. This browser can still record GPS trips.
                </p>
              )}
            </>
          )}
          <button className="primary" onClick={() => act(() => gps(!s.gps))}>
            <LocateFixed />
            {s.gps ? "Disable GPS" : "Enable GPS"}
          </button>
          {!android && (
            <button aria-pressed={s.motion} onClick={() => act(enableMotion)}>
              <Smartphone />
              {s.motion ? "Disable" : "Enable"} phone motion
            </button>
          )}
          <button disabled={!!s.draft} onClick={() => act(disconnect)}>
            Disconnect all
          </button>
          <button className="dialogDone" onClick={() => show()}>
            Done
          </button>
        </>
      )}
    </div>
  )
}
const captions: Record<keyof Limits, string> = {
  accel: "Acceleration (m/s²)",
  brake: "Braking (m/s²)",
  rpm: "High RPM",
  temp: "Coolant (°C)",
  idle: "Idle time (s)",
  volts: "Low voltage (V)",
  change: "Speed reversals / min",
}
export function Settings() {
  const s = useStore(),
    { show } = useNav(),
    o = s.options
  return (
    <div className="stack settingsLayout">
      <MapIntegration />
      <section className="card panel stack">
        <h2>
          <ShieldCheck /> Connectivity & permissions
        </h2>
        <small>
          Bluetooth and location access are requested when enabled. Manage
          ongoing permissions in your browser or Android settings.
        </small>
        <Connections />
      </section>
      <section className="card panel stack">
        <h2>
          <Settings2 />
          Preferences
        </h2>
        {(
          [
            ["light", "Light theme"],
            ["auto", "Automatic trips when connected"],
            ["alerts", "In-app sensor alerts"],
          ] as const
        ).map(([k, label]) => (
          <label className="row" key={k}>
            {label}
            <input
              type="checkbox"
              checked={k === "auto" ? o.auto && o.autoEco != null : o[k]}
              onChange={() =>
                k === "auto" && (!o.auto || o.autoEco == null)
                  ? show("Automatic recording")
                  : configure({ [k]: !o[k] })
              }
            />
          </label>
        ))}
        {o.auto && o.autoEco != null && (
          <button onClick={() => show("Automatic recording")}>
            Automatic mode · {o.autoEco ? "Eco" : "Standard"}
          </button>
        )}
        <small>
          Automatic recording starts after 5 seconds at 10 km/h or faster and
          stops after 3 minutes below 2 km/h. Keep the app open while waiting
          for movement.
        </small>
        <button onClick={() => show("Customise widgets")}>
          Customise widgets
        </button>
        <h3>
          <Ruler />
          Malaysian units
        </h3>
        <small>km · km/h · °C · L/100 km · MYR (RM)</small>
        <details>
          <summary>Fuel type & pricing</summary>
          <Price />
        </details>
      </section>
      <form
        className="card panel stack"
        onSubmit={(e) => {
          e.preventDefault()
          const l = { ...o.limits },
            data = new FormData(e.currentTarget)
          for (const k of Object.keys(l) as (keyof Limits)[])
            l[k] = Number(data.get(k))
          void configure({ limits: l })
          tell("Thresholds saved")
        }}
      >
        <h2>
          <SlidersHorizontal />
          Event thresholds
        </h2>
        <div className="formGrid">
          {(Object.keys(captions) as (keyof Limits)[]).map((k) => (
            <label key={k}>
              {captions[k]}
              <input
                type="number"
                name={k}
                min={k === "change" ? 2 : 0.1}
                step={k === "change" ? 1 : 0.1}
                required
                defaultValue={o.limits[k]}
              />
            </label>
          ))}
        </div>
        <small>
          Review thresholds for your vehicle. Scores update when thresholds
          change. Speed limits are checked only when verified data is available.
        </small>
        <button>Save thresholds</button>
      </form>
      {import.meta.env.VITE_ARCHIVE === "true" && !android && <Archive />}
      <section className="card panel stack">
        <h2>
          <Database />
          Privacy &amp; data management
        </h2>
        <p>
          Trips, diagnostic locations and images stay on this device. Online
          maps send the selected view and search queries to Google. Exports
          include coordinates. Use a locked device and protect exported files.
        </p>
        <button className="danger" onClick={() => show("Delete data")}>
          Delete local data
        </button>
      </section>
    </div>
  )
}
export function Price() {
  return <FuelPrices key={car().id} />
}
export function due(e: Entry, v: Vehicle) {
  return (e.at > 0 && v.odo >= e.at) || (e.due && e.due <= day(Date.now()))
}
export function useAlerts() {
  const s = useStore()
  // Live warnings are still evaluated by the sampler during Eco trips.
  if (s.draft?.eco && !s.restored) return []
  return [
    ...warnings(current(), s.options.limits),
    ...s.entries
      .filter((e) => e.car === s.current && due(e, car()))
      .map((e) => e.category + " service due · " + e.note),
    ...(s.scans[s.current]?.[0]?.codes ?? []).map((c) => "Stored code · " + c),
  ]
}
