import fs from "fs";
import path from "path";
import { getDataDir, getLiveSettings } from "./anre-prices";
import { dayOf, recordFx, startFxBackfill } from "./price-history";

export interface CarBriefingWeather {
  city: string;
  tempC: number | null;
  minC: number | null;
  maxC: number | null;
  precipPct: number | null;
  windKmh: number | null;
  label: string;
  iceRisk: boolean;
}

export interface CarBriefingBnm {
  date: string;
  eur: number | null;
  usd: number | null;
  ron: number | null;
  uah: number | null;
}

export interface CarBriefingFuel {
  petrol95: number | null;
  powerKwh: number | null;
  date: string | null;
}

/**
 * What a trip costs now, for the Energy card on the car (from the portal's ledgers, see /api/car/state):
 * the average price of the petrol in the tank and the price of the next kWh the battery gives
 * (0 when it was charged for free or by the engine).
 */
export interface CarCosts {
  at: string;
  fuelMdlPerL: number | null;
  fuelNote: string | null;
  kwhMdl: number | null;
  kwhAvgMdl: number | null;
  chargeKwhMdl: number | null;
}

export interface BorderCrossing {
  id: string;
  name: string;
  toRoMin: number | null;
  toMdMin: number | null;
}

export interface CarInfoPayload {
  v: 1;
  updatedAt: string;
  weather: CarBriefingWeather | null;
  bnm: CarBriefingBnm | null;
  fuel: CarBriefingFuel | null;
  costs: CarCosts | null;
  borders: {
    updatedAt: string | null;
    mdRo: BorderCrossing[];
    bestToRo: { name: string; min: number } | null;
    bestToMd: { name: string; min: number } | null;
    schengenNote: string;
  };
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

let weatherCache: CacheEntry<CarBriefingWeather> | null = null;
let bnmCache: CacheEntry<CarBriefingBnm> | null = null;
let bordersCache: CacheEntry<CarInfoPayload["borders"]> | null = null;

function wmoLabel(code: number | null): string {
  if (code == null) return "Variabil";
  if (code === 0) return "Senin";
  if (code <= 2) return "Partial innorat";
  if (code === 3) return "Innorat";
  if (code === 45 || code === 48) return "Ceata";
  if (code >= 51 && code <= 57) return "Burnita";
  if (code >= 61 && code <= 67) return "Ploaie";
  if (code >= 71 && code <= 77) return "Ninsoare";
  if (code >= 80 && code <= 82) return "Averse";
  if (code >= 85 && code <= 86) return "Ninsoare";
  if (code >= 95) return "Furtuna";
  return "Variabil";
}

async function fetchText(url: string, timeoutMs = 6500): Promise<string> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": "X5Live/0.3 (home-portal)" },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(t);
  }
}

async function getWeather(): Promise<CarBriefingWeather | null> {
  const now = Date.now();
  if (weatherCache && now < weatherCache.expiresAt) return weatherCache.value;
  try {
    const raw = await fetchText(
      "https://api.open-meteo.com/v1/forecast?latitude=47.0245&longitude=28.8322&current=temperature_2m,precipitation,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Europe/Chisinau&forecast_days=1"
    );
    const j = JSON.parse(raw);
    const cur = j?.current || {};
    const daily = j?.daily || {};
    const tempC = typeof cur.temperature_2m === "number" ? Math.round(cur.temperature_2m * 10) / 10 : null;
    const minC = Array.isArray(daily.temperature_2m_min) && typeof daily.temperature_2m_min[0] === "number"
      ? Math.round(daily.temperature_2m_min[0])
      : null;
    const maxC = Array.isArray(daily.temperature_2m_max) && typeof daily.temperature_2m_max[0] === "number"
      ? Math.round(daily.temperature_2m_max[0])
      : null;
    const precipPct = Array.isArray(daily.precipitation_probability_max) && typeof daily.precipitation_probability_max[0] === "number"
      ? Math.round(daily.precipitation_probability_max[0])
      : null;
    const windKmh = typeof cur.wind_speed_10m === "number" ? Math.round(cur.wind_speed_10m) : null;
    const code = typeof cur.weather_code === "number" ? cur.weather_code : null;
    const iceRisk = tempC !== null && tempC <= 2.0 && ((precipPct !== null && precipPct >= 30) || (cur.precipitation || 0) > 0 || (code !== null && code >= 45));

    const val: CarBriefingWeather = {
      city: "Chisinau",
      tempC,
      minC,
      maxC,
      precipPct,
      windKmh,
      label: wmoLabel(code),
      iceRisk,
    };
    weatherCache = { value: val, expiresAt: now + 15 * 60 * 1000 };
    return val;
  } catch {
    return weatherCache?.value || null;
  }
}

async function getBnmRates(): Promise<CarBriefingBnm | null> {
  const now = Date.now();
  if (bnmCache && now < bnmCache.expiresAt) return bnmCache.value;
  try {
    const d = new Date();
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yyyy = d.getFullYear();
    const dateStr = `${dd}.${mm}.${yyyy}`;
    const xml = await fetchText(`https://www.bnm.md/ro/official_exchange_rates?get_xml=1&date=${dateStr}`);

    const pick = (ccy: string): number | null => {
      const m = xml.match(new RegExp(`<CharCode>${ccy}</CharCode>[\\s\\S]*?<Nominal>(\\d+)</Nominal>[\\s\\S]*?<Value>([0-9.]+)</Value>`, "i"));
      if (!m) return null;
      const nom = Number(m[1]) || 1;
      const v = Number(m[2]) / nom;
      return Number.isFinite(v) ? Math.round(v * 10000) / 10000 : null;
    };

    const val: CarBriefingBnm = {
      date: dateStr,
      eur: pick("EUR"),
      usd: pick("USD"),
      ron: pick("RON"),
      uah: pick("UAH"),
    };
    bnmCache = { value: val, expiresAt: now + 60 * 60 * 1000 };
    recordFx(dayOf(d), val.eur, val.usd, val.ron);
    startFxBackfill();
    return val;
  } catch {
    return bnmCache?.value || null;
  }
}

const MD_RO_CROSSINGS: { id: string; match: RegExp; name: string }[] = [
  { id: "leuseni", match: /albi[țt]a/i, name: "Leuseni - Albita" },
  { id: "sculeni", match: /sculeni/i, name: "Sculeni" },
  { id: "cahul", match: /oancea/i, name: "Cahul - Oancea" },
  { id: "giurgiulesti", match: /gala[țt]i/i, name: "Giurgiulesti - Galati" },
  { id: "costesti", match: /st[îâi]nca/i, name: "Costesti - Stanca" },
  { id: "leova", match: /bumb[ăa]ta/i, name: "Leova - Bumbata" },
  { id: "lipcani", match: /r[ăa]d[ăa]u[țt]i\s+prut/i, name: "Lipcani - Radauti" },
];

function parseTraficOnline(html: string): Map<string, number> {
  const out = new Map<string, number>();
  const re = /"title":\s*'([^']+)'[\s\S]*?Timp de a[șşs]teptare\s*(\d+)\s*min/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const title = m[1].trim();
    const mins = parseInt(m[2], 10);
    if (!Number.isFinite(mins)) continue;
    for (const def of MD_RO_CROSSINGS) {
      if (def.match.test(title)) {
        out.set(def.id, mins);
        break;
      }
    }
  }
  return out;
}

async function getBorders(): Promise<CarInfoPayload["borders"]> {
  const now = Date.now();
  if (bordersCache && now < bordersCache.expiresAt) return bordersCache.value;
  try {
    const [inRoHtml, outRoHtml] = await Promise.all([
      fetchText("https://www.politiadefrontiera.ro/ro/traficonline/?vt=1&dt=1", 8000),
      fetchText("https://www.politiadefrontiera.ro/ro/traficonline/?vt=1&dt=2", 8000),
    ]);
    const toRo = parseTraficOnline(inRoHtml);
    const toMd = parseTraficOnline(outRoHtml);

    const mdRo: BorderCrossing[] = MD_RO_CROSSINGS.map((def) => ({
      id: def.id,
      name: def.name,
      toRoMin: toRo.has(def.id) ? toRo.get(def.id)! : null,
      toMdMin: toMd.has(def.id) ? toMd.get(def.id)! : null,
    }));

    const pickBest = (key: "toRoMin" | "toMdMin") => {
      const valid = mdRo.filter((x) => typeof x[key] === "number");
      if (!valid.length) return null;
      valid.sort((a, b) => (a[key] ?? 9999) - (b[key] ?? 9999));
      return { name: valid[0].name, min: valid[0][key] as number };
    };

    const val: CarInfoPayload["borders"] = {
      updatedAt: new Date().toISOString(),
      mdRo,
      bestToRo: pickBest("toRoMin"),
      bestToMd: pickBest("toMdMin"),
      schengenNote: "RO-BG-GR: Schengen (fara control pasapoarte)",
    };
    bordersCache = { value: val, expiresAt: now + 10 * 60 * 1000 };
    return val;
  } catch {
    return (
      bordersCache?.value || {
        updatedAt: null,
        mdRo: MD_RO_CROSSINGS.map((d) => ({ id: d.id, name: d.name, toRoMin: null, toMdMin: null })),
        bestToRo: null,
        bestToMd: null,
        schengenNote: "RO-BG-GR: Schengen (fara control pasapoarte)",
      }
    );
  }
}

const COST_STALE_MS = 20 * 60 * 1000;
let costRefresh: Promise<unknown> | null = null;

/** The cost snapshot /api/car/state writes; a stale one starts that computation in the background. */
function readCosts(): CarCosts | null {
  let snap: CarCosts | null = null;
  try {
    snap = JSON.parse(fs.readFileSync(path.join(getDataDir(), "cost-snapshot.json"), "utf8"));
  } catch {
    snap = null;
  }
  const age = snap && snap.at ? Date.now() - new Date(snap.at).getTime() : Infinity;
  if (!(age < COST_STALE_MS) && !costRefresh) {
    costRefresh = import("@/app/api/car/state/route")
      .then((m) => m.GET(new Request("http://localhost/api/car/state") as any))
      .catch((e) => console.warn("cost snapshot refresh:", e?.message || e))
      .finally(() => {
        costRefresh = null;
      });
  }
  return snap;
}

export async function getCarInfo(): Promise<CarInfoPayload> {
  const [weatherRes, bnmRes, fuelRes, bordersRes] = await Promise.allSettled([
    getWeather(),
    getBnmRates(),
    getLiveSettings(false),
    getBorders(),
  ]);

  const s = fuelRes.status === "fulfilled" ? fuelRes.value : null;
  const fuel: CarBriefingFuel | null = s
    ? {
        petrol95: typeof s.fuelCostMdl === "number" ? Math.round(s.fuelCostMdl * 100) / 100 : null,
        powerKwh: typeof s.powerCostMdl === "number" ? Math.round(s.powerCostMdl * 100) / 100 : null,
        date: s.anreFuelDate || null,
      }
    : null;

  return {
    v: 1,
    updatedAt: new Date().toISOString(),
    weather: weatherRes.status === "fulfilled" ? weatherRes.value : null,
    bnm: bnmRes.status === "fulfilled" ? bnmRes.value : null,
    fuel,
    costs: readCosts(),
    borders:
      bordersRes.status === "fulfilled"
        ? bordersRes.value
        : {
            updatedAt: null,
            mdRo: [],
            bestToRo: null,
            bestToMd: null,
            schengenNote: "RO-BG-GR: Schengen (fara control pasapoarte)",
          },
  };
}
