import fs from "fs";
import path from "path";
import { getDataDir, readSettingsSync } from "./anre-prices";
import { getMdlPerUnit } from "./fx";
import { priceOn } from "./price-history";
import { readFirstSheet } from "./xlsx-lite";

/**
 * Prices outside Moldova, for trip costs abroad.
 *
 * - Country of a position: OpenStreetMap Nominatim at country zoom, cached in /data/country-cache.json by
 *   0.01° cells (~1 km), so a place is looked up once. Only refuel / charging positions are looked up.
 * - Petrol 95 in EU countries: the EU Weekly Oil Bulletin ("prices with taxes", EUR per 1000 L, every Monday),
 *   kept in /data/eu-fuel-prices.json and refreshed at most every 3 days. Converted to lei at the BNM EUR rate.
 * - Public charging outside Moldova: a price per country from settings (awayKwhPrices), editable per session.
 *
 * Nothing here throws: no network means the last saved values, or Moldova's ANRE prices.
 */

export type PriceSource = "fill" | "expense" | "anre" | "eu" | "default" | "free" | "home" | "away" | "manual" | "engine" | "pump";

const EU_NAMES: Record<string, string> = {
  at: "Austria", be: "Belgium", bg: "Bulgaria", hr: "Croatia", cy: "Cyprus", cz: "Czechia", dk: "Denmark",
  ee: "Estonia", fi: "Finland", fr: "France", de: "Germany", gr: "Greece", hu: "Hungary", ie: "Ireland",
  it: "Italy", lv: "Latvia", lt: "Lithuania", lu: "Luxembourg", mt: "Malta", nl: "Netherlands", pl: "Poland",
  pt: "Portugal", ro: "Romania", sk: "Slovakia", si: "Slovenia", es: "Spain", se: "Sweden",
};

export const COUNTRY_LABEL: Record<string, string> = {
  md: "Moldova", ro: "România", bg: "Bulgaria", gr: "Grecia", ua: "Ucraina", tr: "Turcia", hu: "Ungaria",
  at: "Austria", de: "Germania", it: "Italia", rs: "Serbia", mk: "Macedonia de Nord", al: "Albania",
};

/** Public AC charging when no price was typed for the session (estimates; edit in settings or per session). */
export const DEFAULT_AWAY_KWH: Record<string, { price: number; currency: string }> = {
  ro: { price: 2.2, currency: "RON" },
  bg: { price: 0.4, currency: "EUR" },
  gr: { price: 0.45, currency: "EUR" },
  default: { price: 0.45, currency: "EUR" },
};

const EU_TTL_MS = 3 * 86400000;
const EU_PAGE = "https://energy.ec.europa.eu/data-and-analysis/weekly-oil-bulletin_en";
const EU_FALLBACK =
  "https://energy.ec.europa.eu/document/download/264c2d0f-f161-4ea3-a777-78faae59bea0_en?filename=prices_with_taxes.xlsx";

interface EuStore {
  fetchedAt: number;
  bulletinDate: string | null;
  petrolEurPer1000L: Record<string, number>;
}

function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

function writeJson(file: string, v: unknown): void {
  try {
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(v));
    fs.renameSync(tmp, file);
  } catch (e) {
    console.warn("country-prices: write failed", file, e);
  }
}

const euFile = () => path.join(getDataDir(), "eu-fuel-prices.json");
const countryFile = () => path.join(getDataDir(), "country-cache.json");

/** Rows of the bulletin sheet -> { date, country code -> EUR / 1000 L of Euro-super 95 }. */
export function parseEuBulletin(rows: string[][]): { bulletinDate: string | null; petrol: Record<string, number> } {
  let col = -1;
  let headerRow = -1;
  for (let i = 0; i < Math.min(rows.length, 10) && col < 0; i++) {
    const j = rows[i].findIndex((c) => /euro-super\s*95/i.test(c || ""));
    if (j >= 0) {
      col = j;
      headerRow = i;
    }
  }
  if (col < 0) return { bulletinDate: null, petrol: {} };
  let bulletinDate: string | null = null;
  const byName: Record<string, string> = {};
  for (const k of Object.keys(EU_NAMES)) byName[EU_NAMES[k].toLowerCase()] = k;
  const petrol: Record<string, number> = {};
  for (let i = headerRow + 1; i < rows.length; i++) {
    const first = (rows[i][0] || "").trim();
    const serial = Number(first);
    if (!bulletinDate && Number.isFinite(serial) && serial > 40000 && serial < 60000) {
      // Excel day serial (1900 system): 25569 = 1970-01-01
      bulletinDate = new Date((serial - 25569) * 86400000).toISOString().slice(0, 10);
      continue;
    }
    const cc = byName[first.toLowerCase()];
    const v = Number(rows[i][col]);
    if (cc && Number.isFinite(v) && v > 500 && v < 4000) petrol[cc] = v;
  }
  return { bulletinDate, petrol };
}

let euRefresh: Promise<void> | null = null;

async function refreshEu(): Promise<void> {
  let url = EU_FALLBACK;
  try {
    const page = await fetch(EU_PAGE, { signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (page.ok) {
      const html = await page.text();
      const m = html.match(/href="(\/document\/download\/[^"]+prices%20with%20Taxes[^"]*\.xlsx)"/i);
      if (m) url = "https://energy.ec.europa.eu" + m[1].replace(/&amp;/g, "&");
    }
  } catch {
    /* fixed link */
  }
  const res = await fetch(url, { signal: AbortSignal.timeout(12000), cache: "no-store" });
  if (!res.ok) throw new Error(`EU bulletin HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const parsed = parseEuBulletin(readFirstSheet(buf));
  if (Object.keys(parsed.petrol).length < 10) throw new Error("EU bulletin: too few countries");
  writeJson(euFile(), { fetchedAt: Date.now(), bulletinDate: parsed.bulletinDate, petrolEurPer1000L: parsed.petrol } as EuStore);
}

/** The saved bulletin; starts a refresh in the background when it is older than 3 days. */
export function euBulletin(): EuStore | null {
  const s = readJson<EuStore | null>(euFile(), null);
  if ((!s || Date.now() - s.fetchedAt > EU_TTL_MS) && !euRefresh) {
    euRefresh = refreshEu()
      .catch((e) => console.warn("EU oil bulletin:", e?.message || e))
      .finally(() => {
        euRefresh = null;
      });
  }
  return s;
}

/** Waits for a running refresh (or starts one when nothing is saved yet), at most `ms`. */
export async function ensureEuBulletin(ms = 15000): Promise<EuStore | null> {
  euBulletin();
  if (euRefresh) await Promise.race([euRefresh, new Promise((r) => setTimeout(r, ms))]);
  return readJson<EuStore | null>(euFile(), null);
}

/* ---------------- country of a position ---------------- */

let countryCache: Record<string, string> | null = null;
let lookupsLeft = 0;

/** Allow up to n network lookups (per request). */
export function allowCountryLookups(n: number): void {
  lookupsLeft = n;
}

const cellKey = (p: { lat: number; lon: number }) => `${p.lat.toFixed(2)},${p.lon.toFixed(2)}`;

/** Lower-case ISO country code of a position, or null when unknown (no lookups left, offline). */
export async function countryAt(p: { lat: number; lon: number } | null | undefined): Promise<string | null> {
  if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) return null;
  if (!countryCache) countryCache = readJson<Record<string, string>>(countryFile(), {});
  const key = cellKey(p);
  if (countryCache[key]) return countryCache[key];
  if (lookupsLeft <= 0) return null;
  lookupsLeft--;
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${p.lat}&lon=${p.lon}&zoom=3&addressdetails=1`,
      { headers: { "User-Agent": "BMW-X5-Portal/1.0" }, signal: AbortSignal.timeout(3500) }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const cc = String(data?.address?.country_code || "").toLowerCase();
    if (!/^[a-z]{2}$/.test(cc)) return null;
    countryCache[key] = cc;
    writeJson(countryFile(), countryCache);
    return cc;
  } catch {
    return null;
  }
}

/** Country code from the cache only (no network). */
export function countryCached(p: { lat: number; lon: number } | null | undefined): string | null {
  if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) return null;
  if (!countryCache) countryCache = readJson<Record<string, string>>(countryFile(), {});
  return countryCache[cellKey(p)] || null;
}

/* ---------------- prices ---------------- */

export interface ResolvedPrice {
  priceMdl: number;
  source: PriceSource;
  country: string | null;
  priceOriginal: number | null;
  currency: string | null;
  note: string;
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** Petrol 95 bought at `atMs` in `country`, when no receipt says what was paid. */
export async function petrolPriceFor(atMs: number, country: string | null, fallbackMdl: number): Promise<ResolvedPrice> {
  const day = new Date(atMs).toISOString().slice(0, 10);
  if (country === "md" || country == null) {
    // the pump price from Settings is a Moldovan price: not for a refuel whose country is unknown
    const pump = country === "md" ? Number((readSettingsSync() as any).fuelPumpMdl) : NaN;
    if (Number.isFinite(pump) && pump > 0) {
      return {
        priceMdl: r3(pump),
        source: "pump",
        country,
        priceOriginal: null,
        currency: "MDL",
        note: "preț la pompă (Setări)",
      };
    }
    const anre = priceOn("petrol", day);
    return {
      priceMdl: anre ?? fallbackMdl,
      source: country == null ? "default" : "anre",
      country,
      priceOriginal: null,
      currency: "MDL",
      note: country == null ? "țară necunoscută: preț ANRE" : "preț ANRE Moldova",
    };
  }
  const eu = euBulletin();
  const per1000 = eu?.petrolEurPer1000L?.[country];
  if (per1000) {
    const eurPerL = per1000 / 1000;
    const mdl = eurPerL * (await getMdlPerUnit("EUR"));
    return {
      priceMdl: r3(mdl),
      source: "eu",
      country,
      priceOriginal: r3(eurPerL),
      currency: "EUR",
      note: `estimare UE ${COUNTRY_LABEL[country] || country.toUpperCase()}${eu?.bulletinDate ? ` (${eu.bulletinDate})` : ""}`,
    };
  }
  return {
    priceMdl: priceOn("petrol", day) ?? fallbackMdl,
    source: "default",
    country,
    priceOriginal: null,
    currency: "MDL",
    note: `fără preț pentru ${COUNTRY_LABEL[country] || country.toUpperCase()}: preț ANRE`,
  };
}

/** The per-country public charging price outside Moldova, in lei. */
export async function awayKwhPrice(country: string): Promise<ResolvedPrice> {
  const s = readSettingsSync() as any;
  const table: Record<string, { price: number; currency: string }> = { ...DEFAULT_AWAY_KWH, ...(s.awayKwhPrices || {}) };
  const p = table[country] || table.default;
  const mdl = p.price * (await getMdlPerUnit(p.currency));
  return {
    priceMdl: r3(mdl),
    source: "away",
    country,
    priceOriginal: p.price,
    currency: p.currency,
    note: `stație publică ${COUNTRY_LABEL[country] || country.toUpperCase()} (estimare)`,
  };
}

/* ---------------- per-session charging price typed by hand ---------------- */

export interface ChargePriceOverride {
  price: number;
  currency: string;
  priceMdl: number;
  at: string;
}

const overridesFile = () => path.join(getDataDir(), "charge-prices.json");

export function readChargeOverrides(): Record<string, ChargePriceOverride> {
  return readJson<Record<string, ChargePriceOverride>>(overridesFile(), {});
}

export async function setChargeOverride(id: string, price: number | null, currency: string): Promise<ChargePriceOverride | null> {
  const all = readChargeOverrides();
  if (price == null) {
    delete all[id];
    writeJson(overridesFile(), all);
    return null;
  }
  const cur = (currency || "MDL").toUpperCase();
  const o: ChargePriceOverride = {
    price,
    currency: cur,
    priceMdl: r3(price * (await getMdlPerUnit(cur))),
    at: new Date().toISOString(),
  };
  all[id] = o;
  writeJson(overridesFile(), all);
  return o;
}

/* ---------------- per-refuel petrol price typed by hand ---------------- */

const fuelOverridesFile = () => path.join(getDataDir(), "fuel-prices.json");

/** Manual petrol prices, keyed by the refuel's id (its time in ms, as text). */
export function readFuelOverrides(): Record<string, ChargePriceOverride> {
  return readJson<Record<string, ChargePriceOverride>>(fuelOverridesFile(), {});
}

export async function setFuelOverride(id: string, price: number | null, currency: string): Promise<ChargePriceOverride | null> {
  const all = readFuelOverrides();
  if (price == null) {
    delete all[id];
    writeJson(fuelOverridesFile(), all);
    return null;
  }
  const cur = (currency || "MDL").toUpperCase();
  const o: ChargePriceOverride = {
    price,
    currency: cur,
    priceMdl: r3(price * (await getMdlPerUnit(cur))),
    at: new Date().toISOString(),
  };
  all[id] = o;
  writeJson(fuelOverridesFile(), all);
  return o;
}
