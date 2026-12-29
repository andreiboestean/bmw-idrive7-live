# BMW iDrive 7 Live — Полное руководство (`BMW Live` + `X5 Live PWA` + `Симулятор`)

Экосистема для **BMW G-серии (iDrive 7 / `HU_MGU`)**, разработанная с приоритетом **100% read-only безопасности**:

1. **BMW Live (`ab_x5live`) — основное приложение в машине:** главный экран на CID (`1600×520`), предупреждения на HUD и KOMBI (`z=6..8`), иконка подогрева руля на HUD, радар-детектор, защита холодного B58, мониторинг TPMS и 12V, карточки Музыки и Энергии, авто-тема по штатному датчику света, брифинг.
2. **X5 Live PWA (`/live`) — мобильное iOS-приложение на базе портала:** языки `RO / RU / EN`, настройка внешнего вида «Мой BMW» (госномер + флаг, 11 заводских цветов G05, 6 фотореалистичных OEM-дисков M Sport), карты поездок, Energy Pool, редактор камер, страница `/releases`.
3. **3-экранный симулятор (`sim-web/`)** — браузерный стенд HUD + KOMBI + CID для тестирования без машины.
4. **KombiCluster (`ab_x5cluster`) — архив / эксперимент:** прототип цифровой приборки (`z=1..5`), сохранённый в репозитории и симуляторе для энтузиастов. В боевые релизы MGU Store не включается — для ежедневной езды рекомендуется штатная BMW Live Cockpit Professional + `waze-on-cluster`.

---

## 1. BMW Live в машине (`ab_x5live`)

![Кокпит: BMW Live на CID + HUD + KOMBI](images/shot-01-cockpit-live.png)

- **Главный экран `LIVE`:** карточка автомобиля, статус сети, музыкальный плеер (CarPlay/BT с обложкой и управлением треками) и карточка энергии (`С начала поездки` / `Сегодня` / `Зарядка`).
- **HUD и KOMBI алерты (`z=6..8`):**
  - Иконка подогрева руля на HUD (`SteeringWheelClimate.heatingState`, 100% read-only).
  - Камеры контроля скорости и средней скорости (поддержка загрузки любых баз `iGO speedcam.txt` через телефон), авто-дистанция предупреждения, опциональный штатный BMW chime.
  - Защита холодного двигателя B58 (`< 75 °C`), TPMS (абсолютное и относительное падение по оси), 12V аккумулятор на морозе.
- **Экран `Настройки` и `Позиция`:** единый хаб настроек с живой подгонкой координат HUD/KOMBI и мастер-переключателями.

| Радар в кокпите | Хаб настроек на CID |
|---|---|
| ![Радар](images/shot-04-live-radar-cockpit.png) | ![Настройки](images/shot-07-live-settings.png) |

---

## 2. X5 Live PWA на телефоне (`/live`)

- **4 вкладки:** `Статус` (авто, зарядка, HV & 12V, Energy Pool LIFO, TPMS), `Поездки` (интерактивная GPS-карта трека), `Энергия` (зарядки, заправки, экономия PHEV), `Сервис` (язык `RO/RU/EN`, внешний вид «Мой BMW», сохранённые места, ТО, радар-камеры).
- **Мой BMW (внешний вид):** свой госномер и флаг (`MD / RO / EU / DE / UA / GB`), 11 заводских цветов кузова BMW G05 (покраска по маске без искажения оптики и стёкол) и 6 фотореалистичных OEM-дисков (`740M 20″`, `741M 21″ Bicolor / Jet Black`, `742M 22″ Bicolor / Jet Black`, `747M 22″ Cerium Grey`).

| Настройки «Мой BMW» | Alpine White + 742M Jet Black | Phytonic Blue + 742M Bicolor | Карта поездки |
|---|---|---|---|
| ![Мой BMW](images/shot-21-look-settings-ru.png) | ![White 742M](images/shot-22-look-white-en.png) | ![Blue 742M](images/shot-23-look-blue-ru.png) | ![Карта поездки](images/shot-15-phone-trip-map.png) |

---

## 3. Архив: KombiCluster (`ab_x5cluster`, экспериментально)

Модуль оставлен в исходниках и симуляторе (`sim-web/`) как референс для экспериментов с KOMBI (`OEM Poligonal`, `Custom M`, 3 темы, 3 правых виджета и калибровка `cal.json`). На реальном `HU_MGU` упирается в лимит памяти рендерера приборки (`cluster-render`), поэтому исключён из продакшн-сборок.

| OEM Poligonal + карта | Custom M Poligonal | Калибровка KOMBI |
|---|---|---|
| ![OEM Poly](images/shot-09-cluster-oem-poly.png) | ![Custom M](images/shot-10-cluster-custom-m.png) | ![Калибровка](images/shot-12-cluster-calibration.png) |

---

## 4. Быстрый запуск и обновление

- Инструкция по запуску через Docker Compose v2: [`../README.md`](../README.md) и шаблоны в [`../deploy/`](../deploy/) (`docker-compose.yml`, `.env.example`, `Caddyfile.example`).
- Автоматическое обновление кода и проверенных по SHA-256 пакетов MGU: [`../deploy/update.sh`](../deploy/update.sh).
- Подготовка выделенной защищённой Ubuntu LTS VM (Proxmox / UFW / fail2ban / Docker / Tailscale / бэкап SQLite): [`../deploy/proxmox-vm/README.md`](../deploy/proxmox-vm/README.md) и [`../deploy/proxmox-vm/bootstrap-vm.sh`](../deploy/proxmox-vm/bootstrap-vm.sh).
