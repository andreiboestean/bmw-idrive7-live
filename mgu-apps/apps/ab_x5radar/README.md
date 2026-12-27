# X5 Radar · archived at 0.3.14

[Project overview](../../README.md) · [Active implementation](../ab_x5live/README.md)

BMW Live now owns camera detection, alerts and road limits. The standalone package remains here for regression tests and historical reference. Its Store updates have ended. Running both packages can produce duplicate warnings.

![Standalone radar screen](../../docs/screenshots/x5radar-idrive.png)
![HUD and KOMBI overlays](../../docs/screenshots/x5radar-hud-kombi.png)

## Offline data

The original seed contains 1,137 sites filtered against Natural Earth 1:10m borders and deduplicated within 45 m. Moldova contributes 540 sites (325 fixed and 215 mobile), Romania 245 (178 fixed and 67 mobile), Bulgaria 77 and Greece 275. Romanian mobile entries record the camera model in field `m`.

The separate Moldovan OSM index has 4,955 speed limit anchors. It can show limits without a camera ahead. Treat the data as advisory and follow posted signs.

## Detector and alerts

- At 4 Hz the detector searches a 0.02° grid, compares heading and predicts the path using yaw rate. It rejects parallel roads with lateral offsets over 75 m.
- Section control tracks average speed between entry and exit. Rear-facing alerts remain visible for 100 m after passing a site.
- The standalone app polls GPS every five seconds. It tolerates 120 seconds at rest and drops the moving overlay after ten seconds without a fresh fix.
- The sync client requests compressed data from `/api/car/radar`, reuses cached data on HTTP 304 and replaces files by atomic rename. Reports and muted sites persist.
- Native chimes use CommandControl and MediaPlayer with the OapGenericOverlay instance.

Run `node tests/test_x5radar.js` at the repository root to check detection, rendering and sync.
