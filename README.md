<div align="center">

# AutoTrace – Intelligent Vehicle Telemetry & Diagnostics

**Follow the drive. Understand the readings.**

A mobile-first dashboard that pairs read-only OBD-II data with phone GPS, motion sensors and optional Google Maps. Record journeys locally and replay them alongside engine readings.

[![Open AutoTrace](https://img.shields.io/badge/Open_AutoTrace-0969DA?style=for-the-badge&logo=githubpages&logoColor=white)](https://amirmifzal.github.io/AutoTrace/)
[![Android](https://img.shields.io/badge/Android-API_26%2B-157347?style=for-the-badge&logo=android&logoColor=white)](#setup)
[![PWA](https://img.shields.io/badge/Installable-PWA-5136AE?style=for-the-badge&logo=pwa)](#setup)

![React](https://img.shields.io/badge/React-19-20232A?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-593DCC?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-0F172A?logo=tailwindcss)
![Capacitor](https://img.shields.io/badge/Capacitor-9-119EFF?logo=capacitor&logoColor=white)
[![Google Maps](https://img.shields.io/badge/Google_Maps-Optional-137333?logo=googlemaps&logoColor=white)](#google-maps-setup)

[Open Map Integration](https://amirmifzal.github.io/AutoTrace/settings.html) · [Set up Google Maps](#google-maps-setup) · [Troubleshoot updates](#map-help)

</div>

## 📖 Contents

[Overview](#overview) · [Features](#features) · [UI/UX](#design) · [Architecture](#architecture) · [Data flow](#flow) · [Stack](#stack) · [Structure](#structure)  
[Setup](#setup) · [OBD-II connection](#obd) · [Google Maps](#google-maps-setup) · [Configuration](#config) · [Privacy](#privacy) · [Localisation](#malaysia) · [Roadmap](#roadmap)

<a id="overview"></a>
## 🚘 Project Overview

AutoTrace helps drivers see what happened at a particular point in a journey. Select a braking event to inspect its time, position and available vehicle readings, then replay the surrounding drive.

**Choose your platform.** Use [the web app](https://amirmifzal.github.io/AutoTrace/) for GPS or compatible Bluetooth LE adapters. Build the Android project for Bluetooth Classic and foreground-service recording. Vehicle support depends on the adapter, ECU and reported parameters. Physical hardware validation is still pending.

<a id="features"></a>
## ✨ Key Features

| Area | Implemented capabilities |
|---|---|
| Live OBD-II dashboard | Customisable speed, RPM, coolant, intake, load, throttle, voltage and fuel widgets. Missing readings appear as N/A. |
| GPS and maps | Phone speed, position and heading, offline route plots, colour-coded segments and event markers. Google Maps adds traffic, satellite imagery, driving routes, ETA and nearby places. |
| Trips and replay | Manual or movement-triggered recording, date filters, period summaries, trip comparison, variable-speed replay and CSV/JSON export. |
| Diagnostics | Supported PID discovery, stored trouble codes, readiness monitors, freeze frame zero and timestamped scan history. Selected codes include inspection guidance. |
| Driving behaviour | Harsh braking and acceleration, idle duration, frequent speed changes, high RPM, configurable thresholds and score trends. |
| Fuel and expenses | Malaysian pump prices, estimated consumption, idle fuel and trip costs. ECU fuel rate takes priority over the petrol-only mass airflow estimate. |
| Health and maintenance | Temperature and voltage alerts, repeated fault counts, manual mileage, service expenses and reminders by date or distance. |
| Vehicle profiles | Separate trips, scans, photos, adapter details and maintenance records for each vehicle. |

<a id="design"></a>
## 📱 UI/UX Design

The phone layout puts **Home · Map · Trips · Diagnostics · More** within thumb reach. Larger screens use a collapsible sidebar. Light and dark themes share colour-coded charts. Eco Recording opens a minimal black screen immediately. Standard Recording switches to the simplified driving view above 10 km/h on a live trip.

<a id="architecture"></a>
## 🧩 System Architecture

```mermaid
flowchart TB
  BLE["BLE adapter"] --> Web["Web Bluetooth in Chrome"]
  SPP["Classic SPP adapter"] --> Native["Android foreground service"]
  Native --> Queue[("SQLite sample queue")]
  Queue --> Bridge["Capacitor plugin"]
  Web --> App["React + TypeScript"]
  Bridge --> App
  Phone["Phone GPS and motion"] --> App
  App --> Local[("IndexedDB")]
  App --> Key[("Browser localStorage · Maps key")]
  App -.-> Maps["Google Maps · preview or shared view"]
  App -.-> Prices["data.gov.my · fuel prices"]
  App -.-> Server["Optional Node.js REST + WebSocket"]
  Server --> Archive[("SQLite encrypted archive")]
```

The static web client works independently of the backup server. Android queues samples while the WebView is suspended and acknowledges them after local persistence.

<a id="flow"></a>
## 🔄 Data Flow

```mermaid
flowchart LR
  A["Select vehicle"] --> B{"OBD connected?"}
  B -->|Yes| C["Discover and poll supported PIDs"]
  C --> D["Decode and expire stale readings"]
  D --> E["Timestamped sample"]
  B -->|GPS only| E
  F["Location and optional motion"] --> E
  E --> G["Dashboard and alerts"]
  E -->|Recording| H[("Local trip samples")]
  H --> I["Distance, fuel and event analysis"]
  I --> J["Replay, comparison and export"]
```

Distance uses vehicle speed, GPS speed or coordinate changes. Gaps over 12 seconds are excluded. Phone motion can corroborate speed changes. Sparse trips may have no score.

<a id="stack"></a>
## ⚙️ Technology Stack

| Layer | Technologies |
|---|---|
| Interface | React 19, TypeScript 5.9, Tailwind CSS 4, Lucide, Inter, SVG charts |
| Web platform | Vite 8, service worker, Web Bluetooth, Geolocation, DeviceMotion, IndexedDB via `idb` |
| Android | Capacitor 9, Java, RFCOMM, Android location and sensor services, SQLite |
| Mapping | Google Maps JavaScript, Routes, Places (New) and Geocoding |
| Optional backup | Node.js HTTP, `ws`, `node:sqlite`, browser Web Crypto |

<a id="structure"></a>
## 📂 Project Structure

```text
src/
  main.tsx, ui.tsx, style.css       App shell, navigation and theme
  ble.ts, store.ts, model.ts        Transport, persistence and analysis
  Map.tsx, mapRoute.ts              Position, route colours and events
  MapIntegration.tsx, mapsClient.ts Key settings and shared Google map
  Trips.tsx, charts.tsx             Replay, comparison and visualisation
  Recording.tsx, wake.ts            Recording modes and screen wake lock
  FuelPrices.tsx, prices.ts         Malaysian prices and cost estimates
  Garage.tsx, Records.tsx           Vehicles, diagnostics and expenses
  Archive.tsx                       Client-side backup encryption
android/                            Capacitor project and Java plugin
public/                             Manifest, icons and vehicle artwork
tests/                              Node tests and Java OBD fixtures
precache.mjs                        Production service worker generator
server.mjs                          Optional single-owner archive server
```

<a id="setup"></a>
## 🚀 Installation and Setup

**On Android** open [AutoTrace](https://amirmifzal.github.io/AutoTrace/) directly in Chrome. Choose **⋮ → Add to Home screen → Install** if offered. Open it once online to cache the app shell. Keep the browser visible and screen awake while recording.

**Recording power modes.** Choose **Start trip → Eco Recording** (default) or **Standard Recording**, then **Start Recording**. Both request a [screen wake lock](https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API) and keep the same sensor sampling cadence. Eco shows essential readings on black, suspends map and chart rendering and defers automatic price checks. Switch Eco on or off during a trip without splitting the recording. For automatic starts, confirm the mode in **Settings → Automatic trips when connected** before driving, including after upgrading from an earlier version.

The lock is a request to keep the display awake. It cannot override a manual screen lock, battery policy or browser suspension. If the request fails, recording continues while the page runs. Return to the visible app to request the lock again, or tap **Retry** when available.

**Phone check while parked.** Set a short display timeout, start a demo trip and leave the visible app untouched beyond that timeout. Check for **Wake lock · Active**, switch modes and try battery saver. Return from another app and check the lock status. Stop and save, verify the timeline and check that normal screen timeout resumes. Repeat with the real adapter and GPS for hardware validation. Restore the original phone settings afterwards.

**For development**, use Node.js 24.12+ or 26 with npm.

```sh
git clone https://github.com/AmirMifzal/AutoTrace.git
cd AutoTrace
npm ci
npm run dev
```

Open the localhost URL printed by Vite. Use HTTPS on a phone. On Windows, use `npm.cmd` if PowerShell blocks npm scripts.

| Command | Purpose |
|---|---|
| `npm test` | Test BLE, trips, exports, Maps, wake locks, prices and backups |
| `npm run build` | Type-check, bundle into `dist/` and generate the offline cache |
| `npx vite preview` | Serve the production build locally |
| `npm run android` | Build and sync web assets into Android after each web change |
| `npx cap open android` | Open the synced project in Android Studio |

The Maps tests use a mock Google SDK to verify key handling, map reuse and failure states. They need no key. Set `LIVE_FUEL=1` before `npm test` to include the live fuel price check.

**Android build** requires JDK 21, Android Studio and SDK platform 37. Minimum API is 26. Run on a physical phone to verify Bluetooth and recording with the screen locked. No APK is bundled.

**Hosting** uses `main` for source and `gh-pages` for the static build. The default build assumes the domain root. For a project subpath, prefix the generated asset URLs in both `index.html` and `settings.html`, manifest start URL, icons, service worker registration and cache paths with `/AutoTrace/` before publishing. GitHub Pages does not run the optional Node server.

<a id="obd"></a>
## 🔌 OBD-II Connection Guide

| Adapter | Client | Connection |
|---|---|---|
| Bluetooth Low Energy | Chrome on Android over HTTPS | GATT service `FFF0`, notifications on `FFF1`, writes on `FFF2` with a combined-channel fallback |
| Bluetooth Classic | Native Android build | Pair in Android settings, then select the bonded serial adapter using RFCOMM/SPP |

1. Park safely, plug in the ELM327 adapter and switch on the ignition. Disconnect other scanner apps.
2. Open **Vehicles → Add vehicle**, save your profile and choose **Connect vehicle**.
3. For BLE, tap **Connect Bluetooth LE** and select the adapter. For Classic, choose **Find paired adapters** in the native app.
4. Wait for PID discovery. Enable GPS if you want route history. Check readings before starting a trip.
5. Stop and save the trip, then choose **Disconnect all** when finished.

[Web Bluetooth](https://developer.chrome.com/docs/capabilities/bluetooth) uses BLE GATT. Installing the PWA does not add Classic SPP access. If Bluetooth connects but the ECU does not answer, check ignition, adapter compatibility and competing connections. The BLE client retries a lost connection up to three times.

<a id="config"></a>
## 🔑 Environment Variables and API Configuration

Configure Google Maps in the app using the [steps below](#google-maps-setup). Only the optional backup service needs environment configuration.

Copy [`.env.example`](.env.example) to `.env.local` for web settings. Restart Vite or rebuild after changes. Supply server settings separately through the server process environment.

| Variable | Scope | Default or purpose |
|---|---|---|
| `VITE_ARCHIVE` | Browser | `false`. Enable only on the self-hosted web build. |
| `AUTOTRACE_TOKEN` | Server | Required random access token of at least 32 characters |
| `AUTOTRACE_DB` | Server | `archive.sqlite`. Use a private writable path. |
| `AUTOTRACE_ORIGIN` | Server | Exact allowed origin, defaulting to the loopback server URL |
| `PORT` | Server | `8787` |

### Google Maps setup

**On a phone**, open **More → Settings**. **On desktop**, select **Settings** in the sidebar. [Map Integration](https://amirmifzal.github.io/AutoTrace/settings.html) is the first card. GPS tracking, offline route plots and trip recording work without Google Maps.

1. In [Google Cloud Console](https://console.cloud.google.com/google/maps-apis/overview), enable billing and **Maps JavaScript API**. Enable **Routes API** for directions, **Places API (New)** for nearby searches and **Geocoding API** for road names only if needed.
2. Create a dedicated browser API key. Under **Application restrictions → Websites**, allow `https://amirmifzal.github.io/*` for the hosted app, or your own HTTPS origin. Browsers may omit paths from cross-origin referrers. This rule covers the entire GitHub Pages origin, including other projects on that host. For development, use a separate key restricted to the exact local origin and port, such as `http://localhost:5173/*`.
3. Under **API restrictions**, allow only the APIs enabled above. Set quotas and billing alerts. See [Google’s API security guidance](https://developers.google.com/maps/api-security-best-practices).
4. Paste the restricted key into **Google Maps API key** and select **Save key**. Choose **Test connection** to preview Kuala Lumpur without using your GPS location. The first map load can incur charges. The preview, live map and replay reuse a single map in the current page session. Additional services may be billed separately.
5. Open **Map** or a recorded journey and select **Share this view with Google Maps**. Tap an event marker to see its timestamp and readings. Select **Use offline plot** to switch back.

**Reading the route.** Speed colours use OBD-II speed first and GPS speed when OBD-II speed is missing. Grey means neither is available. You can also colour the route by RPM, coolant temperature, engine load or estimated consumption.

<a id="map-help"></a>
### Map and update troubleshooting

Online reloads check for fresh HTML. If the network is unavailable, AutoTrace uses the last installed app shell. Updates leave an active recording running until you choose to reload.

| What you see | What to do |
|---|---|
| Settings starts with Connectivity & permissions | Finish any recording. Open [the updated Settings page](https://amirmifzal.github.io/AutoTrace/settings.html) online in the same browser. Reopen the installed app if needed. Keep site data intact to preserve local trips. |
| **No key** or a disabled **Test connection** | Save the key in this browser first. If you have typed a replacement, save it or clear the input. |
| Google rejects the key | Check billing, the allowed website and API restrictions. After changing a loaded key, finish recording and choose **Reload AutoTrace** before testing again. |
| A route appears without streets | The local plot is active. Check connectivity and quota, then choose **Share this view with Google Maps** or **Retry Google Maps**. |
| **Waiting for GPS** | Select a real vehicle, enable GPS and allow location access. A successful map preview only verifies the map connection. |

### Optional backup

**Backup** is opt-in. Build with `VITE_ARCHIVE=true`, set the server token and run `npm run server`. Use a same-origin HTTPS reverse proxy with WebSocket support for remote access. Each upload replaces the single encrypted archive. Downloads produce JSON.

<a id="privacy"></a>
## 🔒 Security and Privacy

- Bluetooth and location require permission. Online map requests can share route coordinates and searches with Google.
- The Maps key lives in this browser’s local storage for the current origin. Anyone with browser or same-origin script access can read it. It is sent to Google when Maps loads and excluded from trip exports and backups. Never commit a key or embed it in a Vite build.
- **Remove** clears the saved key. Reload after recording to unload the current Maps session. Revoke a compromised key in Google Cloud.
- Trips and profiles stay in the current browser origin or Android app. A new hosting address has separate storage. Export before clearing data or changing devices.
- CSV and JSON exports may contain GPS coordinates. **Settings → Delete local data** leaves remote backups and exported files intact.
- Backups use client-side AES-GCM encryption. Local IndexedDB records have no separate password protection.
- Vehicle requests are read-only. The app exposes no ECU flashing, code clearing, actuator controls or arbitrary CAN commands.

<a id="malaysia"></a>
## 🇲🇾 Malaysian Localisation

| Currency | Distance and speed | Temperature | Fuel economy |
|---|---|---|---|
| MYR (RM) | km · km/h | °C | L/100 km · km/L |

**Fuel & costs** checks [data.gov.my](https://data.gov.my/data-catalogue/fuelprice) daily in Malaysia time and caches the latest effective prices locally. Petrol and hybrid profiles default to RON95, diesel to Peninsular diesel. Select East Malaysia diesel, RON97, BUDI95 or a manual RM/L rate per vehicle. Saved trips keep their prices.

**BUDI95** uses the remaining monthly litres you enter for each vehicle. Completed trips reduce the estimated balance. Litres above that balance use the RON95 price. Reconcile the estimate manually with your actual quota. AutoTrace does not access a government account.

<a id="roadmap"></a>
## 🛣️ Development Roadmap

**Implemented**

- [x] Installable PWA, BLE polling and read-only diagnostics
- [x] Offline journey storage, event analysis, replay and export
- [x] Android Classic SPP bridge and foreground recording service
- [x] Google Maps key setup, connection test and shared map for tracking and replay
- [x] Eco and Standard recording with screen wake lock support
- [x] Malaysian fuel prices, per-vehicle pricing and manual BUDI95 balance
- [x] Optional encrypted web backup

**Planned validation and improvements**

- [ ] Verify live readings and reconnect behaviour across physical adapters and vehicles
- [ ] Validate Android builds, screen-lock recording and recovery on real phones
- [ ] Test routing and nearby searches with a restricted Maps key
- [ ] Integrate a verified speed-limit feed for overspeed events

