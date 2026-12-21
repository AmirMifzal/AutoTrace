import { useEffect, useRef, useState } from "react"
import { MapPin, Trash2, Save, Radio } from "lucide-react"
import {
  mapKeyChanged,
  attachMap,
  readKey,
  saveKey,
  removeKey,
  needsReload,
  overview,
} from "./mapsClient"
import { useStore } from "./store"

export function MapIntegration() {
  const s = useStore()
  const [configured, setConfigured] = useState(() => !!readKey())
  const [input, edit] = useState("")
  const [message, say] = useState("")
  const [testing, test] = useState(false)
  const [failed, error] = useState(false)
  const preview = useRef<HTMLDivElement>(null)
  const reload = configured && needsReload()
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (!mapKeyChanged(event)) return
      error(false)
      setConfigured(!!readKey())
      test(false)
      say("Map settings changed in another tab.")
    }
    window.addEventListener("storage", sync)
    return () => window.removeEventListener("storage", sync)
  }, [])
  useEffect(() => {
    if (!testing || !preview.current) return
    return attachMap(
      preview.current,
      (map, reused) => {
        map.setOptions({ center: overview, zoom: 12, mapTypeId: "roadmap" })
        say(
          reused
            ? "Connected · Using the current map session."
            : "Connected · Map tiles loaded.",
        )
      },
      (message) => {
        say(message)
        error(true)
        test(false)
      },
    )
  }, [testing])
  function update(remove: boolean) {
    test(false)
    try {
      if (remove) removeKey()
      else saveKey(input)
      setConfigured(!remove)
      edit("")
      error(false)
      say(
        remove
          ? "Key removed from this browser."
          : "Saved in this browser. Test the connection before opening a route.",
      )
    } catch (e) {
      say((e as Error).message)
      error(true)
    }
  }
  return (
    <section id="map-integration" className="card panel stack mapSettings">
      <div className="row wrap">
        <h2>
          <MapPin />
          Map Integration
        </h2>
        <small className={"mapKeyState" + (configured ? " green" : "")}>
          {configured ? "Key saved" : "No key"}
        </small>
      </div>
      <small>
        Add Google Maps to live tracking and trip replay. GPS recording works
        without a key.
      </small>
      <form
        className="stack"
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault()
          update(false)
        }}
      >
        <label>
          Google Maps API key
          <input
            type="password"
            autoComplete="off"
            spellCheck={false}
            autoCapitalize="none"
            placeholder={
              configured
                ? "Enter a replacement key"
                : "Paste a restricted browser key"
            }
            value={input}
            onChange={(e) => {
              edit(e.target.value)
              say("")
              test(false)
              error(false)
            }}
          />
        </label>
        <div className="tools mapActions">
          <button className="primary" disabled={!input.trim()}>
            <Save />
            Save key
          </button>
          <button
            type="button"
            disabled={!configured || !!input || reload}
            onClick={() => {
              if (testing) {
                test(false)
                say("")
                return
              }
              say("Testing Google Maps…")
              error(false)
              test(true)
            }}
          >
            <Radio />
            {testing ? "Close preview" : "Test connection"}
          </button>
          {configured && (
            <button type="button" onClick={() => update(true)}>
              <Trash2 />
              Remove
            </button>
          )}
        </div>
      </form>
      {message && (
        <small role="status" className={failed ? "amber" : ""}>
          {message}
        </small>
      )}
      {reload && (
        <>
          <small>
            Google Maps loads one key per session.{" "}
            {s.draft
              ? "Finish recording before reloading."
              : "Reload to apply the saved key or retry authorisation."}
          </small>
          <button
            disabled={!!s.draft || s.busy}
            onClick={() => location.reload()}
          >
            Reload AutoTrace
          </button>
        </>
      )}
      {testing && <div className="google previewMap" ref={preview} />}
      <small>
        Use a website-restricted key. Anyone with access to this browser can
        read it. Testing loads a map of Kuala Lumpur and may incur charges.{" "}
        <a
          href="https://github.com/AmirMifzal/AutoTrace#google-maps-setup"
          target="_blank"
          rel="noreferrer"
        >
          Setup guide
        </a>
      </small>
    </section>
  )
}
