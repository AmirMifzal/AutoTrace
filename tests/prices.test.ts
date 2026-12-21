import { test } from "node:test"
import assert from "node:assert/strict"
import {
  endpoint,
  updateCache,
  fetchPrices,
  selectPrices,
  malaysiaDay,
  quote,
  fuelCost,
  products,
} from "../src/prices.ts"
import { createTrip, analyze, limits } from "../src/model.ts"
const day = "2026-10-01"
const row = {
  date: day,
  series_type: "level",
  ron95: 3,
  ron95_budi95: 2,
  ron97: 4,
  diesel: 5,
  diesel_eastmsia: 6,
}
const prices = selectPrices([row], day)!
test("Malaysia midnight and unsorted effective level rows", () => {
  assert.equal(malaysiaDay(Date.parse("2026-09-30T16:00:00Z")), day)
  assert.equal(malaysiaDay(Date.parse("2026-09-30T15:59:59Z")), "2026-09-30")
  assert.deepEqual(
    selectPrices(
      [
        { ...row, date: "2027-01-01" },
        row,
        { ...row, date: "2026-08-01" },
        { ...row, series_type: "change" },
      ],
      day,
    ),
    prices,
  )
  for (const grade of products)
    assert.equal(quote({ grade }, prices, day).price, row[grade])
})
test("future first release requests previous government rows", async () => {
  const calls: string[] = []
  const result = await fetchPrices(day, async (url) => {
    calls.push(String(url))
    return Response.json(
      calls.length === 1 ? [{ ...row, date: "2026-10-02" }] : [row],
    )
  })
  assert.deepEqual(calls, [endpoint, endpoint.replace("limit=1", "limit=52")])
  assert.deepEqual(result, prices)
})
test("no silent price substitution on missing or invalid fields", () => {
  const partial = selectPrices(
    [{ ...row, ron95: null, ron97: 0, diesel: -2 }],
    day,
  )!
  assert.equal(fuelCost(2, quote({ grade: "ron95" }, partial, day)), undefined)
  assert.equal(partial.rates.ron97, undefined)
  assert.equal(partial.rates.diesel, undefined)
  assert.throws(() => selectPrices([{ date: day, series_type: "level" }], day))
})
test("quota splits, manual override, and fixed trip quote", () => {
  const choice = {
    grade: "ron95_budi95" as const,
    remaining: 5,
    month: "2026-10",
    spent: 3,
  }
  const q = quote(choice, prices, day)
  assert.equal(fuelCost(3, q), 7)
  assert.equal(fuelCost(3, quote(choice, prices, "2026-11-01")), undefined)
  assert.equal(fuelCost(2, quote({ grade: "manual", manual: 4 })), 8)
  const trip = {
    ...createTrip("car", undefined, 0),
    ...q,
    end: 10000,
    points: [{ t: 0 }, { t: 10000, rate: 1080 }],
  }
  assert.equal(analyze(trip, limits).cost, 7)
})
test("timeouts, offline and service failures reject without a replacement price", async () => {
  await assert.rejects(
    fetchPrices(day, async () => {
      throw Error("offline")
    }),
  )
  await assert.rejects(
    fetchPrices(day, async () => new Response("", { status: 503 })),
  )
  await assert.rejects(
    fetchPrices(
      day,
      (_, opts) =>
        new Promise((_, reject) =>
          opts?.signal?.addEventListener("abort", () =>
            reject(Error("timeout")),
          ),
        ),
      5,
    ),
    /timeout/,
  )
})
test("same-day cache skips network and failures keep the last good row", async () => {
  let calls = 0
  const offline = async () => {
    calls++
    throw Error("offline")
  }
  assert.equal(await updateCache(prices, day, offline), prices)
  assert.equal(calls, 0)
  assert.equal(await updateCache(prices, "2026-10-02", offline), prices)
  assert.equal(calls, 1)
  const fresh = { ...prices, checked: "2026-10-02" }
  assert.deepEqual(
    await updateCache(prices, fresh.checked, async () => fresh),
    fresh,
  )
})
test("partial updates retain fields only for the same effective date", async () => {
  const tomorrow = "2026-10-02"
  const partial = { ...prices, checked: tomorrow, rates: { ron97: 7 } }
  const merged = await updateCache(prices, tomorrow, async () => partial)
  assert.deepEqual(merged?.rates, { ...prices.rates, ron97: 7 })
  const next = await updateCache(prices, tomorrow, async () => ({
    ...partial,
    date: tomorrow,
  }))
  assert.equal(next?.rates.diesel, undefined)
  assert.equal(
    quote(
      { grade: "ron95_budi95", month: "2026-10", remaining: 12 },
      undefined,
      day,
    ).remaining,
    12,
  )
})
test(
  "live government endpoint",
  { skip: process.env.LIVE_FUEL !== "1" },
  async () => {
    const current = await fetchPrices()
    assert.ok(current.date <= malaysiaDay())
    for (const k of products) assert.ok(current.rates[k]! > 0, k)
    console.log("Validated effective date", current.date)
  },
)
