import { useEffect, useState } from "react"
import { Fuel, RefreshCw } from "lucide-react"
import { car, refreshPrices, useStore, vehicle } from "./store"
import {
  defaultGrade,
  grades,
  malaysiaDay,
  products,
  quote,
  fuelCost,
  type Choice,
} from "./prices"
import { num } from "./model"

const money = (value?: number) =>
  value == null
    ? "N/A"
    : "RM " +
      num(
        value,
        Math.abs(value * 100 - Math.round(value * 100)) < 1e-8 ? 2 : 3,
      ) +
      "/L"
export function FuelPrices({ litres }: { litres?: number }) {
  const s = useStore(),
    v = car(),
    today = malaysiaDay(),
    month = today.slice(0, 7)
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener("online", update)
    window.addEventListener("offline", update)
    void refreshPrices()
    return () => {
      window.removeEventListener("online", update)
      window.removeEventListener("offline", update)
    }
  }, [])
  const prices = s.prices && s.prices.date <= today ? s.prices : undefined
  const choice = v.pricing ?? { grade: defaultGrade(v.fuel) }
  const active = quote(choice, prices, today)
  const budi = choice.grade === "ron95_budi95"
  const rate = budi && active.remaining === 0 ? active.standard : active.price
  const estimate = fuelCost(litres, active)
  const subsidised =
    budi && active.remaining != null && litres != null
      ? Math.min(active.remaining, litres)
      : 0
  const time = prices?.checkedAt
    ? new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kuala_Lumpur",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }).format(prices.checkedAt)
    : ""
  const status = s.refreshing
    ? "Refreshing…"
    : !online
      ? prices
        ? "Offline · cached prices"
        : "Offline · no cached prices"
      : (s.priceError ??
        (prices?.checked === today
          ? "Up to date"
          : prices
            ? "Cached prices"
            : "Prices unavailable"))
  const change = (fields: Partial<Choice>) =>
    void vehicle({ ...v, pricing: { ...choice, ...fields } })
  return (
    <div className="stack fuelPrices">
      <div className="row wrap">
        <div>
          <h2>
            <Fuel />
            Malaysia fuel prices
          </h2>
          <small>
            {prices ? "Effective " + prices.date + " · " : ""}
            <a
              href="https://data.gov.my/data-catalogue/fuelprice"
              target="_blank"
              rel="noreferrer"
            >
              data.gov.my
            </a>
          </small>
        </div>
        <button
          disabled={s.refreshing}
          onClick={() => void refreshPrices(true)}
        >
          <RefreshCw />
          Refresh
        </button>
      </div>
      <small role="status" aria-live="polite">
        <span className={s.priceError || !online ? "amber" : ""}>{status}</span>
        {prices && " · Checked " + prices.checked + " " + time + " MYT"} · Daily
        refresh
      </small>
      <div className="priceGrid">
        {products.map((k) => (
          <div key={k} className={choice.grade === k ? "chosen" : ""}>
            <small>{grades[k]}</small>
            <strong>{money(prices?.rates[k])}</strong>
          </div>
        ))}
      </div>
      <div className="tools priceControls">
        <label>
          Fuel type · {v.name}
          <select
            aria-label="Fuel type"
            disabled={!!s.draft}
            value={choice.grade}
            onChange={(e) =>
              change({ grade: e.target.value as Choice["grade"] })
            }
          >
            {products.map((k) => (
              <option key={k} value={k}>
                {grades[k]}
              </option>
            ))}
            <option value="manual">Manual price</option>
          </select>
        </label>
        {budi && (
          <label>
            BUDI95 remaining (L) · {month}
            <input
              key={month}
              disabled={!!s.draft}
              aria-label="BUDI95 remaining litres"
              type="number"
              step="any"
              min="0"
              placeholder="Enter remaining litres"
              defaultValue={
                active.remaining == null ? "" : +active.remaining.toFixed(3)
              }
              onChange={(e) =>
                change({
                  month,
                  remaining:
                    e.target.value !== "" && e.target.validity.valid
                      ? e.target.valueAsNumber
                      : undefined,
                  spent: 0,
                })
              }
            />
          </label>
        )}
        {choice.grade === "manual" && (
          <label>
            Manual price (RM/L)
            <input
              disabled={!!s.draft}
              type="number"
              min=".001"
              step=".001"
              defaultValue={choice.manual ?? ""}
              onChange={(e) =>
                change({
                  manual:
                    e.target.value !== "" && e.target.validity.valid
                      ? e.target.valueAsNumber
                      : undefined,
                })
              }
            />
          </label>
        )}
      </div>
      <div className="row wrap">
        <b>
          {budi && active.remaining == null
            ? "Enter remaining quota"
            : (budi && active.remaining === 0 ? "RON95" : "Selected rate") +
              " · " +
              money(rate)}
        </b>
        {litres != null && (
          <span>
            Cost of {num(litres, 2)} L at current rates ·{" "}
            <strong>
              {estimate == null ? "N/A" : "RM " + num(estimate, 2)}
            </strong>
          </span>
        )}
      </div>
      {estimate != null && litres != null && (
        <div className="costSplit">
          {(budi
            ? ([
                ["BUDI95", subsidised, active.price],
                ["RON95", litres - subsidised, active.standard],
              ] as const)
            : ([
                [
                  choice.grade === "manual" ? "Manual" : grades[choice.grade],
                  litres,
                  active.price,
                ],
              ] as const)
          ).map(([name, l, price]) =>
            l > 0 && price != null ? (
              <div key={name} className="row wrap">
                <small>
                  {name} · {num(l, 2)} L × {money(price)}
                </small>
                <b>RM {num(l * price, 2)}</b>
              </div>
            ) : null,
          )}
        </div>
      )}
      {budi && (
        <small>
          Enter your balance each month. Saved trips reduce this local estimate.
          Additional litres use RON95 at {money(active.standard)}. No government
          account is accessed.
        </small>
      )}
      <small>
        {s.draft
          ? "Stop recording to change pricing."
          : "Selection saves automatically for this vehicle. Saved trip costs keep their original rates."}
      </small>
    </div>
  )
}
