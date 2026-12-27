# X5 Sim · archived at 0.4.10

[Project overview](../../README.md) · [BMW Live](../ab_x5live/README.md) · [Simulator guide](../../tools/sim-web/README.md)

X5 Sim was the isolated design sandbox for the 0.4 series. Its separate app ID, disabled autostart and disabled uploads kept experiments apart from the production telemetry queue. BMW Live adopted the design in 0.4.7. Store updates for X5 Sim have ended.

The sandbox helped validate the left Music and Energy cards, tire pressure diagram, shared alert dimensions, settings categories, controller navigation, Cyrillic glyphs and price charts. The archived layout may differ from current BMW Live.

To inspect it locally, run the following from the repository root.

```sh
cd tools/sim-web
SIM_APP=ab_x5sim docker compose up -d --build
```

Open [the local simulator](http://127.0.0.1:8077). Use `SIM_APP=ab_x5live` to return to the production app in the simulator. The separate `python3 scripts/build-sim-package.py` checks identity, autostart and upload isolation before producing test packages. These artifacts are excluded from BMW Live releases.
