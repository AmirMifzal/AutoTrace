import { createContext, useContext, useEffect, type ReactNode } from "react"
import {
  ChartColumn,
  CarFront,
  Map,
  Route,
  House,
  ScanLine,
  Fuel,
  Wrench,
  Settings,
  X,
} from "lucide-react"
import type { Trip, Key } from "./model"
export const pages = {
  Home: House,
  Map,
  Trips: Route,
  Diagnostics: ScanLine,
  Analytics: ChartColumn,
  "Fuel & costs": Fuel,
  Maintenance: Wrench,
  Vehicles: CarFront,
  Settings,
}
export type Page = keyof typeof pages
export type Dialog =
  | "Connect vehicle"
  | "Vehicles"
  | "Edit vehicle"
  | "Add vehicle"
  | "Customise widgets"
  | "Notifications"
  | "Data source"
  | "More"
  | "Automatic recording"
  | "Start trip"
  | "Stop trip"
  | "Delete data"
  | Key
export const Navigation = createContext<{
  go: (p: Page, t?: Trip) => void
  show: (d?: Dialog) => void
}>({ go: () => {}, show: () => {} })
export const useNav = () => useContext(Navigation)
export function Modal({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  const { show } = useNav()
  useEffect(() => {
    function esc(e: KeyboardEvent) {
      if (e.key === "Escape") show()
    }
    document.addEventListener("keydown", esc)
    document.body.style.overflow = "hidden"
    return () => {
      document.removeEventListener("keydown", esc)
      document.body.style.overflow = ""
    }
  }, [])
  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) show()
      }}
    >
      <div
        className="card panel modal stack"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="row">
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={() => show()}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
export function Facts({ items }: { items: Record<string, ReactNode> }) {
  return (
    <div className="facts">
      {Object.entries(items).map(([k, v]) => (
        <div key={k}>
          <small>{k}</small>
          <strong>{v}</strong>
        </div>
      ))}
    </div>
  )
}
