// Keep the browser key outside vehicle data, backups and trip exports.
const storageKey = "autotrace.maps.browserKey"
export function mapKeyChanged(event: StorageEvent) {
  return event.key === storageKey || event.key === null
}
export function readKey() {
  try {
    return localStorage.getItem(storageKey) ?? ""
  } catch {
    return ""
  }
}
export function saveKey(input: string) {
  const value = input.trim()
  if (!/^[a-zA-Z0-9_-]{20,128}$/.test(value))
    throw Error("Enter the browser API key only, without spaces or a URL.")
  try {
    localStorage.setItem(storageKey, value)
  } catch {
    throw Error(
      "This browser blocked local storage. Allow site storage and try again.",
    )
  }
}
export function removeKey() {
  try {
    localStorage.removeItem(storageKey)
  } catch {
    throw Error("Cannot remove the key. Check site storage permissions.")
  }
}

const authError =
  "Google Maps rejected this key. Check billing, Maps JavaScript API and website restrictions."
const offlineError =
  "Google Maps is offline. GPS and local routes are still available."
const loadError =
  "Google Maps could not load. Check your connection and browser restrictions."
const timeoutError =
  "Google Maps timed out. Check your connection and API configuration."
export const reloadError =
  "Reload AutoTrace to initialise Google Maps with the updated key."
export const overview = { lat: 3.14, lng: 101.7 }
let sdk: Promise<void> | undefined,
  loadedKey = "",
  rejected = false
let shared: google.maps.Map | undefined,
  ready = false
let failActive: ((message: string) => void) | undefined
export function needsReload() {
  return !!sdk && (loadedKey !== readKey() || rejected)
}
function load(key: string) {
  if (sdk) return sdk
  loadedKey = key
  sdk = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script")
    const callbacks = window as Window & {
      gm_authFailure?: () => void
      autoTraceMapReady?: () => void
    }
    const finish = () => {
      clearTimeout(timer)
      script.remove()
      delete callbacks.autoTraceMapReady
    }
    const timer = setTimeout(() => {
      finish()
      rejected = true
      reject(Error(timeoutError))
    }, 15000)
    callbacks.gm_authFailure = () => {
      rejected = true
      finish()
      reject(Error(authError))
      failActive?.(authError)
    }
    callbacks.autoTraceMapReady = () => {
      finish()
      resolve()
    }
    script.onerror = () => {
      finish()
      sdk = undefined
      loadedKey = ""
      reject(Error(loadError))
    }
    script.async = true
    script.referrerPolicy = "strict-origin-when-cross-origin"
    script.src =
      "https://maps.googleapis.com/maps/api/js?" +
      new URLSearchParams({
        key,
        v: "weekly",
        loading: "async",
        libraries: "marker",
        callback: "autoTraceMapReady",
      })
    document.head.append(script)
  })
  return sdk
}

// Attach the same map div to a single visible consumer. A successful SDK
// download alone does not verify billing or the key. Wait for map tiles.
export function attachMap(
  host: HTMLElement,
  onReady: (map: google.maps.Map, reused: boolean) => void,
  onError: (message: string) => void,
) {
  const key = readKey()
  let active = true,
    timer: number | undefined,
    listener: google.maps.MapsEventListener | undefined
  const offline = () => fail(offlineError)
  const changed = (event: StorageEvent) => {
    if (mapKeyChanged(event))
      fail("Map settings changed in another tab. Reopen the map.")
  }
  function cleanup() {
    if (!active) return
    active = false
    clearTimeout(timer)
    listener?.remove()
    window.removeEventListener("offline", offline)
    window.removeEventListener("storage", changed)
    if (failActive === fail) failActive = undefined
    host.replaceChildren()
  }
  function fail(message: string) {
    if (active) {
      cleanup()
      onError(message)
    }
  }
  async function mount() {
    if (!key) return fail("Add a browser key under Settings → Map Integration.")
    if (!navigator.onLine) return fail(offlineError)
    if (needsReload()) return fail(reloadError)
    failActive = fail
    window.addEventListener("offline", offline)
    window.addEventListener("storage", changed)
    try {
      await load(key)
    } catch {
      return fail(rejected ? timeoutError : loadError)
    }
    if (!active) return
    if (rejected) return fail(authError)
    if (key !== readKey()) return fail(reloadError)
    try {
      const el = shared?.getDiv() ?? document.createElement("div")
      if (!shared) el.style.cssText = "width:100%;height:100%"
      host.append(el)
      if (!shared) {
        shared = new google.maps.Map(el, {
          center: overview,
          zoom: 12,
          fullscreenControl: false,
          mapTypeControl: false,
          streetViewControl: false,
        })
      } else {
        google.maps.event.trigger(shared, "resize")
      }
      const map = shared
      if (ready) {
        onReady(map, true)
        return
      }
      timer = window.setTimeout(() => fail(timeoutError), 15000)
      listener = google.maps.event.addListenerOnce(map, "tilesloaded", () => {
        if (!active || rejected) return
        clearTimeout(timer)
        ready = true
        onReady(map, false)
      })
    } catch {
      fail(loadError)
    }
  }
  void mount()
  return cleanup
}
