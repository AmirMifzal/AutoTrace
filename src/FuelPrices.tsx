import { useState } from "react"
import { RefreshCw } from "lucide-react"
import { car, refreshPrices, tell, useStore, vehicle } from "./store"
import {
  defaultGrade,
  grades,
  malaysiaDay,
  products,
  quote,
  type Choice,
} from "./prices"
import { num } from "./model"
import { Facts } from "./ui"

const money = (v?: number) =>
  v == null
    ? "N/A"
    : "RM " +
      num(v, Math.abs(v * 100 - Math.round(v * 100)) < 1e-8 ? 2 : 3) +
      "/L"
export function FuelPrices() {
  const s = useStore(),
    v = car(),
    today = malaysiaDay(),
    month = today.slice(0, 7)
  const prices = s.prices && s.prices.date <= today ? s.prices : undefined
  const selected: Choice = v.pricing ?? { grade: defaultGrade(v.fuel) }
  const [grade, set] = useState(selected.grade)
  const active = quote(selected, prices)
  const name = selected.grade === "manual" ? "Manual" : grades[selected.grade]
  return (
    <div className="stack">
      <div className="row wrap">
        <div>
          <h3>Malaysia fuel prices</h3>
          <small>
            {prices
              ? "Effective " +
                prices.date +
                " · Checked " +
                prices.checked +
                " MYT"
              : s.refreshing
                ? "Checking data.gov.my…"
                : "No cached prices"}
          </small>
        </div>
        <button
          disabled={s.refreshing}
          onClick={() => void refreshPrices(true)}
        >
          <RefreshCw />
          {s.refreshing ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      {s.priceError && <small className="amber">{s.priceError}</small>}
      <Facts
        items={Object.fromEntries(
          products.map((k) => [grades[k], money(prices?.rates[k])]),
        )}
      />
      <small>
        Source ·{" "}
        <a
          href="https://data.gov.my/data-catalogue/fuelprice"
          target="_blank"
          rel="noreferrer"
        >
          data.gov.my
        </a>{" "}
        · Checked daily
      </small>
      <b>
        Next trip · {name} ·{" "}
        {active.grade === "ron95_budi95"
          ? active.remaining == null
            ? "Enter quota"
            : active.remaining === 0
              ? "RON95 · " + money(active.standard)
              : num(active.remaining, 2) + " L left at " + money(active.price)
          : money(active.price)}
      </b>
      <form
        className="tools"
        onSubmit={(e) => {
          e.preventDefault()
          const data = new FormData(e.currentTarget)
          const pricing: Choice = { ...selected, grade }
          if (grade === "manual") pricing.manual = Number(data.get("manual"))
          if (grade === "ron95_budi95") {
            const amount = Number(data.get("quota"))
            if (
              amount !== selected.remaining ||
              selected.month !== month ||
              data.has("reset")
            )
              Object.assign(pricing, { remaining: amount, month, spent: 0 })
          }
          void vehicle({ ...v, pricing })
          tell("Pricing saved for future trips")
        }}
      >
        <label>
          Trip pricing
          <select
            value={grade}
            onChange={(e) => set(e.target.value as Choice["grade"])}
          >
            {products.map((k) => (
              <option key={k} value={k}>
                {grades[k]}
              </option>
            ))}
            <option value="manual">Manual price</option>
          </select>
        </label>
        {grade === "manual" && (
          <label>
            Manual RM/L
            <input
              name="manual"
              type="number"
              min=".001"
              step=".001"
              required
              defaultValue={selected.manual ?? s.options.price}
            />
          </label>
        )}
        {grade === "ron95_budi95" && (
          <>
            <label>
              Manual quota balance (L) · {month}
              <input
                key={month}
                name="quota"
                type="number"
                min="0"
                step=".01"
                required
                defaultValue={
                  selected.month === month ? selected.remaining : undefined
                }
              />
            </label>
            {selected.month === month && !!selected.spent && (
              <label className="row">
                <input name="reset" type="checkbox" />
                Reset estimated usage
              </label>
            )}
          </>
        )}
        <button disabled={!!s.draft} className="primary">
          Save pricing
        </button>
      </form>
      {grade === "ron95_budi95" && (
        <small>
          Enter the remaining balance for this vehicle each month. Saved trips
          reduce the estimate only. Excess litres use RON95. This does not
          access your government quota.
        </small>
      )}
      {s.draft && (
        <small>
          Stop recording to change pricing. Saved trips retain their original
          rates.
        </small>
      )}
    </div>
  )
}
