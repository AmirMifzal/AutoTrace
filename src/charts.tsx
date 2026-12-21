import { useId, useState, memo } from "react"
import {
  fields,
  fmt,
  type Key,
  num,
  type Point,
  type Report,
  time,
} from "./model"
import {
  Activity,
  BatteryCharging,
  ChartNoAxesCombined,
  Clock3,
  Fuel,
  Gauge,
  Route,
  Thermometer,
  Wind,
  Zap,
  Navigation,
  Footprints,
  TrendingUp,
} from "lucide-react"
export const icons = {
  speed: Gauge,
  gps: Navigation,
  rpm: Activity,
  temp: Thermometer,
  fuel: Fuel,
  rate: Fuel,
  eff: TrendingUp,
  volts: BatteryCharging,
  load: ChartNoAxesCombined,
  intake: Wind,
  throttle: Footprints,
  motion: Zap,
  km: Route,
  minutes: Clock3,
}
export const Spark = memo(function Spark({
  series,
  color,
  small = false,
  other,
}: {
  series: (number | undefined)[]
  color: string
  small?: boolean
  other?: (number | undefined)[]
}) {
  const id = "g" + useId().replace(/\W/g, "")
  const nums = [...series, ...(other ?? [])].filter((x) => x != null)
  if (nums.length === 0)
    return small ? null : (
      <p className="empty">No readings for this selection</p>
    )
  const max = nums.reduce((a, b) => Math.max(a, b)),
    min = nums.reduce((a, b) => Math.min(a, b))
  const h = small ? 54 : 200,
    w = small ? 240 : 720
  const x = (i: number) => (i * w) / Math.max(1, series.length - 1),
    y = (v: number) =>
      max === min ? h / 2 : h * 0.8 - (h * 0.68 * (v - min)) / (max - min)
  function paths(data: (number | undefined)[], stroke: string, fill: boolean) {
    let prev = 0,
      start = 0,
      d = ""
    return data.map((v, i) => {
      if (v == null) return null
      const a = x(i),
        b = y(v),
        first = i === 0 || data[i - 1] == null
      if (first) {
        start = a
        d = "M" + a + " " + b
      } else {
        const c = (a + x(i - 1)) / 2
        d += " C" + c + " " + prev + " " + c + " " + b + " " + a + " " + b
      }
      prev = b
      return data[i + 1] != null ? null : (
        <g key={i}>
          {fill && (
            <path
              d={d + " L" + a + " " + h + " H" + start + " Z"}
              fill={"url(#" + id + ")"}
            />
          )}
          <path
            d={d}
            stroke={stroke}
            strokeWidth={small ? 2 : 2.4}
            strokeLinecap="round"
            fill="none"
            vectorEffect="non-scaling-stroke"
          />
          {first && <circle cx={a} cy={b} r="4" fill={stroke} />}
        </g>
      )
    })
  }
  return (
    <svg
      className={small ? "spark" : "chart"}
      viewBox={"0 0 " + w + " " + h}
      preserveAspectRatio="none"
      aria-hidden
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor={color} stopOpacity=".32" />
          <stop offset="1" stopColor={color} stopOpacity=".015" />
        </linearGradient>
      </defs>
      {!small &&
        [0.12, 0.29, 0.46, 0.63, 0.8].map((p) => (
          <path
            key={p}
            d={"M0 " + p * h + " H720"}
            stroke="var(--line)"
            strokeDasharray="5 5"
          />
        ))}
      {paths(series, color, true)}
      {other && paths(other, "#fca554", false)}
    </svg>
  )
})
export function Metric({
  k,
  points,
  click,
  demo,
}: {
  demo: boolean
  k: Key
  points: Point[]
  click: () => void
}) {
  const [title, unit, color] = fields[k],
    Icon = icons[k],
    p = points.at(-1),
    available = p?.[k] != null,
    stale = !available && points.some((x) => x[k] != null),
    source =
      k === "gps"
        ? "GPS"
        : k === "motion"
          ? "Phone"
          : k === "minutes" || k === "km"
            ? "Trip"
            : k === "eff" || (k === "rate" && p?.derived)
              ? "Estimated"
              : "OBD-II"
  return (
    <button className="card metric" onClick={click}>
      <div className="flex items-center gap-2">
        <Icon color={color} />
        {k === "rate" && p?.derived ? "Est. " : ""}
        {title}
      </div>
      <div className="reading">
        {fmt(k, p?.[k])} <small>{unit}</small>
      </div>
      <small className={"metricSource " + (stale ? "amber" : "")}>
        {demo ? "Demo" : available ? "Live" : stale ? "Stale" : "Unavailable"} ·{" "}
        {source}
      </small>
      <Spark small series={points.map((p) => p[k])} color={color} />
    </button>
  )
}
export const Graph = memo(function Graph({
  data,
  title,
  unit,
  color = "var(--blue)",
  labels,
  other,
  otherLabel = "GPS",
}: {
  data: (number | undefined)[]
  title: string
  unit: string
  color?: string
  labels: string[]
  other?: (number | undefined)[]
  otherLabel?: string
}) {
  const [idx, set] = useState<number>()
  const values = [...data, ...(other ?? [])].filter((x) => x != null)
  if (!values.length)
    return (
      <p className="empty">
        No {title.toLowerCase()} readings for this selection
      </p>
    )
  if (data.length === 1)
    return (
      <div className="row wrap">
        <h3>{title}</h3>
        <small>{labels[0]}</small>
        <b>
          {num(data[0])} {unit}
          {other && " · " + otherLabel + " " + num(other[0]) + " " + unit}
        </b>
      </div>
    )
  const min = values.reduce((a, b) => Math.min(a, b)),
    max = values.reduce((a, b) => Math.max(a, b))
  const last = data.length - 1,
    i = Math.min(idx ?? last, last),
    pct = (100 * i) / Math.max(1, last)
  const ticks = max === min ? [min] : [max, (max + min) / 2, min]
  const inspect = (e: React.PointerEvent<HTMLDivElement>) => {
    const b = e.currentTarget.getBoundingClientRect()
    set(
      Math.max(
        0,
        Math.min(last, Math.round((last * (e.clientX - b.left)) / b.width)),
      ),
    )
  }
  return (
    <div className="graph">
      <div className="row wrap">
        <h3>
          {title} <small>{unit}</small>
        </h3>
        <small>{labels[i]}</small>
      </div>
      <div className="legend tools">
        <small>
          <i style={{ background: color }} />
          {otherLabel === "GPS" && other ? "OBD-II" : title}{" "}
          <b>{num(data[i])}</b>
        </small>
        {other && (
          <small>
            <i style={{ background: "#fca554" }} />
            {otherLabel} <b>{num(other[i])}</b>
          </small>
        )}
      </div>
      <div className="chartArea">
        <div className="axis">
          {ticks.map((n, j) => (
            <small
              key={j}
              style={{ top: (max === min ? 50 : 12 + 34 * j) + "%" }}
            >
              {num(n, max - min < 2 ? 2 : 1)}
            </small>
          ))}
        </div>
        <div
          className="relative trace"
          onPointerDown={inspect}
          onPointerMove={inspect}
          onPointerLeave={(e) => {
            if (e.pointerType === "mouse") set(undefined)
          }}
        >
          <Spark color={color} series={data} other={other} />
          {idx != null && (
            <div className="cursor" style={{ left: pct + "%" }}>
              <div role="tooltip" className={pct > 50 ? "tip rightTip" : "tip"}>
                {labels[i]}
                <br />
                {num(data[i])} {unit}
                {other && (
                  <>
                    <br />
                    {otherLabel} · {num(other[i])}
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
      <input
        aria-label={"Inspect " + title}
        type="range"
        min={0}
        max={last}
        value={i}
        onChange={(e) => set(+e.target.value)}
      />
      <div className="row">
        <small>{labels[0]}</small>
        {last > 0 && <small>{labels[last]}</small>}
      </div>
    </div>
  )
})
export function SensorGraph({
  points,
  k,
  compare,
}: {
  points: Point[]
  k: Key
  compare?: Point[]
}) {
  const [title, unit, color] = fields[k]
  const stride = Math.max(1, Math.ceil(points.length / 720)),
    rows = points.filter((_, i) => !(i % stride) || i === points.length - 1)
  return (
    <Graph
      title={
        k === "rate" && rows.some((p) => p.derived)
          ? "Fuel rate (includes estimates)"
          : title
      }
      otherLabel={compare ? "Comparison" : "GPS"}
      unit={unit}
      color={color}
      labels={rows.map((p) => time(p.t))}
      data={rows.map((p) => p[k])}
      other={
        compare
          ? rows.map(
              (_, i) =>
                compare[
                  Math.round(
                    (i * (compare.length - 1)) / Math.max(1, rows.length - 1),
                  )
                ]?.[k],
            )
          : k === "speed"
            ? rows.map((p) => p.gps)
            : undefined
      }
    />
  )
}
export function Score({ report }: { report?: Report }) {
  const value = report?.score,
    id = useId(),
    n = value ?? 0
  return (
    <div className="scoreBody">
      <div className="dial">
        <svg viewBox="0 0 144 144">
          <defs>
            <linearGradient id={id} x2="1" y2="0">
              <stop stopColor="#2586ff" />
              <stop offset="1" stopColor="#27e5ba" />
            </linearGradient>
          </defs>
          <circle
            cx="72"
            cy="72"
            r="61"
            fill="none"
            stroke="var(--line)"
            strokeWidth="10"
          />
          <circle
            cx="72"
            cy="72"
            r="61"
            fill="none"
            stroke={"url(#" + id + ")"}
            strokeWidth="10"
            pathLength="100"
            strokeDasharray={n + " 100"}
            strokeLinecap="round"
            transform="rotate(-90 72 72)"
          />
        </svg>
        <div>
          {value ?? "N/A"}
          <small>out of 100</small>
        </div>
      </div>
      <div className="flex-1">
        <b className={n >= 80 ? "green" : "amber"}>
          {value == null
            ? "No score"
            : n >= 90
              ? "Excellent"
              : n >= 80
                ? "Good"
                : "Review events"}
        </b>
        {[
          "Harsh braking",
          "Harsh acceleration",
          "High RPM",
          "Excessive idling",
        ].map((label) => (
          <div className="row" key={label}>
            {label}
            <strong>
              {value == null
                ? "N/A"
                : report?.events.filter((e) => e.label === label).length}
            </strong>
          </div>
        ))}
      </div>
    </div>
  )
}
