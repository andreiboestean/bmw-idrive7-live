import fs from "fs";
import path from "path";
import { parseAnrePetrolSeries, recordAnre } from "./price-history";
import { DEFAULT_VEHICLE_LOOK, sanitizeVehicleLook, type VehicleLook } from "../vehicle-look";
import { DEFAULT_UI_STYLE, normalizeUiStyle, type UiStyle } from "../ui-style";

export interface SavedPlace {
  id: string;
  name: string;
  lat: number;
  lon: number;
  radiusM: number;
  freeCharging: boolean;
  /** Procent TVA adăugat peste tariful ANRE fără TVA (ex. 20 pentru garaj non-casnic; 0 pentru casnic). */
  vatPct?: number;
}

export interface AppSettings {
  powerCostMdl: number;
  fuelCostMdl: number;
  monthlyElectricKm: number;
  workChargeSharePct: number;
  /** Petrol price at the pump in Moldova (lei/L), typed in Settings; null = use the ANRE reference price. */
  fuelPumpMdl?: number | null;
  /** Public charging outside Moldova per country (ro, bg, gr, default), in the country's currency. */
  awayKwhPrices?: Record<string, { price: number; currency: string }>;
  /** Custom user vehicle appearance (plate, paint color, OEM wheels). */
  vehicleLook?: VehicleLook;
  /** Visual interface design theme ("glass" | "bmw-pad"). */
  uiStyle?: UiStyle;
  autoUpdateAnre: boolean;
  anreFuelDate: string | null;
  anrePowerDecision: string | null;
  anreFetchedAt: string | null;
  updatedAt: string;
}

// No personal home/work coordinates are hardcoded in the open-source release.
// Users save their own charging locations directly from X5 Live (/live -> Service -> Saved Places),
// persisted in /data/places.json.
export const DEFAULT_PLACES: SavedPlace[] = [];

export function getDataDir(): string {
  if (fs.existsSync("/data")) {
    return "/data";
  }
  const localDir = path.join(process.cwd(), "data");
  if (!fs.existsSync(localDir)) {
    try {
      fs.mkdirSync(localDir, { recursive: true });
    } catch {}
  }
  return localDir;
}

export function getPlacesPath(): string {
  return path.join(getDataDir(), "places.json");
}

export function readPlacesSync(): SavedPlace[] {
  try {
    const filePath = getPlacesPath();
    if (!fs.existsSync(filePath)) {
      return DEFAULT_PLACES.map((p) => ({ ...p }));
    }
    const raw = JSON.parse(fs.readFileSync(filePath, "utf-8"));
    if (!Array.isArray(raw) || raw.length === 0) {
      return DEFAULT_PLACES.map((p) => ({ ...p }));
    }
    return raw.map((p: any, idx: number) => {
      const id = String(p.id || `place_${idx}`);
      const hasVat = typeof p.vatPct === "number" && Number.isFinite(p.vatPct) && p.vatPct >= 0 && p.vatPct <= 50;
      const vatPct = hasVat ? Math.round(p.vatPct * 100) / 100 : id === "home" ? 20 : 0;
      return {
        id,
        name: String(p.name || "Loc salvat"),
        lat: Number(p.lat),
        lon: Number(p.lon),
        radiusM: typeof p.radiusM === "number" && p.radiusM >= 30 ? p.radiusM : 200,
        freeCharging: Boolean(p.freeCharging),
        vatPct,
      };
    });
  } catch {
    return DEFAULT_PLACES.map((p) => ({ ...p }));
  }
}

export function writePlacesSync(places: SavedPlace[]): void {
  try {
    fs.writeFileSync(getPlacesPath(), JSON.stringify(places, null, 2), "utf-8");
  } catch (e) {
    console.error("Eroare la salvarea places.json:", e);
  }
}

export function distMeters(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number }
): number {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(la1) * Math.cos(la2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function matchSavedPlace(
  pos: { lat: number; lon: number } | null | undefined,
  places?: SavedPlace[]
): SavedPlace | null {
  if (!pos || typeof pos.lat !== "number" || typeof pos.lon !== "number") {
    return null;
  }
  const list = places || readPlacesSync();
  for (const pl of list) {
    if (distMeters(pos, pl) <= (pl.radiusM || 200)) {
      return pl;
    }
  }
  return null;
}

export function isFreeChargingLocation(
  pos: { lat: number; lon: number } | null | undefined,
  places?: SavedPlace[]
): boolean {
  const matched = matchSavedPlace(pos, places);
  return Boolean(matched?.freeCharging);
}

export function applyVat(baseMdl: number, vatPct?: number): number {
  const pct = typeof vatPct === "number" && Number.isFinite(vatPct) && vatPct > 0 ? vatPct : 0;
  return Math.round(baseMdl * (1 + pct / 100) * 1000) / 1000;
}

export function getHomePowerPrice(
  basePowerCostMdl: number,
  places?: SavedPlace[]
): { priceMdl: number; vatPct: number } {
  const list = places || readPlacesSync();
  const home = list.find((p) => p.id === "home") || list.find((p) => !p.freeCharging);
  const vatPct =
    home && !home.freeCharging && typeof home.vatPct === "number" && Number.isFinite(home.vatPct) && home.vatPct > 0
      ? home.vatPct
      : 0;
  return { priceMdl: applyVat(basePowerCostMdl, vatPct), vatPct };
}

export function getSettingsPath(): string {
  return path.join(getDataDir(), "settings.json");
}

export const DEFAULT_SETTINGS: AppSettings = {
  powerCostMdl: 4.58,
  fuelCostMdl: 27.66,
  monthlyElectricKm: 1000,
  workChargeSharePct: 80,
  autoUpdateAnre: process.env.APP_REGION === "md",
  anreFuelDate: "01.12.2026",
  anrePowerDecision: "Hot. ANRE nr. 738 din 25.11.2026",
  anreFetchedAt: null,
  updatedAt: new Date().toISOString(),
};

export function readSettingsSync(): AppSettings {
  try {
    const filePath = getSettingsPath();
    if (!fs.existsSync(filePath)) {
      return { ...DEFAULT_SETTINGS, vehicleLook: { ...DEFAULT_VEHICLE_LOOK }, uiStyle: DEFAULT_UI_STYLE };
    }
    const raw = JSON.parse(fs.readFileSync(filePath, "utf-8"));
    return {
      ...DEFAULT_SETTINGS,
      ...raw,
      vehicleLook: sanitizeVehicleLook(raw.vehicleLook, DEFAULT_VEHICLE_LOOK),
      uiStyle: normalizeUiStyle(raw.uiStyle),
    };
  } catch {
    return { ...DEFAULT_SETTINGS, vehicleLook: { ...DEFAULT_VEHICLE_LOOK }, uiStyle: DEFAULT_UI_STYLE };
  }
}

export function writeSettingsSync(settings: AppSettings): void {
  try {
    const filePath = getSettingsPath();
    fs.writeFileSync(filePath, JSON.stringify(settings, null, 2), "utf-8");
  } catch (e) {
    console.error("Eroare la salvarea settings.json:", e);
  }
}

export async function fetchAnreLivePrices(): Promise<{
  fuelCostMdl: number | null;
  fuelDate: string | null;
  powerCostMdl: number | null;
  powerDecision: string | null;
  fuelSeries: [string, number][];
}> {
  let fuelSeries: [string, number][] = [];
  let fuelCostMdl: number | null = null;
  let fuelDate: string | null = null;
  let powerCostMdl: number | null = null;
  let powerDecision: string | null = null;

  try {
    const r1 = await fetch("https://www.anre.md/", {
      headers: { "User-Agent": "Mozilla/5.0 (BMW-X5-Portal/1.0)" },
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
    });
    if (r1.ok) {
      const h1 = await r1.text();
      const mFuel = h1.match(
        /Benzin[ăa]\s*95[\s\S]{0,250}?<strong>\s*([0-9]+[.,][0-9]+)\s*<\/strong>/i
      );
      const mDate = h1.match(
        /stabilit la data de\s*([0-9]{2}\.[0-9]{2}\.[0-9]{4})/i
      );
      if (mFuel) {
        const val = parseFloat(mFuel[1].replace(",", "."));
        if (!isNaN(val) && val > 10 && val < 60) fuelCostMdl = val;
      }
      if (mDate) fuelDate = mDate[1];
      fuelSeries = parseAnrePetrolSeries(h1);
    }
  } catch (e) {
    console.warn("ANRE fuel fetch warning:", e);
  }

  try {
    const r2 = await fetch("https://anre.md/energie-electrica-3-290", {
      headers: { "User-Agent": "Mozilla/5.0 (BMW-X5-Portal/1.0)" },
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
    });
    if (r2.ok) {
      const h2 = await r2.text();
      const clean2 = h2
        .replace(/<[^>]+>/g, " ")
        .replace(/&[a-z]+;/gi, " ")
        .replace(/\s+/g, " ");
      const mPe = clean2.match(
        /serviciului universal[\s\S]{0,600}?Premier Energy[\s\S]{0,400}?tensiune joas[ăa]\s+([0-9]{2,4}(?:[.,][0-9]{1,2})?)\b/i
      );
      const mHot = clean2.match(
        /serviciului universal[\s\S]{0,400}?Premier Energy[\s\S]{0,300}?(Hot\.\s*ANRE\s*nr\.\s*[0-9]+\s*din\s*[0-9.]+)/i
      );
      if (mPe) {
        const val = parseFloat(mPe[1].replace(",", ".")) / 100;
        if (!isNaN(val) && val > 0.5 && val < 20) powerCostMdl = Math.round(val * 1000) / 1000;
      }
      if (mHot) powerDecision = mHot[1];
    }
  } catch (e) {
    console.warn("ANRE electricity fetch warning:", e);
  }

  return { fuelCostMdl, fuelDate, powerCostMdl, powerDecision, fuelSeries };
}

const ANRE_RETRY_COOLDOWN_MS = 5 * 60 * 1000;
let lastPartialOrFailedFetchMs = 0;

export async function getLiveSettings(forceRefresh = false): Promise<AppSettings> {
  const current = readSettingsSync();
  const now = Date.now();
  const lastFetch = current.anreFetchedAt ? new Date(current.anreFetchedAt).getTime() : 0;
  const ageHours = (now - lastFetch) / 3600000;
  const sameDay =
    lastFetch > 0 &&
    new Date(lastFetch).toISOString().slice(0, 10) === new Date(now).toISOString().slice(0, 10);

  const shouldFetch =
    forceRefresh ||
    (current.autoUpdateAnre !== false &&
      (!lastFetch || ageHours >= 6 || !sameDay) &&
      now - lastPartialOrFailedFetchMs >= ANRE_RETRY_COOLDOWN_MS);

  if (!shouldFetch) {
    return current;
  }

  const anre = await fetchAnreLivePrices();
  const gotFuel = anre.fuelCostMdl != null;
  const gotPower = anre.powerCostMdl != null;

  if (!gotFuel && !gotPower) {
    lastPartialOrFailedFetchMs = now;
    return current;
  }

  recordAnre(anre);
  const fullSuccess = gotFuel && gotPower;
  if (!fullSuccess) {
    lastPartialOrFailedFetchMs = now;
  } else {
    lastPartialOrFailedFetchMs = 0;
  }

  const updated: AppSettings = {
    ...current,
    powerCostMdl: anre.powerCostMdl ?? current.powerCostMdl,
    fuelCostMdl: anre.fuelCostMdl ?? current.fuelCostMdl,
    anreFuelDate: anre.fuelDate ?? current.anreFuelDate,
    anrePowerDecision: anre.powerDecision ?? current.anrePowerDecision,
    anreFetchedAt: fullSuccess ? new Date().toISOString() : current.anreFetchedAt,
    updatedAt: new Date().toISOString(),
  };

  writeSettingsSync(updated);
  return updated;
}
