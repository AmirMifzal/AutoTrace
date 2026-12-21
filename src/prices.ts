export const endpoint =
  "https://api.data.gov.my/data-catalogue?id=fuelprice&filter=level@series_type&sort=-date&limit=1"
export const grades = {
  ron95: "RON95",
  ron95_budi95: "BUDI95",
  ron97: "RON97",
  diesel: "Diesel · Peninsular Malaysia",
  diesel_eastmsia: "Diesel · East Malaysia",
}
export type Grade = keyof typeof grades
export const products = Object.keys(grades) as Grade[]
export type Prices = {
  date: string
  checkedAt?: number
  checked: string
  rates: Partial<Record<Grade, number>>
}
export type Choice = {
  grade: Grade | "manual"
  manual?: number
  remaining?: number
  spent?: number
  month?: string
}
export type Quote = {
  price?: number
  grade?: Choice["grade"]
  effective?: string
  remaining?: number
  standard?: number
}
export function malaysiaDay(t = Date.now()) {
  return new Date(t + 8 * 3600000).toISOString().slice(0, 10)
}
function valid(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && v > 0
}
export function selectPrices(data: unknown, today: string): Prices | undefined {
  if (!Array.isArray(data)) throw Error("Unexpected response")
  let best: Prices | undefined
  for (const r of data) {
    if (
      r?.series_type !== "level" ||
      typeof r.date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(r.date) ||
      r.date > today ||
      !Number.isFinite(Date.parse(r.date)) ||
      new Date(r.date).toISOString().slice(0, 10) !== r.date
    )
      continue
    if (best && r.date <= best.date) continue
    const rates: Prices["rates"] = {}
    for (const key of products) if (valid(r[key])) rates[key] = r[key]
    best = { date: r.date, checked: today, rates }
  }
  if (best && !Object.keys(best.rates).length) throw Error("No usable prices")
  return best
}
export async function fetchPrices(
  today = malaysiaDay(),
  request = fetch,
  timeout = 8000,
) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  try {
    async function read(url: string) {
      const r = await request(url, {
        signal: controller.signal,
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer",
      })
      if (!r.ok) throw Error("Fuel price service unavailable")
      return selectPrices(await r.json(), today)
    }
    // A preannounced price may be newer than today's effective rate.
    const prices =
      (await read(endpoint)) ??
      (await read(endpoint.replace("limit=1", "limit=52")))
    if (!prices) throw Error("No effective prices")
    return prices
  } finally {
    clearTimeout(timer)
  }
}
export async function updateCache(
  old: Prices | undefined,
  today: string,
  load: () => Promise<Prices>,
  force = false,
) {
  if (!force && old?.checked === today && old.date <= today) return old
  try {
    const next = await load()
    if (old && old.date > next.date && old.date <= today) return old
    if (old && old.date === next.date)
      return { ...next, rates: { ...old.rates, ...next.rates } }
    return next
  } catch {
    return old
  }
}
export function defaultGrade(fuel: string): Choice["grade"] {
  return fuel === "Diesel"
    ? "diesel"
    : fuel === "Petrol" || fuel === "Hybrid"
      ? "ron95"
      : "manual"
}
export function quote(
  choice: Choice,
  prices?: Prices,
  today = malaysiaDay(),
): Quote {
  const { grade } = choice
  if (grade === "manual")
    return { grade, price: valid(choice.manual) ? choice.manual : undefined }
  const current = prices && prices.date <= today ? prices : undefined
  const base = { grade, price: current?.rates[grade], effective: current?.date }
  if (grade !== "ron95_budi95") return base
  const remaining =
    choice.month === today.slice(0, 7) && choice.remaining != null
      ? Math.max(0, choice.remaining - (choice.spent ?? 0))
      : undefined
  return { ...base, remaining, standard: current?.rates.ron95 }
}
export function fuelCost(litres: number | undefined, q: Quote) {
  if (litres == null || !Number.isFinite(litres) || litres < 0) return
  if (q.grade !== "ron95_budi95")
    return valid(q.price) ? litres * q.price : undefined
  if (q.remaining == null || !Number.isFinite(q.remaining) || q.remaining < 0)
    return
  const discounted = Math.min(litres, q.remaining),
    regular = litres - discounted
  if (
    (discounted > 0 && !valid(q.price)) ||
    (regular > 1e-9 && !valid(q.standard))
  )
    return
  return discounted * (q.price ?? 0) + regular * (q.standard ?? 0)
}
