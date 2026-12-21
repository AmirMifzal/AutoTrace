import { useEffect, useRef, useState, useMemo } from "react"
import { MapPin, LocateFixed, Search, Layers, TrafficCone } from "lucide-react"
import {
  duration,
  num,
  coords,
  fields,
  fmt,
  located,
  time,
  type Point,
  type Trip,
  type Key,
  analyze,
  type Fix,
} from "./model"
import { act, current, gps, isDemo, useStore } from "./store"
import { useNav } from "./ui"
import {
  mapKeyChanged,
  attachMap,
  readKey,
  overview,
  needsReload,
} from "./mapsClient"
import {
  shade,
  scale,
  colours,
  position,
  routeSegments,
  type Scale,
} from "./mapRoute"
type XY = [number, number]
function project(fix: Fix[], demo: boolean) {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity
  for (const p of fix) {
    minX = Math.min(minX, p.lng)
    maxX = Math.max(maxX, p.lng)
    minY = Math.min(minY, p.lat)
    maxY = Math.max(maxY, p.lat)
  }
  const ratio = Math.max(0.01, Math.cos(((minY + maxY) * Math.PI) / 360)),
    z = Math.min(
      560 / ((maxX - minX) * ratio || 0.001),
      184 / (maxY - minY || 0.001),
    )
  return (p: Fix): XY =>
    demo
      ? [
          110 + (480 * (p.lng - 101.677)) / 0.038,
          219 - (186 * (p.lat - 3.126)) / 0.029,
        ]
      : [
          360 + (p.lng - (minX + maxX) / 2) * ratio * z,
          130 - (p.lat - (minY + maxY) / 2) * z,
        ]
}
function City() {
  return (
    <g>
      <defs>
        {[0, 1, 2].map((a) => (
          <pattern
            id={"r" + a}
            width={110 + a * 14}
            height={86 + a * 11}
            key={a}
            patternUnits="userSpaceOnUse"
            patternTransform={"rotate(" + [25, -17, 11][a] + ")"}
          >
            <rect width="100%" height="100%" fill="#171f2b" />
            <path
              d="M0 0H140 M0 0V120 M35 0V55H110 M0 21H140 M12 0V85 M60 21V100 M90 0V104 M12 68H60"
              fill="none"
              stroke="#293443"
              strokeWidth="2"
            />
            <path d="M0 0H140 M0 0V120" stroke="#344050" strokeWidth="5" />
          </pattern>
        ))}
      </defs>
      <path fill="url(#r0)" d="M-200 -100H900V400H-200z" />
      <path fill="url(#r1)" d="M-100 0L260 -50 325 112 187 310 -100 210z" />
      <path fill="url(#r2)" d="M425 20L900 -80 860 414 550 300z" />
      <path
        fill="#173932"
        d="M175 58l42 -42 49 28 -8 47 -48 23 -30 -21zM577 34l34 -16 24 33 -37 22zM350 227l47 -20 20 39 -41 44zM55 115l21 -38 44 15 -17 36z"
      />
      <path
        fill="none"
        stroke="#17476c"
        strokeWidth="9"
        d="M110 306Q125 194 207 175T352 46L382 -20"
      />
      {[
        "M-95 257L100 171 195 170Q244 166 280 97L378 0",
        "M-40 12Q104 36 162 89L262 151 390 192 598 113 741 114",
        "M36 300L161 226 272 221 332 175 430 30 430 -50",
        "M-15 90L115 42 231 0 M415 -20L480 80 520 138 607 182 720 219",
        "M600 -40L535 38 553 114 510 198 494 300",
        "M730 13Q610 82 593 162T730 286",
        "M145 -25L182 71 140 146 149 300",
      ].map((d, i) => (
        <g key={i}>
          <path d={d} fill="none" stroke="#111925" strokeWidth="9" />
          <path d={d} fill="none" stroke="#465264" strokeWidth="5" />
        </g>
      ))}
      <g fill="#a1adbe" fontSize="14" fontWeight="500">
        <text x="293" y="64" fontSize="21">
          Kuala Lumpur
        </text>
        <text x="56" y="130">
          Bangsar
        </text>
        <text x="214" y="207">
          Brickfields
        </text>
        <text x="468" y="170">
          Bukit Bintang
        </text>
        <text x="605" y="41">
          KLCC
        </text>
      </g>
    </g>
  )
}
export function Plot({
  points,
  demo,
  at,
  k,
  events = [],
  jump,
  mini = false,
  thumbnail = false,
}: {
  points: Point[]
  demo: boolean
  at?: number
  k?: Scale
  events?: { index: number; label: string }[]
  jump?: (i: number) => void
  mini?: boolean
  thumbnail?: boolean
}) {
  // Reuse projected geometry as the playback cursor moves. Sample fixes,
  // not raw frames, so sparse GPS still has both endpoints.
  const { route, toXY } = useMemo(() => {
    const fixes = points.filter(located)
    const toXY = project(fixes, demo)
    const stride = Math.max(1, Math.ceil(fixes.length / (mini ? 100 : 1000)))
    const route = fixes
      .filter((_, i) => i % stride === 0 || i === fixes.length - 1)
      .map((p) => {
        const xy = toXY(p)
        if (mini) xy[1] = (xy[1] - 130) * 0.68 + 130
        return { xy, p }
      })
    return { route, toXY }
  }, [points, points.length, demo, mini])
  const current = points[at ?? points.length - 1]
  if (!route.length)
    return (
      <div className="empty">
        <MapPin />
        No recorded coordinates
      </div>
    )
  const line = route.map((a) => a.xy.join(",")).join(" ")
  return (
    <div className={"plot " + (mini ? "mini" : "")}>
      <svg
        viewBox="0 0 720 260"
        preserveAspectRatio={
          thumbnail ? "none" : mini ? "xMidYMid slice" : "xMidYMid meet"
        }
      >
        {demo && !thumbnail && (
          <g transform={mini ? "translate(0 41.6) scale(1 .68)" : ""}>
            <City />
          </g>
        )}
        <polyline
          points={line}
          stroke="#071724"
          strokeWidth="10"
          strokeLinejoin="round"
          fill="none"
        />
        {k ? (
          route
            .slice(1)
            .map(({ xy, p }, i) => (
              <line
                key={i}
                x1={route[i].xy[0]}
                y1={route[i].xy[1]}
                x2={xy[0]}
                y2={xy[1]}
                strokeWidth="6"
                strokeLinecap="round"
                stroke={shade(p, k)}
              />
            ))
        ) : (
          <polyline
            points={line}
            stroke="#308aff"
            strokeWidth={thumbnail ? 14 : 6}
            strokeLinejoin="round"
            fill="none"
          />
        )}
        {[route[0], route.at(-1)!].map(({ xy }, i) => (
          <circle
            key={i}
            cx={xy[0]}
            cy={xy[1]}
            fill={i ? "#3587ff" : "#12c899"}
            stroke="white"
            strokeWidth="4"
            r={thumbnail ? 18 : 9}
          />
        ))}
        {events.map(({ index, label }) => {
          const p = points[index]
          if (!located(p)) return null
          const [x, y] = toXY(p)
          return (
            <g
              key={index + label}
              onClick={() => jump?.(index)}
              style={{ cursor: "pointer" }}
            >
              <title>
                {label} · {time(p.t)}
              </title>
              <circle r="23" cx={x} cy={y} fill="transparent" />
              <circle
                cx={x}
                cy={y}
                r="11"
                fill="#e58026"
                stroke="#fff"
                strokeWidth="2"
              />
              <text
                x={x}
                y={y + 5}
                textAnchor="middle"
                fill="white"
                fontWeight="800"
              >
                !
              </text>
            </g>
          )
        })}
        {!mini && located(current) && (
          <g
            transform={
              "translate(" +
              toXY(current).join(" ") +
              ") rotate(" +
              (current.heading ?? 0) +
              ")"
            }
            pointerEvents="none"
          >
            <circle r="20" fill="#368bff55" />
            {current.heading == null ? (
              <circle r="9" fill="#287dff" stroke="white" strokeWidth="3" />
            ) : (
              <path
                d="M0 -15L11 12 0 7 -11 12z"
                stroke="white"
                strokeWidth="2"
                fill="#287dff"
              />
            )}
          </g>
        )}
      </svg>
      {!thumbnail && (
        <small>{demo ? "Illustrative map" : "Offline route · north up"}</small>
      )}
    </div>
  )
}
function GoogleView({
  fail,
  points,
  p,
  events,
  jump,
  k,
}: {
  points: Point[]
  p: Point
  events: { index: number; label: string }[]
  fail: (message: string) => void
  jump: (i: number) => void
  k: Scale
}) {
  const ref = useRef<HTMLDivElement>(null),
    [map, set] = useState<google.maps.Map>(),
    [dest, to] = useState(""),
    [info, note] = useState(""),
    [traffic, toggle] = useState(false),
    [sat, view] = useState(false),
    [places, nearby] = useState<google.maps.places.Place[]>([])
  const plan = useRef<google.maps.Polyline[]>([])
  const follow = useRef(true),
    cursor = useRef<google.maps.Marker | null>(null)
  const onJump = useRef(jump)
  onJump.current = jump
  useEffect(() => {
    const detach = attachMap(
      ref.current!,
      (instance) => {
        instance.setOptions({
          center: overview,
          zoom: 12,
          mapTypeId: "roadmap",
        })
        set(instance)
      },
      fail,
    )
    return () => {
      detach()
      plan.current.forEach((line) => line.setMap(null))
    }
  }, [fail])
  useEffect(() => {
    if (!map) return
    map.setMapTypeId(sat ? "satellite" : "roadmap")
    if (!traffic) return
    const layer = new google.maps.TrafficLayer()
    layer.setMap(map)
    return () => layer.setMap(null)
  }, [map, sat, traffic])
  useEffect(() => {
    if (!map) return
    const draw: (google.maps.Polyline | google.maps.Marker)[] = []
    const clear = () =>
      draw.forEach((o) => {
        google.maps.event.clearInstanceListeners(o)
        o.setMap(null)
      })
    try {
      for (const segment of routeSegments(points, k))
        draw.push(
          new google.maps.Polyline({
            map,
            path: segment.path,
            strokeColor: segment.color,
            strokeWeight: 6,
          }),
        )
      if (follow.current) {
        const bounds = new google.maps.LatLngBounds()
        for (const row of points) if (located(row)) bounds.extend(position(row))
        if (!bounds.isEmpty()) {
          if (bounds.getNorthEast().equals(bounds.getSouthWest()))
            map.setOptions({ center: bounds.getCenter(), zoom: 16 })
          else
            map.fitBounds(bounds, { top: 84, left: 36, right: 36, bottom: 40 })
          follow.current = false
        }
      }
      for (const e of events) {
        const row = points[e.index]
        if (!located(row)) continue
        const m = new google.maps.Marker({
          map,
          position: position(row),
          title: e.label + " · " + time(row.t),
        })
        m.addListener("click", () => onJump.current(e.index))
        draw.push(m)
      }
    } catch {
      fail("Google Maps could not draw this route. Showing the local plot.")
    }
    return clear
  }, [map, points, points.length, k, events, fail])
  useEffect(() => {
    if (!map) return
    try {
      const marker = new google.maps.Marker({ clickable: false, zIndex: 1000 })
      cursor.current = marker
      return () => {
        marker.setMap(null)
        cursor.current = null
      }
    } catch {
      fail(
        "Google Maps could not create the position marker. Showing the local plot.",
      )
    }
  }, [map, fail])
  useEffect(() => {
    if (!map || !cursor.current) return
    try {
      if (!located(p)) {
        cursor.current.setMap(null)
        return
      }
      const pos = position(p)
      cursor.current.setOptions({
        map,
        position: pos,
        icon: {
          path:
            p.heading == null
              ? google.maps.SymbolPath.CIRCLE
              : google.maps.SymbolPath.FORWARD_CLOSED_ARROW,
          rotation: p.heading ?? 0,
          scale: 6,
          strokeColor: "white",
          strokeWeight: 2,
          fillColor: "#2684ff",
          fillOpacity: 1,
        },
      })
      const bounds = map.getBounds()
      if (bounds && !bounds.contains(pos) && !plan.current.length)
        map.panTo(pos)
    } catch {
      fail("Google Maps could not update the position. Showing the local plot.")
    }
  }, [map, p.lat, p.lng, p.heading, fail])
  async function search(type: string) {
    if (!located(p)) {
      note("Select a point with a location first.")
      return
    }
    if (type === "route" && !dest.trim()) {
      note("Enter your destination.")
      return
    }
    note("Searching…")
    nearby([])
    try {
      await lookup(type)
    } catch {
      note(
        "Google Maps request failed. Check your connection, search and enabled APIs.",
      )
    }
  }
  async function lookup(type: string) {
    if (!map || !located(p))
      throw Error("Select a point with a location first.")
    const origin = { lat: p.lat, lng: p.lng }
    if (type === "road") {
      const { Geocoder } = await google.maps.importLibrary("geocoding")
      const { results } = await new Geocoder().geocode({ location: origin })
      note(results[0]?.formatted_address ?? "No address found")
    } else if (type === "route") {
      if (!dest.trim()) throw Error("Enter your destination.")
      const { Route } = await google.maps.importLibrary("routes")
      const { routes } = await Route.computeRoutes({
        origin,
        destination: dest,
        travelMode: "DRIVING",
        routingPreference: "TRAFFIC_AWARE",
        fields: ["path", "distanceMeters", "durationMillis", "viewport"],
      })
      if (!ref.current) return
      const r = routes?.[0]
      if (!r) throw Error("No driving route available.")
      plan.current.forEach((l) => l.setMap(null))
      plan.current = r.createPolylines()
      plan.current.forEach((l) => l.setMap(map))
      if (r.viewport) map.fitBounds(r.viewport)
      note(
        ((r.distanceMeters ?? 0) / 1000).toFixed(1) +
          " km · ETA " +
          time(Date.now() + (r.durationMillis ?? 0)),
      )
    } else {
      const { Place } = await google.maps.importLibrary("places")
      const r = await Place.searchNearby({
        fields: ["displayName", "location", "googleMapsURI"],
        includedPrimaryTypes: [type],
        locationRestriction: { center: origin, radius: 3500 },
        maxResultCount: 5,
      })
      nearby(r.places)
      note(r.places.length ? "Nearby results" : "No nearby matches")
    }
  }
  return (
    <>
      <div ref={ref} className="google" />
      {!map && (
        <div className="mapLoading" role="status">
          Loading Google Maps…
        </div>
      )}
      {map && (
        <>
          <div className="tools">
            <button aria-pressed={sat} onClick={() => view(!sat)}>
              <Layers />
              Satellite
            </button>
            <button aria-pressed={traffic} onClick={() => toggle(!traffic)}>
              <TrafficCone />
              Traffic
            </button>
            {Object.entries({
              road: "Current road",
              gas_station: "Petrol",
              car_repair: "Workshops",
              parking: "Parking",
            }).map(([id, name]) => (
              <button key={id} onClick={() => act(() => search(id))}>
                {name}
              </button>
            ))}
          </div>
          <form
            className="tools"
            onSubmit={(e) => {
              e.preventDefault()
              void act(() => search("route"))
            }}
          >
            <input
              placeholder="Destination"
              value={dest}
              onChange={(e) => to(e.target.value)}
            />
            <button className="primary">
              <Search />
              Plan route
            </button>
          </form>
          {info && <p role="status">{info}</p>}
          {places.map((a) => (
            <a
              key={a.googleMapsURI}
              href={a.googleMapsURI ?? undefined}
              target="_blank"
              rel="noreferrer"
            >
              {a.displayName}
            </a>
          ))}
        </>
      )}
    </>
  )
}
export function MapPanel({
  trip,
  index,
  onIndex,
}: {
  trip?: Trip
  index?: number
  onIndex?: (i: number) => void
}) {
  const { go } = useNav()
  const [error, setError] = useState("")
  const [configured, configure] = useState(() => !!readKey())
  const s = useStore(),
    [k, colour] = useState<Scale>("speed"),
    [online, open] = useState(false),
    [selected, pick] = useState<number>()
  useEffect(() => {
    const update = (event: StorageEvent) => {
      if (!mapKeyChanged(event)) return
      configure(!!readKey())
      open(false)
      setError("")
    }
    window.addEventListener("storage", update)
    return () => window.removeEventListener("storage", update)
  }, [])
  const points = trip?.points ?? s.recent,
    at = index ?? selected ?? points.length - 1,
    recorded =
      !!onIndex || selected != null || s.restored || (!s.draft && !!trip),
    p = recorded ? (points[at] ?? { t: 0 }) : current()
  const report = useMemo(
    () => (trip ? analyze(trip, s.options.limits) : undefined),
    [trip, s.options.limits],
  )
  const events = useMemo(() => report?.events ?? [], [report])
  const jump = (i: number) => {
    pick(i)
    onIndex?.(i)
  }
  return (
    <section className="card panel stack mapPanel">
      <div className="row wrap">
        <h2>
          <MapPin />
          {onIndex
            ? "Journey replay"
            : s.restored
              ? "Recovered journey"
              : s.draft
                ? "Recording"
                : isDemo()
                  ? "Demo journey"
                  : "Vehicle location"}
        </h2>
        {report && (
          <div className="tools">
            <b>{num(report.km, 2)} km</b>
            <small>{duration(report.seconds)}</small>
            <small>{events.length} events</small>
          </div>
        )}
      </div>
      <div className="mapStage">
        <div className="mapControls">
          {!trip && !isDemo() && (
            <button onClick={() => act(() => gps(!s.gps))}>
              <LocateFixed />
              {s.gps ? "Stop GPS" : "Enable GPS"}
            </button>
          )}
          <select
            aria-label="Colour route by"
            value={k}
            onChange={(e) => colour(e.target.value as Scale)}
          >
            {Object.keys(scale).map((x) => (
              <option key={x} value={x}>
                {x === "speed" ? "Speed · OBD / GPS" : fields[x as Key][0]}
              </option>
            ))}
          </select>
        </div>
        {online && !error ? (
          <GoogleView fail={setError} {...{ points, p, k, events, jump }} />
        ) : (
          <Plot
            {...{ points, at: recorded || p.t ? at : -1, k, events, jump }}
            demo={isDemo()}
          />
        )}
      </div>
      <div className="tools legend">
        {colours.map((c, i) => (
          <small key={c}>
            <i style={{ background: c }} />
            {(scale[k] * i) / 4}
            {i === 3 ? "+" : "–" + (scale[k] * (i + 1)) / 4}
          </small>
        ))}
        <small>{fields[k][1]} · grey if missing</small>
      </div>
      <div className="row wrap">
        <b>{coords(p)}</b>
        <span>
          {isDemo()
            ? "Demo"
            : recorded
              ? "Recorded"
              : located(p)
                ? "Live"
                : "Waiting for GPS"}{" "}
          · {p.t ? time(p.t) : "No recent data"} · OBD {fmt("speed", p.speed)}{" "}
          km/h · GPS {fmt("gps", p.gps)} km/h · {fmt("rpm", p.rpm)} rpm ·{" "}
          {fmt("temp", p.temp)} °C
        </span>
      </div>
      {(recorded || !!p.t) && events.some((e) => e.index === at) && (
        <div className="inset">
          <b className="amber">
            {events
              .filter((e) => e.index === at)
              .map((e) => e.label)
              .join(" · ")}
          </b>
          <small>
            {time(p.t)} · {fmt("load", p.load)}% load · {fmt("volts", p.volts)}{" "}
            V · {fmt("eff", p.eff)} L/100 km est.
          </small>
        </div>
      )}
      {error && (
        <small className="amber" role="alert">
          {error}
        </small>
      )}
      <div className="tools">
        {configured && !needsReload() ? (
          <button
            onClick={() => {
              open(!online || !!error)
              setError("")
            }}
          >
            {error
              ? "Retry Google Maps"
              : online
                ? "Use offline plot"
                : "Share this view with Google Maps"}
          </button>
        ) : (
          <small>
            {configured
              ? "Reload or update the key in Settings."
              : "Local map · Add a browser key to enable Google Maps."}
          </small>
        )}
        {(!configured || error || needsReload()) && (
          <button
            className="link"
            onClick={() => {
              go("Settings")
              requestAnimationFrame(() =>
                document
                  .getElementById("map-integration")
                  ?.scrollIntoView({ block: "start" }),
              )
            }}
          >
            Map Integration settings
          </button>
        )}
      </div>
      {!!events.length && (
        <div className="events">
          {events.map((e) => (
            <button
              aria-pressed={at === e.index}
              key={e.index + e.label}
              onClick={() => jump(e.index)}
            >
              {e.label} · {time(points[e.index].t)}
            </button>
          ))}
          {selected != null && !onIndex && (
            <button onClick={() => pick(undefined)}>Resume tracking</button>
          )}
        </div>
      )}
    </section>
  )
}
