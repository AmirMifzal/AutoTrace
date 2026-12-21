import { located, type Point, type Fix } from "./model.ts"

export const colours = ["#3695ff", "#19d7aa", "#fbc449", "#fb625a"]
export const scale = { speed: 120, rpm: 5000, temp: 112, load: 100, eff: 16 }
export type Scale = keyof typeof scale
export const shade = (p: Point, k: Scale) => {
  const v = p[k] ?? (k === "speed" ? p.gps : undefined)
  return v == null
    ? "#8994a8"
    : colours[Math.min(3, Math.max(0, Math.floor((4 * v) / scale[k])))]
}
export const position = ({ lat, lng }: Fix) => ({ lat, lng })
type Coordinate = ReturnType<typeof position>
type Segment = { color: string; path: Coordinate[] }

// Batch adjacent equal-colour edges. Keep gaps in GPS coverage open.
export function routeSegments(points: Point[], k: Scale) {
  const segments: Segment[] = []
  let previous: Coordinate | undefined, segment: Segment | undefined
  for (const point of points) {
    if (!located(point)) {
      previous = undefined
      segment = undefined
      continue
    }
    const next = position(point)
    if (previous) {
      const color = shade(point, k)
      if (segment?.color !== color) {
        segment = { color, path: [previous] }
        segments.push(segment)
      }
      segment.path.push(next)
    }
    previous = next
  }
  return segments
}
