# X5 Cockpit Simulator

[Project overview](../../README.md) · [BMW Live](../../apps/ab_x5live/README.md) · [Display contracts](../../docs/HMI_ARCHITECTURE.md)

The browser displays a windshield HUD (800 × 480), a KOMBI instrument cluster (1920 × 720) and an iDrive CID (1600 × 720). The simulator runs BMW Live against synthetic signals. No vehicle connection is needed.

## Local startup

```sh
cd tools/sim-web
docker compose up -d --build
```

Open [the cockpit](http://127.0.0.1:8077). Compose defaults to `ab_x5live`. Set `SIM_APP=ab_x5sim` for the archived design. The container runs without root privileges and mounts the project read-only. After editing app code, restart the local container with `docker compose restart x5-sim`. Keep access on loopback or behind an authenticated reverse proxy.

## Controls and scenarios

- Tap the CID or use the arrow keys, Enter and Escape to test focus, selection and Back. Settings include English, Romanian and Russian.
- Switch between Electric, Hybrid, Comfort and Sport. Change the HUD background to day, night or highway.
- Try city driving, a cold B58 engine at 42 °C, a tire at 1.7 bar and an approaching camera. Compare warnings on both displays. Clear alerts before trying the next case.
- Use the developer panel to vary speed, RPM, charge, oil temperature, tire pressure, speed limit, cruise control and navigation. Check that charging selects Energy and that the dashboard responds to the same signal changes.

## Local KOMBI map experiment

Open [fullscreen.html](fullscreen.html) directly from the filesystem. Compare the baseline, the map behind the simulated gauges and the conflicting replacement panel. The replacement hides essential instruments. This experiment does not establish hardware compatibility.

Append `#test` to the local file URL. A successful check sets `data-test="passed"` on the body. The main cockpit also offers Standard, Fullscreen and Conflict in the KOMBI map selector. The route is synthetic and fixed. Signals and the app overlay remain active.

## Implementation

`server.js` loads the selected app and exposes mock signals, actions and settings. `render_mock.js` emulates the cluster-render socket. `render_hud.js` and `render_kombi.js` draw the two driver displays. `index.html` connects the controls and canvases. The shared signal store, design constants and navigation engine live in `core/`.

From the repository root, `node tests/sim_smoke.js` starts an isolated test instance, opens each tab and taps the Live targets. This check is separate from the browser map test.

Fullscreen BC draws the selected page over a continuous synthetic map. The BC button cycles through factory, trip, refuelling, individual, consumption, energy, music, sport and off in every drive mode. Trip and music values are examples. The local #test checks each page in Standard and Fullscreen across the four drive modes. The 15-second version resets to Standard. The technical diagnostics separately demonstrate raw rectangular cutouts across all panel layers, including app alerts, with the instruments either present or missing underneath. The optional dashed outlines mark the eight estimated rectangles. These coordinates are simulator-only. A visible instrument in this preview does not establish that the car keeps drawing it.

Run `node tests/test_map_host.js` for the offline client checks. The local fullscreen page with `#test` also checks that a simulated overlay crossing a window is clipped. No simulator mode contacts the car.

### Settings → Navigation

Open Settings on the CID and choose Navigation. Display controls the fullscreen preview, side and vertical margins, and edge shading. Content moves the turn card and toggles ETA, BC and the shared cluster radar preference. Diagnostics shows simulator status and offers log depth, manual send and reset. No navigation logs leave the simulator. A reset needs confirmation and restores Standard with zero margins and 15% edge shading. Simulator settings live in memory until restart. The browser's technical map selector is a temporary local override. Run `node tests/test_navigation_settings.js` and `node tests/sim_smoke.js` from the repository root.
