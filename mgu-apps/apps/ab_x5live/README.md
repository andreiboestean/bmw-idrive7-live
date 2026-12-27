# BMW Live · ab_x5live

[Project overview](../../README.md) · [Runtime rules](../../docs/LOGIC.md) · [Web simulator](../../tools/sim-web/README.md)

BMW Live combines telemetry, driver alerts, media and energy information in one Node.js 8 process on HU_MGU. The CID app occupies 1600 × 520 pixels inside the 1600 × 720 iDrive frame. The standalone Radar and Sim packages are retired.

## Using the display

| Control | Action |
|---|---|
| App, HUD, KOMBI | Toggle all app activity or the individual display layers. The choices persist. |
| Live, Radar, Briefing, Borders | Tap a tab or use the controller to change screens. |
| Music / Energy | Switch the left card. Parking after a trip selects Energy, even with music playing. |
| Previous, Play/Pause, Next | Control the active media source. |
| Engine | Toggle oil and coolant temperatures. |
| Portal | Open network details and send a state. If the card cannot open, watch the status line for confirmation. |
| Status line | Request a compressed diagnostic upload when sending is enabled. |
| Active camera on Radar | Tap twice within five seconds to mute a false alert. |
| Position | Adjust HUD and KOMBI offsets and save them locally. |
| Exchange rates, petrol or electricity | Open a one-year history chart in Briefing. |
| Settings → General → Language | Select Auto (BMW), English, Romanian or Russian. Existing language preferences are preserved. |

![Music and tire pressure](../../docs/screenshots/x5live-idrive.png)
![Trip and daily energy totals](../../docs/screenshots/x5live-energy.png)
![Camera and speed limit display](../../docs/screenshots/x5live-radar.png)
![HUD and cluster overlays](../../docs/screenshots/x5radar-hud-kombi.png)
![Exchange rate chart](../../docs/screenshots/x5live-price-fx.png)
![Petrol price chart](../../docs/screenshots/x5live-price-petrol.png)
![Electricity price chart](../../docs/screenshots/x5live-price-power.png)

## Event lifecycle

1. **Wake.** The first real vehicle signal triggers a single `start` state.
2. **Drive.** Movement is confirmed after 50 m or five seconds above 3 km/h. Send immediately, then every 1, 2, 5 or 10 minutes. Compact drive states omit service records and omit coordinates in parking-only mode.
3. **Route.** Subscribe to `Positioning.currentLocation` and poll every three seconds. While driving, record a point after 35 m or a turn of at least 20° after 15 m. Downsample to 240 points. Attach `trip.path` once at parking. Disabling location removes the route.
4. **Park.** Drive readiness ending, selecting P or reaching the configured standstill timeout triggers `park`. Monitor doors, windows, roof, trunk and locks for another 15 minutes. Closing up or locking the car flushes a `parkUpdate` while the hotspot may still be nearby.
5. **Charge.** Flush on initialization, on transition to active charging and at the end. While awake, report every 15 minutes. A three-minute debounce distinguishes an interruption after unlocking from a stopped session.

## Modules and persistence

| Files | Responsibility |
|---|---|
| `app.json`, `main.js` | Declare signals, subscribe, normalize readings, calculate trips and dispatch display actions |
| `split_ui.js`, `look.js`, `lang.js` | Layout, day/night colors, language selection and weather labels |
| `settings_sheet.js`, `master.js`, `touchpad.js` | Settings, persistent switches, controller and pointer input |
| `media.js`, `media_probe.js`, `media_ctl.js` | Source metadata, diagnostic discovery and playback controls |
| `jpeg_decoder.js`, `cover_pixmap.js` | Decode cover art and render cached images |
| `range_learn.js`, `price_chart.js` | Estimate full range and prepare chart geometry |
| `detector.js`, `cameras_seed.js`, `md_limits.js` | [Offline detection and road limits](../ab_x5radar/README.md) |
| `overlay.js`, `hud_alerts.js`, `cluster_render_client.js`, `chime.js` | Draw radar, cold-engine, tire and 12 V warnings and play the native chime |
| `pos_store.js` | Persist display offsets in `positions.json` |
| `sender.js` | Maintain an atomic FIFO of up to 500 states in `queue.json` and send batches of up to 50 |
| `sync.js`, `info_client.js` | Refresh camera data and cache briefing responses in memory and on disk for 15 minutes using ETags |
| `net_status.js`, `net_sheet.js` | Show uplink status, nearby saved networks and connection details |

## Private configuration

Store `x5live.json` in the head unit's app data directory with mode 0600. Supply the portal host, port and access credential locally. The following template has no working credentials. Keep the populated file out of Git, logs and packages.

```json
{
  "host": "portal.example.org",
  "port": 8091,
  "path": "/api/car/state",
  "logsPath": "/api/car/logs",
  "radarPath": "/api/car/radar",
  "infoPath": "/api/car/info",
  "token": "",
  "proxyHost": "127.0.0.2",
  "proxyPort": 1055
}
```
