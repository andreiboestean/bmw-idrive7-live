import fsMod from "fs";
import {
  applyVat,
  getDataDir,
  getHomePowerPrice,
  getLiveSettings,
  readPlacesSync,
  matchSavedPlace,
  isFreeChargingLocation,
  SavedPlace,
} from "@/lib/services/anre-prices";
import { readCarCommands } from "@/lib/services/car-logs";
import { computeServiceItems, readServicePlanSync } from "@/lib/services/service-plan";
import { runBatteryEnergyLedger, LedgerEngineEvent } from "@/lib/services/energy-ledger";
import {
  allowCountryLookups,
  awayKwhPrice,
  countryAt,
  COUNTRY_LABEL,
  euBulletin,
  petrolPriceFor,
  readChargeOverrides,
  readFuelOverrides,
  DEFAULT_AWAY_KWH,
} from "@/lib/services/country-prices";
import {
  detectRefuels,
  fillPrice,
  FuelFill,
  matchFills,
  PricedRefuel,
  runFuelTankLedger,
  tankAt,
  TankReading,
  tripFuelPrice,
} from "@/lib/services/fuel-ledger";
import { priceOn } from "@/lib/services/price-history";
import { getMdlPerUnit } from "@/lib/services/fx";
import { ChargePayment, matchChargePayments } from "@/lib/services/charge-match";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { buildDemoCarState } from "@/lib/demo-data";
import crypto from "crypto";

export const dynamic = "force-dynamic";

// Rate limiter în memorie: max 30 cereri pe minut
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ipOrKey: string, maxReqs = 30, windowSec = 60): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(ipOrKey);

  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(ipOrKey, { count: 1, resetAt: now + windowSec * 1000 });
    return true;
  }

  if (entry.count >= maxReqs) {
    return false;
  }

  entry.count++;
  return true;
}


// Cache în memorie pentru adrese reverse geocoding (fără limitări API, fără cost)
const addressCache = new Map<string, string>();

async function getAddressFromCoords(lat: number, lon: number): Promise<string> {
  const key = `${lat.toFixed(4)},${lon.toFixed(4)}`;
  if (addressCache.has(key)) {
    return addressCache.get(key)!;
  }

  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1`,
      {
        headers: {
          "User-Agent": "BMW-X5-Portal/1.0",
        },
        signal: AbortSignal.timeout(3500),
      }
    );
    if (res.ok) {
      const data = await res.json();
      const addr = data.address || {};
      const road = addr.road || addr.pedestrian || addr.street;
      const houseNumber = addr.house_number;
      const suburb = addr.suburb || addr.city_district || addr.quarter;
      const city = addr.city || addr.town || addr.village || "Chișinău";

      const parts: string[] = [];
      if (road) {
        parts.push(houseNumber ? `${road} ${houseNumber}` : road);
      }
      if (suburb) {
        parts.push(suburb);
      } else if (city) {
        parts.push(city);
      }

      const formatted = parts.length > 0 ? parts.join(", ") : (data.display_name?.split(",")[0] || `${lat.toFixed(4)}, ${lon.toFixed(4)}`);
      addressCache.set(key, formatted);
      return formatted;
    }
  } catch (e) {
    // Eșec silențios dacă OSM e offline
  }

  return `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
}

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get("x-forwarded-for") || req.headers.get("x-real-ip") || "local";
    if (!checkRateLimit(ip, 30, 60)) {
      return NextResponse.json(
        { ok: false, error: "Rate limit exceeded. Maxim 30 cereri pe minut permise." },
        { status: 429 }
      );
    }

    const authHeader = req.headers.get("authorization") || req.headers.get("Authorization");
    const expectedToken = process.env.CAR_STATE_TOKEN;

    if (!expectedToken) {
      console.error("CAR_STATE_TOKEN nu este configurat în mediu!");
      return NextResponse.json({ ok: false, error: "Server auth configuration missing" }, { status: 500 });
    }

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return NextResponse.json({ ok: false, error: "Missing or malformed Authorization header" }, { status: 401 });
    }

    const token = authHeader.substring(7).trim();
    const tokenBuf = Buffer.from(token, "utf8");
    const expectedBuf = Buffer.from(expectedToken, "utf8");
    if (tokenBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(tokenBuf, expectedBuf)) {
      return NextResponse.json({ ok: false, error: "Invalid token" }, { status: 401 });
    }

    const rawBody = await req.json();
    const items = Array.isArray(rawBody) ? rawBody : [rawBody];

    let insertedCount = 0;
    let maxOdometer = 0;

    for (const item of items) {
      if (!item || typeof item !== "object") continue;

      const stateId = item.id || crypto.randomUUID();

      // Deduplicare după UUID
      const existing = await prisma.vehicleState.findUnique({
        where: { id: stateId },
        select: { id: true },
      });

      if (existing) {
        continue;
      }

      const atDate = item.at ? new Date(item.at) : new Date();
      const validDate = isNaN(atDate.getTime()) ? new Date() : atDate;

      const odo = typeof item.odometerKm === "number" ? Math.round(item.odometerKm) : null;
      if (odo && odo > maxOdometer) {
        maxOdometer = odo;
      }

      const soc = typeof item.battery?.socPct === "number" ? item.battery.socPct : null;
      const bRange = typeof item.battery?.rangeElectricKm === "number" ? Math.round(item.battery.rangeElectricKm) : null;
      const charging = typeof item.battery?.charging === "boolean" ? item.battery.charging : null;
      const soh = typeof item.battery?.sohPct === "number" ? item.battery.sohPct : null;
      const v12 = typeof item.battery?.v12 === "number" ? item.battery.v12 : null;

      const fLitres = typeof item.fuel?.litres === "number" ? item.fuel.litres : null;
      const fRange = typeof item.fuel?.rangeKm === "number" ? Math.round(item.fuel.rangeKm) : null;

      let rTotal: number | null = null;
      if (typeof item.battery?.rangeTotalKm === "number") {
        rTotal = Math.round(item.battery.rangeTotalKm);
      } else if (bRange != null || fRange != null) {
        rTotal = (bRange || 0) + (fRange || 0);
      }

      const lat = typeof item.position?.lat === "number" ? item.position.lat : null;
      const lon = typeof item.position?.lon === "number" ? item.position.lon : null;
      const heading = typeof item.position?.headingDeg === "number" ? Math.round(item.position.headingDeg) : null;
      const acc = typeof item.position?.accuracyM === "number" ? item.position.accuracyM : null;

      const locked = typeof item.locks?.locked === "boolean" ? item.locks.locked : null;
      const doorsOpen = Array.isArray(item.locks?.doorsOpen)
        ? item.locks.doorsOpen.length > 0
        : typeof item.locks?.doorsOpen === "boolean"
        ? item.locks.doorsOpen
        : null;
      const windowsOpen = Array.isArray(item.locks?.windowsOpen)
        ? item.locks.windowsOpen.length > 0
        : typeof item.locks?.windowsOpen === "boolean"
        ? item.locks.windowsOpen
        : null;
      const trunkOpen = typeof item.locks?.trunkOpen === "boolean" ? item.locks.trunkOpen : null;
      const hoodOpen = typeof item.locks?.hoodOpen === "boolean" ? item.locks.hoodOpen : null;

      const serviceJson = item.service ? JSON.stringify(item.service) : null;
      const faultsCount = typeof item.faults?.count === "number" ? item.faults.count : null;

      const tripKm = typeof item.trip?.km === "number" ? item.trip.km : null;
      const tripMin = typeof item.trip?.minutes === "number" ? Math.round(item.trip.minutes) : null;
      const tripElec = typeof item.trip?.electricKm === "number" ? item.trip.electricKm : null;
      const tripKwh = typeof item.trip?.kwh === "number" ? item.trip.kwh : null;
      const tripFuel = typeof item.trip?.fuelL === "number" ? item.trip.fuelL : null;

      await prisma.vehicleState.create({
        data: {
          id: stateId,
          v: typeof item.v === "number" ? item.v : 1,
          at: validDate,
          event: String(item.event || "unknown"),
          demo: Boolean(item.demo),
          odometerKm: odo,
          batterySocPct: soc,
          batteryRangeKm: bRange,
          batteryCharging: charging,
          batterySohPct: soh,
          battery12v: v12,
          fuelLitres: fLitres,
          fuelRangeKm: fRange,
          rangeTotalKm: rTotal,
          latitude: lat,
          longitude: lon,
          headingDeg: heading,
          accuracyM: acc,
          locked,
          doorsOpen,
          windowsOpen,
          trunkOpen,
          hoodOpen,
          serviceJson,
          faultsCount,
          tripKm,
          tripMinutes: tripMin,
          tripElectricKm: tripElec,
          tripKwh,
          tripFuelL: tripFuel,
          rawJson: JSON.stringify(item),
        },
      });

      insertedCount++;
    }

    if (maxOdometer > 0) {
      try {
        const profile = await prisma.vehicleProfile.findFirst();
        if (profile && maxOdometer > profile.currentOdometer) {
          await prisma.vehicleProfile.update({
            where: { id: profile.id },
            data: { currentOdometer: maxOdometer },
          });
        }
      } catch (err) {
        console.error("Eroare la actualizarea profilului odometrului:", err);
      }
    }

    // Regula de curățare coordonate GPS mai vechi de 30 de zile (păstrând km și statisticile)
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    try {
      await prisma.vehicleState.updateMany({
        where: {
          at: { lt: thirtyDaysAgo },
          OR: [{ latitude: { not: null } }, { longitude: { not: null } }],
        },
        data: {
          latitude: null,
          longitude: null,
          headingDeg: null,
          accuracyM: null,
        },
      });
      const oldWithPath = await prisma.vehicleState.findMany({
        where: {
          at: { lt: thirtyDaysAgo },
          rawJson: { contains: '"path":[' },
        },
        select: { id: true, rawJson: true },
        take: 100,
      });
      for (const row of oldWithPath) {
        try {
          const parsed = JSON.parse(row.rawJson);
          if (parsed?.trip) {
            delete parsed.trip.path;
            parsed.trip.from = null;
            parsed.trip.to = null;
          }
          parsed.position = null;
          await prisma.vehicleState.update({
            where: { id: row.id },
            data: { rawJson: JSON.stringify(parsed) },
          });
        } catch {}
      }
    } catch (e) {
      // Ignoră eroare non-critică de curățare
    }

    // Regula A3: curățare automată parkUpdate-uri intermediare de uși mai vechi de 7 zile
    // (nu atinge nicio cursă, nicio încărcare, niciun km și nici parcările reale cu reason: "off")
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    try {
      await prisma.vehicleState.deleteMany({
        where: {
          event: "park",
          tripKm: null,
          at: { lt: sevenDaysAgo },
          rawJson: { contains: '"parkUpdate":' },
        },
      });
    } catch (e) {
      // Ignoră eroare non-critică de curățare
    }

    const carCmds = readCarCommands();

    return NextResponse.json({
      ok: true,
      stored: items.length,
      inserted: insertedCount,
      wantLogs: carCmds.wantLogs,
      ...(carCmds.wantLogs ? { logLines: carCmds.wantLogsLines } : {}),
    });
  } catch (error: any) {
    console.error("Eroare la procesarea stării mașinii:", error);
    return NextResponse.json(
      { ok: false, error: error.message || "Internal server error" },
      { status: 500 }
    );
  }
}

const GEO_FILE = `${getDataDir()}/geocache.json`;
const COST_SNAPSHOT_FILE = `${getDataDir()}/cost-snapshot.json`;

function writeCostSnapshot(v: Record<string, unknown>): void {
  try {
    const tmp = `${COST_SNAPSHOT_FILE}.${process.pid}.tmp`;
    fsMod.writeFileSync(tmp, JSON.stringify(v));
    fsMod.renameSync(tmp, COST_SNAPSHOT_FILE);
  } catch (e) {
    console.warn("cost snapshot:", e);
  }
}
const BATTERY_NET_KWH = 21.6;
const PETROL_EST_L_PER_100KM = 14.5; // Consum urban mediu B58 pe benzină pură

/**
 * Cât de lungă poate fi o oprire ca să rămână ACELAȘI drum.
 * Cu cât cursa e mai lungă, cu atât o pauză mai mare e normală (cafea, alimentare).
 */
function maxStopMinutesForKm(km: number): number {
  if (km >= 100) return 30;
  if (km >= 40) return 20;
  if (km >= 10) return 15;
  return 10;
}

function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fsMod.readFileSync(file, "utf-8")) as T;
  } catch {
    return fallback;
  }
}

let geoCache: Record<string, string> | null = null;
let geoLookupsThisRequest = 0;

async function placeName(
  p: { lat: number; lon: number } | null | undefined,
  savedPlaces: SavedPlace[],
  allowRemoteLookup = true
): Promise<string | null> {
  if (!p || typeof p.lat !== "number" || typeof p.lon !== "number") return null;
  const matched = matchSavedPlace(p, savedPlaces);
  if (matched) return matched.name;
  if (!geoCache) geoCache = readJson<Record<string, string>>(GEO_FILE, {});
  const key = `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`;
  if (geoCache[key]) return geoCache[key];
  if (!allowRemoteLookup || geoLookupsThisRequest >= 4) return null;
  geoLookupsThisRequest++;
  const addr = await getAddressFromCoords(p.lat, p.lon);
  if (addr && !/^\d+\.\d+, \d+\.\d+$/.test(addr)) {
    geoCache[key] = addr;
    try {
      fsMod.writeFileSync(GEO_FILE, JSON.stringify(geoCache));
    } catch {}
    return addr;
  }
  return null;
}

function parseRaw(s: { rawJson: string }): any {
  try {
    return JSON.parse(s.rawJson);
  } catch {
    return {};
  }
}

export async function GET(req: NextRequest) {
  try {
    if (process.env.DEMO_MODE === "true") {
      const settings = await getLiveSettings(false);
      const savedPlaces = readPlacesSync();
      return NextResponse.json(buildDemoCarState(settings, savedPlaces));
    }
    geoLookupsThisRequest = 0;
    allowCountryLookups(4);
    euBulletin(); // refreshes the EU petrol prices in the background when they are older than 3 days
    const settings = await getLiveSettings(false);
    const savedPlaces = readPlacesSync();
    const livePowerCostMdl = settings.powerCostMdl;
    const homeTariff = getHomePowerPrice(livePowerCostMdl, savedPlaces);
    const homePowerCostMdl = homeTariff.priceMdl;
    const liveFuelCostMdl = settings.fuelCostMdl;

    const rows = await prisma.vehicleState.findMany({
      where: { demo: false },
      orderBy: { at: "asc" },
      take: 5000,
    });
    const all = rows.length ? rows : await prisma.vehicleState.findMany({ orderBy: { at: "asc" }, take: 5000 });
    const states = all.map((s) => ({ ...s, raw: parseRaw(s) }));
    const latest = states.length ? states[states.length - 1] : null;
    const now = Date.now();

    // ---------- valori „ultima cunoscută” ----------
    const lastWith = (pred: (s: (typeof states)[number]) => boolean) => {
      for (let i = states.length - 1; i >= 0; i--) if (pred(states[i])) return states[i];
      return null;
    };
    const sLock = lastWith((s) => typeof s.locked === "boolean");
    const sLocks = lastWith((s) => s.raw?.locks && typeof s.raw.locks === "object");
    const sSoc = lastWith((s) => s.batterySocPct != null);
    const sRange = lastWith((s) => s.batteryRangeKm != null);
    const sFuel = lastWith((s) => s.fuelLitres != null);
    const sOdo = lastWith((s) => s.odometerKm != null);
    const sOut = lastWith((s) => typeof s.raw?.outsideC === "number");
    const sTyres = lastWith((s) => s.raw?.tyresBar && typeof s.raw.tyresBar.fl === "number");
    const sHv = lastWith((s) => typeof s.raw?.battery?.voltageV === "number");
    const s12 = lastWith((s) => typeof s.raw?.battery?.charge12Pct === "number" || s.battery12v != null);
    const sService = lastWith((s) => Array.isArray(s.raw?.service));
    const sHealth = lastWith((s) => s.raw?.health);
    const sPos = lastWith((s) => s.latitude != null && s.longitude != null);

    // ---------- încărcări (o sesiune cap-coadă, cu procent final real + încărcări silențioase) ----------
    type Sess = {
      first: any;
      last: any;
      socStart: number | null;
      socEnd: number | null;
      endState: any | null;
      explicitEnd: boolean;
      wakeOnlyEnd: boolean;
      closed: boolean;
      inferred?: boolean;
      maxKw: number | null;
      odo: number | null;
      pos: { lat: number; lon: number } | null;
    };
    const sessions: Sess[] = [];
    let cur: Sess | null = null;
    let lastParked: {
      state: any;
      soc: number;
      odo: number | null;
      pos: { lat: number; lon: number } | null;
      atMs: number;
    } | null = null;
    let droveSinceParked = false;

    for (const s of states) {
      const sMs = new Date(s.at).getTime();
      const chargePhase = s.event === "charge" ? (s.raw?.charge?.phase ?? null) : null;
      const batChargeState = s.raw?.battery?.chargeState ?? null;
      const isChargeEnd =
        chargePhase === "end" || batChargeState === "finished" || batChargeState === "error";
      const isChargeSignal =
        !isChargeEnd &&
        (s.batteryCharging === true ||
          chargePhase === "start" ||
          chargePhase === "progress" ||
          batChargeState === "starting" ||
          batChargeState === "charging");

      const moved = cur != null && s.odometerKm != null && cur.odo != null && s.odometerKm > cur.odo + 1;
      const driving = s.event === "drive" || (typeof s.raw?.trip?.km === "number" && s.raw.trip.km >= 0.2);

      if (cur && (moved || driving)) {
        const dtFromLastHours = (sMs - new Date(cur.last.at).getTime()) / 3600000;
        const postSoc =
          typeof s.raw?.trip?.socStartPct === "number"
            ? s.raw.trip.socStartPct
            : s.batterySocPct;
        // O încărcare peste noapte (16:30 → 08:00 = 15.5 h) sau de weekend în garaj (până la 96 h fără mișcarea odometrului)
        if (dtFromLastHours <= 96 && postSoc != null && (cur.socEnd == null || postSoc > cur.socEnd)) {
          cur.socEnd = postSoc;
          if (!cur.endState && !cur.explicitEnd) {
            cur.endState = s;
            cur.wakeOnlyEnd = dtFromLastHours > 4;
          }
        }
        cur.closed = true;
        sessions.push(cur);
        cur = null;
      }

      // Detecție încărcare silențioasă: cablul a fost cuplat după ce head-unit-ul a adormit (niciun event "charge" în coadă),
      // iar la trezirea următoare în același loc (odometru neschimbat, fără cursă între timp) bateria a crescut cu >= 5%.
      if (!cur && !isChargeSignal && lastParked && !droveSinceParked) {
        const candSoc =
          typeof s.raw?.trip?.socStartPct === "number"
            ? s.raw.trip.socStartPct
            : s.batterySocPct;
        const dtH = (sMs - lastParked.atMs) / 3600000;
        const sameOdo =
          lastParked.odo == null || s.odometerKm == null || Math.abs(s.odometerKm - lastParked.odo) <= 1;
        if (candSoc != null && candSoc - lastParked.soc >= 5 && sameOdo && dtH >= 0.08 && dtH <= 96) {
          sessions.push({
            first: lastParked.state,
            last: lastParked.state,
            socStart: lastParked.soc,
            socEnd: candSoc,
            endState: s,
            explicitEnd: false,
            wakeOnlyEnd: dtH > 4,
            closed: true,
            inferred: true,
            maxKw: null,
            odo: lastParked.odo ?? s.odometerKm ?? null,
            pos:
              lastParked.pos ||
              (s.latitude != null && s.longitude != null ? { lat: s.latitude, lon: s.longitude } : null),
          });
          lastParked = {
            state: s,
            soc: candSoc,
            odo: s.odometerKm ?? lastParked.odo,
            pos:
              s.latitude != null && s.longitude != null
                ? { lat: s.latitude, lon: s.longitude }
                : lastParked.pos,
            atMs: sMs,
          };
        }
      }

      if (isChargeSignal) {
        const recentParkSoc =
          lastParked && sMs - lastParked.atMs <= 3600000 ? lastParked.soc : null;
        const socStartCand = s.raw?.charge?.socStartPct ?? s.batterySocPct ?? recentParkSoc;
        if (cur && (cur.explicitEnd || sMs - new Date(cur.last.at).getTime() > 14 * 3600000)) {
          cur.closed = true;
          sessions.push(cur);
          cur = null;
        }
        if (!cur) {
          cur = {
            first: s,
            last: s,
            socStart: socStartCand ?? null,
            socEnd: s.batterySocPct ?? socStartCand ?? null,
            endState: null,
            explicitEnd: false,
            wakeOnlyEnd: false,
            closed: false,
            maxKw: null,
            odo: s.odometerKm ?? lastParked?.odo ?? null,
            pos:
              s.latitude != null && s.longitude != null
                ? { lat: s.latitude, lon: s.longitude }
                : (lastParked && sMs - lastParked.atMs <= 3600000 ? lastParked.pos : null),
          };
        }
        cur.last = s;
        if (s.batteryCharging === true && !cur.explicitEnd) {
          cur.endState = null;
          cur.wakeOnlyEnd = false;
        }
        if (s.batterySocPct != null) {
          if (cur.socStart == null || s.batterySocPct < cur.socStart) cur.socStart = s.batterySocPct;
          if (cur.socEnd == null || s.batterySocPct > cur.socEnd) cur.socEnd = s.batterySocPct;
        }
        if (socStartCand != null && (cur.socStart == null || socStartCand < cur.socStart)) {
          cur.socStart = socStartCand;
        }
        const kw = s.raw?.charge?.powerKw ?? s.raw?.battery?.chargePowerKw;
        if (typeof kw === "number" && (cur.maxKw == null || kw > cur.maxKw)) cur.maxKw = kw;
        if (s.latitude != null && s.longitude != null) cur.pos = { lat: s.latitude, lon: s.longitude };
        if (s.odometerKm != null) cur.odo = s.odometerKm;
      } else if (cur && isChargeEnd) {
        if (!cur.explicitEnd) {
          cur.endState = s;
          cur.explicitEnd = true;
          cur.wakeOnlyEnd = false;
        }
        if (s.batterySocPct != null && (cur.socEnd == null || s.batterySocPct > cur.socEnd)) {
          cur.socEnd = s.batterySocPct;
        }
      } else if (cur && s.batteryCharging === false) {
        const dtHours = (sMs - new Date(cur.last.at).getTime()) / 3600000;
        const dtFromFirstMin = (sMs - new Date(cur.first.at).getTime()) / 60000;
        if (dtHours <= 96) {
          if (s.batterySocPct != null && (cur.socEnd == null || s.batterySocPct > cur.socEnd)) {
            cur.socEnd = s.batterySocPct;
            if (!cur.explicitEnd) {
              cur.endState = s;
              cur.wakeOnlyEnd = dtHours > 4;
            }
          } else if (!cur.endState && !cur.explicitEnd && dtFromFirstMin > 5) {
            // Ignorăm parkUpdate-urile de uși / încuiere din primele 5 minute după cuplarea cablului
            cur.endState = s;
          }
        }
      }

      if (driving) {
        droveSinceParked = true;
      } else if (s.batterySocPct != null) {
        lastParked = {
          state: s,
          soc: s.batterySocPct,
          odo: s.odometerKm ?? lastParked?.odo ?? null,
          pos:
            s.latitude != null && s.longitude != null
              ? { lat: s.latitude, lon: s.longitude }
              : lastParked?.pos ?? null,
          atMs: sMs,
        };
        droveSinceParked = false;
      }
    }
    const openChargeSess = cur && !cur.closed && !cur.explicitEnd ? cur : null;
    if (cur) sessions.push(cur);

    // ---------- starea mașinii ----------
    let status: "drive" | "charging" | "park" = "park";
    if (latest) {
      const ageMin = (now - new Date(latest.at).getTime()) / 60000;
      if (latest.event === "drive" && ageMin <= 10) status = "drive";
      else if (latest.batteryCharging === true && ageMin <= 240) status = "charging";
      else if (
        openChargeSess &&
        (now - new Date(openChargeSess.last.at).getTime()) / 60000 <= 240
      ) {
        status = "charging";
      }
    }

    const locksRaw = sLocks?.raw?.locks || {};
    const doors: string[] = Array.isArray(locksRaw.doorsOpen) ? locksRaw.doorsOpen : [];
    const windows: string[] = Array.isArray(locksRaw.windowsOpen) ? locksRaw.windowsOpen : [];
    const alerts: string[] = [];
    if (status !== "drive") {
      if (doors.length) alerts.push("door_open");
      if (locksRaw.trunkOpen === true) alerts.push("trunk_open");
      if (locksRaw.hoodOpen === true) alerts.push("hood_open");
      if (windows.length) alerts.push("window_open");
      if (locksRaw.sunroofOpen === true) alerts.push("sunroof_open");
    }
    for (const a of Array.isArray(latest?.raw?.alerts) ? latest!.raw.alerts : []) {
      if (typeof a === "string" && !alerts.includes(a) && !/_open$/.test(a)) alerts.push(a);
    }

    // ---------- poziție ----------
    let position: any = null;
    if (sPos) {
      position = {
        latitude: sPos.latitude,
        longitude: sPos.longitude,
        headingDeg: sPos.headingDeg,
        at: sPos.at.toISOString(),
        address: (await placeName({ lat: sPos.latitude!, lon: sPos.longitude! }, savedPlaces)) || null,
      };
    }

    const keptSessions = sessions.filter((se) => {
      if (se.socStart == null && se.socEnd == null) return false;
      if (se === openChargeSess && status === "charging") return true;
      if (se.socStart != null && se.socEnd != null && se.socEnd <= se.socStart + 0.4) return false;
      return true;
    });
    // One session per starting state: the overnight 96 h window could build the same charge twice from the
    // same first state (same id, one shorter) -> listed twice and counted twice in the totals. Keep the longest.
    const longestByStart = new Map<string, { se: (typeof keptSessions)[number]; endMs: number }>();
    for (const se of keptSessions) {
      const endMs = new Date((se.endState || se.last).at).getTime();
      const b = longestByStart.get(se.first.id);
      if (!b || endMs > b.endMs || (se === openChargeSess && status === "charging")) longestByStart.set(se.first.id, { se, endMs });
    }
    const validSessions = keptSessions.filter((se) => longestByStart.get(se.first.id)!.se === se);

    // ---------- prețul fiecărei încărcări, după loc ----------
    // introdus de mână > loc gratuit (birou) > plata de la stație (cheltuială EV_CHARGING, ZenMoney „Electro Charger”)
    // > loc salvat (acasă, tarif ANRE din ziua aceea) > în afara Moldovei (stație publică, preț pe țară) > tarif ANRE
    type ChargePrice = {
      priceKwh: number;
      source: "manual" | "free" | "expense" | "home" | "away" | "anre";
      note: string;
      country: string | null;
      priceOriginal: number | null;
      currency: string | null;
    };
    const chargeOverrides = readChargeOverrides();
    const chargePrices = new Map<string, ChargePrice>();
    // plățile de la stații, legate de încărcările din afara locurilor salvate (acasă / birou nu au plăți de stație)
    const chargeExpenses = await prisma.expense.findMany({
      where: { category: "EV_CHARGING" },
      orderBy: { date: "desc" },
      take: 300,
      select: { id: true, date: true, amountOriginal: true, currencyOriginal: true },
    });
    const chargePayments: ChargePayment[] = [];
    for (const e of chargeExpenses) {
      const d = new Date(e.date);
      const atMs = d.getTime();
      if (!Number.isFinite(atMs) || !(e.amountOriginal > 0)) continue;
      const cur = e.currencyOriginal || "MDL";
      chargePayments.push({
        id: e.id,
        // doar ziua (Zen): miezul zilei
        atMs: d.getUTCHours() === 0 && d.getUTCMinutes() === 0 ? atMs + 12 * 3600000 : atMs,
        amountMdl: e.amountOriginal * (await getMdlPerUnit(cur)),
        amountOriginal: e.amountOriginal,
        currency: cur,
      });
    }
    const paidCharges = matchChargePayments(
      validSessions
        .filter((se) => !matchSavedPlace(se.pos, savedPlaces))
        .map((se) => {
          const endRef = se.endState || se.last;
          return {
            id: se.first.id as string,
            startMs: new Date(se.first.raw?.charge?.startAt || se.first.at).getTime(),
            endMs: new Date(endRef.at).getTime(),
            kwh:
              se.socStart != null && se.socEnd != null && se.socEnd > se.socStart
                ? ((se.socEnd - se.socStart) / 100) * BATTERY_NET_KWH
                : null,
          };
        }),
      chargePayments
    );
    for (const se of validSessions.slice().reverse()) {
      const id = se.first.id as string;
      const startMs = new Date(se.first.raw?.charge?.startAt || se.first.at).getTime();
      const day = new Date(startMs).toISOString().slice(0, 10);
      const anreThen = priceOn("power", day) ?? livePowerCostMdl;
      const ov = chargeOverrides[id];
      const place = matchSavedPlace(se.pos, savedPlaces);
      let cp: ChargePrice;
      if (ov) {
        cp = { priceKwh: ov.priceMdl, source: "manual", note: "preț introdus", country: null, priceOriginal: ov.price, currency: ov.currency };
      } else if (place?.freeCharging) {
        cp = { priceKwh: 0, source: "free", note: place.name, country: "md", priceOriginal: null, currency: null };
      } else if (paidCharges.has(id)) {
        const m = paidCharges.get(id)!;
        cp = {
          priceKwh: m.priceKwhMdl,
          source: "expense",
          note: `plată ${Math.round(m.amountOriginal * 100) / 100} ${m.currency}`,
          country: null,
          priceOriginal: m.priceOriginal,
          currency: m.currency,
        };
      } else if (place) {
        const vatPct = typeof place.vatPct === "number" && place.vatPct > 0 ? place.vatPct : 0;
        cp = {
          priceKwh: applyVat(anreThen, vatPct),
          source: "home",
          note: vatPct > 0 ? `tarif ANRE + ${vatPct}% TVA` : "tarif ANRE",
          country: "md",
          priceOriginal: null,
          currency: "MDL",
        };
      } else {
        const cc = await countryAt(se.pos);
        if (cc && cc !== "md") {
          const a = await awayKwhPrice(cc);
          cp = { priceKwh: a.priceMdl, source: "away", note: a.note, country: cc, priceOriginal: a.priceOriginal, currency: a.currency };
        } else {
          cp = { priceKwh: anreThen, source: "anre", note: "tarif ANRE", country: cc, priceOriginal: null, currency: "MDL" };
        }
      }
      chargePrices.set(id, cp);
    }

    const chargingSessions = [] as any[];
    const lastSess = validSessions.length ? validSessions[validSessions.length - 1] : null;
    for (const se of validSessions.slice().reverse().slice(0, 150)) {
      const startAt = new Date(se.first.raw?.charge?.startAt || se.first.at);
      const isCurrentlyCharging = se === lastSess && status === "charging";
      const endRef = se.endState || se.last;
      const endAt = new Date(endRef.at);
      const socStart = se.socStart;
      const socEnd = se.socEnd;
      const minutes = Math.max(1, Math.round((endAt.getTime() - startAt.getTime()) / 60000));
      const kwh =
        socStart != null && socEnd != null && socEnd > socStart
          ? ((socEnd - socStart) / 100) * BATTERY_NET_KWH
          : null;
      const avgKwRaw = kwh != null && minutes >= 3 && !se.wakeOnlyEnd ? kwh / (minutes / 60) : null;
      const avgKw = avgKwRaw != null && avgKwRaw >= 1.1 && avgKwRaw <= 15 ? Math.round(avgKwRaw * 10) / 10 : null;

      const cp = chargePrices.get(se.first.id)!;
      const freeAtPlace = cp.source === "free";
      const priceKwh = cp.priceKwh;
      const costMdl = kwh != null ? Math.round(kwh * priceKwh * 10) / 10 : null;
      const savedVsAnreMdl = freeAtPlace && kwh != null ? Math.round(kwh * homePowerCostMdl * 10) / 10 : 0;

      chargingSessions.push({
        id: se.first.id,
        startAt: startAt.toISOString(),
        endAt: endAt.toISOString(),
        ongoing: isCurrentlyCharging,
        minutes,
        socStartPct: socStart,
        socEndPct: socEnd,
        kwh: kwh != null ? Math.round(kwh * 10) / 10 : null,
        costMdl,
        savedVsAnreMdl,
        priceKwh,
        priceSource: cp.source,
        priceNote: cp.note,
        priceOriginal: cp.priceOriginal,
        priceCurrency: cp.currency,
        country: cp.country,
        freeAtWork: freeAtPlace,
        maxKw: se.maxKw,
        avgKw,
        rangeStartKm: se.first.batteryRangeKm ?? null,
        rangeEndKm: endRef.batteryRangeKm ?? null,
        tempStartC: typeof se.first.raw?.battery?.tempC === "number" ? se.first.raw.battery.tempC : null,
        tempEndC: typeof endRef.raw?.battery?.tempC === "number" ? endRef.raw.battery.tempC : null,
        voltageEndV: typeof endRef.raw?.battery?.voltageV === "number" ? endRef.raw.battery.voltageV : null,
        outsideC: typeof endRef.raw?.outsideC === "number"
          ? endRef.raw.outsideC
          : typeof se.first.raw?.outsideC === "number"
          ? se.first.raw.outsideC
          : null,
        odometerKm: se.odo ?? null,
        pos: se.pos,
        place: await placeName(se.pos, savedPlaces, chargingSessions.length < 15),
      });
    }

    // ---------- călătorii deduplicate + lipirea falselor opriri de semafor ----------
    const rawTrips: (typeof states)[number][] = [];
    for (const s of states) {
      const t = s.raw?.trip;
      if (!t || typeof t.km !== "number" || t.km < 0.1) continue;
      const last = rawTrips.length ? rawTrips[rawTrips.length - 1] : null;
      const lastT = last?.raw?.trip;

      let sameTrip = false;
      if (last && lastT) {
        if (t.startAt && lastT.startAt) {
          sameTrip = t.startAt === lastT.startAt;
        } else if (!t.startAt && !lastT.startAt) {
          const dtMin = (new Date(s.at).getTime() - new Date(last.at).getTime()) / 60000;
          sameTrip = last.event === "drive" && dtMin >= 0 && dtMin <= 25 && t.km >= (lastT.km || 0);
        }
      }

      if (sameTrip) {
        if (s.event === "park" || last!.event !== "park") {
          rawTrips[rawTrips.length - 1] = s;
        }
      } else {
        rawTrips.push(s);
      }
    }

    const hadRealStopBetween = (endMs: number, nextStartMs: number): boolean => {
      for (const s of states) {
        const ms = new Date(s.at).getTime();
        if (ms < endMs - 2000 || ms > nextStartMs + 2000) continue;
        if (s.raw?.reason === "off" || s.raw?.reason === "P") return true;
        if (s.locked === true) return true;
        const dOpen = s.raw?.locks?.doorsOpen;
        if (Array.isArray(dOpen) && dOpen.includes("driverFront")) return true;
      }
      return false;
    };

    type TripStop = {
      startAt: string;
      endAt: string;
      minutes: number;
      socStartPct: number | null;
      socEndPct: number | null;
    };

    type TripLeg = {
      startAt: string;
      endAt: string;
      km: number;
      minutes: number;
    };

    type MergedTrip = {
      id: string;
      event: string;
      startAt: string;
      endAt: string;
      startMs: number;
      endMs: number;
      km: number;
      minutes: number;
      electricKm: number | null;
      kwh: number | null;
      fuelL: number | null;
      avgKmh: number | null;
      maxKmh: number | null;
      socStartPct: number | null;
      socEndPct: number | null;
      from: { lat: number; lon: number } | null;
      to: { lat: number; lon: number } | null;
      odometerKm: number | null;
      outsideC: number | null;
      reason: string | null;
      mergedCount: number;
      stops: TripStop[];
      segments: TripLeg[];
      manualMergeId?: string | null;
    };

    // kWh consumați pe un segment: valoarea raportată de mașină, altfel din căderea de SOC.
    // O creștere de SOC (motorul încarcă bateria) nu e consum — rămâne 0.
    const legKwh = (s: MergedTrip): number => {
      if (s.kwh != null && s.kwh > 0) return s.kwh;
      if (s.socStartPct != null && s.socEndPct != null && s.socStartPct > s.socEndPct) {
        return ((s.socStartPct - s.socEndPct) / 100) * BATTERY_NET_KWH;
      }
      return 0;
    };

    const nearestCoord = (
      targetMs: number,
      dir: -1 | 1,
      maxDiffMs = 2 * 3600_000
    ): { lat: number; lon: number } | null => {
      let best: { lat: number; lon: number } | null = null;
      let bestDiff = maxDiffMs;
      for (const st of states) {
        if (st.latitude == null || st.longitude == null) continue;
        const ms = new Date(st.at).getTime();
        const diff = dir === -1 ? targetMs - ms : ms - targetMs;
        if (diff >= -5000 && diff <= bestDiff) {
          bestDiff = diff;
          best = { lat: st.latitude, lon: st.longitude };
        }
      }
      return best;
    };

    const mergedTrips: MergedTrip[] = [];
    for (const s of rawTrips) {
      const t = s.raw.trip;
      const endMs = new Date(s.at).getTime();
      const startAt = t.startAt || new Date(endMs - (t.minutes || 0) * 60000).toISOString();
      const startMs = new Date(startAt).getTime();
      const wallMin =
        t.startAt && endMs > startMs && endMs - startMs <= 6 * 3600000
          ? Math.max(1, Math.round((endMs - startMs) / 60000))
          : (t.minutes ?? Math.max(0, Math.round((endMs - startMs) / 60000)));
      const segKm = Math.round((t.km || 0) * 10) / 10;

      const seg: MergedTrip = {
        id: s.id,
        event: s.event,
        startAt,
        endAt: s.at.toISOString(),
        startMs,
        endMs,
        km: segKm,
        minutes: wallMin,
        electricKm: typeof t.electricKm === "number" ? t.electricKm : null,
        kwh: typeof t.kwh === "number" ? t.kwh : null,
        fuelL: typeof t.fuelL === "number" && t.fuelL > 0 ? t.fuelL : null,
        avgKmh: wallMin > 0 && segKm > 0 ? Math.round(segKm / (wallMin / 60)) : (typeof t.avgKmh === "number" ? t.avgKmh : null),
        maxKmh: typeof t.maxKmh === "number" ? t.maxKmh : null,
        socStartPct: typeof t.socStartPct === "number" ? t.socStartPct : null,
        socEndPct: typeof t.socEndPct === "number" ? t.socEndPct : null,
        from: t.from || nearestCoord(startMs, -1),
        to:
          t.to ||
          (now - endMs >= 15 * 60000 || states[states.length - 1]?.id !== s.id
            ? nearestCoord(endMs, 1)
            : null),
        odometerKm: s.odometerKm ?? null,
        outsideC: typeof s.raw?.outsideC === "number" ? s.raw.outsideC : null,
        reason: s.raw?.reason || null,
        mergedCount: 1,
        stops: [],
        segments: [
          {
            startAt,
            endAt: s.at.toISOString(),
            km: segKm,
            minutes: wallMin,
          },
        ],
        manualMergeId: null,
      };

      const prev = mergedTrips.length ? mergedTrips[mergedTrips.length - 1] : null;
      const gapMin = prev ? (seg.startMs - prev.endMs) / 60000 : Infinity;

      // 1) „semafor": aceeași cursă, fără oprire reală
      const isTrafficSplit =
        prev != null &&
        gapMin >= -1 &&
        gapMin <= 4 &&
        prev.reason !== "off" &&
        prev.reason !== "P" &&
        !hadRealStopBetween(prev.endMs, seg.startMs);

      // 2) „oprire scurtă": oprire reală, dar sub pragul dictat de distanța cursei
      const stopLimitMin = prev ? maxStopMinutesForKm(prev.km) : 0;
      const isShortStop =
        prev != null &&
        !isTrafficSplit &&
        gapMin >= 0 &&
        gapMin <= stopLimitMin &&
        prev.mergedCount < 8 &&
        (prev.event === "park" ||
          prev.event === "off" ||
          prev.event === "drive" ||
          prev.reason === "P" ||
          prev.reason === "off");

      if ((isTrafficSplit || isShortStop) && prev) {
        if (isShortStop) {
          prev.stops.push({
            startAt: prev.endAt,
            endAt: seg.startAt,
            minutes: Math.max(0, Math.round(gapMin)),
            socStartPct: prev.socEndPct,
            socEndPct: seg.socStartPct,
          });
        }
        prev.id = seg.id;
        prev.event = seg.event;
        prev.endAt = seg.endAt;
        prev.endMs = seg.endMs;
        prev.km = Math.round((prev.km + seg.km) * 10) / 10;
        if (isTrafficSplit && prev.segments.length > 0) {
          // Semafor (fără oprire reală): extindem segmentul curent în loc să afișăm două segmente false
          const lastLeg = prev.segments[prev.segments.length - 1];
          const legStartMs = new Date(lastLeg.startAt).getTime();
          const newLegMin = Math.max(1, Math.round((seg.endMs - legStartMs) / 60000));
          prev.minutes = Math.max(1, prev.minutes - lastLeg.minutes + newLegMin);
          lastLeg.endAt = seg.endAt;
          lastLeg.km = Math.round((lastLeg.km + seg.km) * 10) / 10;
          lastLeg.minutes = newLegMin;
        } else {
          // Oprire scurtă reală: timpul de mers pe segmente se însumează, pauza rămâne în stops
          prev.minutes = prev.minutes + seg.minutes;
          prev.mergedCount += 1;
          prev.segments.push(...seg.segments);
        }
        if (prev.electricKm != null || seg.electricKm != null) {
          prev.electricKm = Math.round(((prev.electricKm || 0) + (seg.electricKm || 0)) * 10) / 10;
        }
        if (prev.fuelL != null || seg.fuelL != null) {
          prev.fuelL = Math.round(((prev.fuelL || 0) + (seg.fuelL || 0)) * 10) / 10;
        }
        // energia se însumează pe segmente (înainte de actualizarea socEndPct, altfel legKwh(prev) ar dubla căderea de SOC)
        prev.kwh = Math.round((legKwh(prev) + legKwh(seg)) * 10) / 10;
        if (seg.socEndPct != null) prev.socEndPct = seg.socEndPct;
        if (seg.maxKmh != null) {
          prev.maxKmh = prev.maxKmh != null ? Math.max(prev.maxKmh, seg.maxKmh) : seg.maxKmh;
        }
        prev.avgKmh = prev.minutes > 0 ? Math.round(prev.km / (prev.minutes / 60)) : prev.avgKmh;
        if (seg.to) prev.to = seg.to;
        if (!prev.from && seg.from) prev.from = seg.from;
        if (seg.odometerKm != null) prev.odometerKm = seg.odometerKm;
        if (seg.outsideC != null) prev.outsideC = seg.outsideC;
        prev.reason = seg.reason;
      } else {
        mergedTrips.push(seg);
      }
    }

    const sortedTrips = mergedTrips.sort((a, b) => b.endMs - a.endMs);

    // ---------- Uniri MANUALE („Unește cu cursa anterioară") ----------
    // Se aplică după unirile automate: dacă ai unit manual două drumuri, rămân unite
    // și după refresh, iar km / litri / kWh / costurile se însumează la fel.
    const manualMerges = await prisma.tripMerge.findMany({ orderBy: { startMs: "asc" } });
    for (const m of manualMerges) {
      const mStart = Number(m.startMs);
      const mEnd = Number(m.endMs);
      const idx: number[] = [];
      mergedTrips.forEach((t, i) => {
        if (t.startMs >= mStart - 90_000 && t.endMs <= mEnd + 90_000) idx.push(i);
      });
      if (idx.length < 2) continue;
      // unirea se face cronologic: pivotul e cea mai VECHE cursă din grup
      idx.sort((a, b) => mergedTrips[a].startMs - mergedTrips[b].startMs);

      const first = mergedTrips[idx[0]];
      const drop = new Set<number>();
      for (let k = 1; k < idx.length; k++) {
        const seg = mergedTrips[idx[k]];
        const gap = Math.max(0, Math.round((seg.startMs - first.endMs) / 60000));
        if (gap > 0) {
          first.stops.push({
            startAt: first.endAt,
            endAt: seg.startAt,
            minutes: gap,
            socStartPct: first.socEndPct,
            socEndPct: seg.socStartPct,
          });
        }
        first.endAt = seg.endAt;
        first.endMs = seg.endMs;
        first.km = Math.round((first.km + seg.km) * 10) / 10;
        first.minutes += seg.minutes;
        if (first.electricKm != null || seg.electricKm != null) {
          first.electricKm = Math.round(((first.electricKm || 0) + (seg.electricKm || 0)) * 10) / 10;
        }
        if (first.fuelL != null || seg.fuelL != null) {
          first.fuelL = Math.round(((first.fuelL || 0) + (seg.fuelL || 0)) * 10) / 10;
        }
        first.kwh = Math.round((legKwh(first) + legKwh(seg)) * 10) / 10;
        if (seg.socEndPct != null) first.socEndPct = seg.socEndPct;
        if (seg.maxKmh != null) {
          first.maxKmh = first.maxKmh != null ? Math.max(first.maxKmh, seg.maxKmh) : seg.maxKmh;
        }
        first.avgKmh = first.minutes > 0 ? Math.round(first.km / (first.minutes / 60)) : first.avgKmh;
        if (seg.to) first.to = seg.to;
        if (!first.from && seg.from) first.from = seg.from;
        if (seg.odometerKm != null) first.odometerKm = seg.odometerKm;
        if (seg.outsideC != null) first.outsideC = seg.outsideC;
        first.reason = seg.reason;
        first.mergedCount += seg.mergedCount;
        if (seg.stops.length) first.stops.push(...seg.stops);
        first.segments.push(...seg.segments);
        drop.add(idx[k]);
      }
      first.stops.sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());
      first.manualMergeId = m.id;
      if (drop.size) {
        for (let i = mergedTrips.length - 1; i >= 0; i--) if (drop.has(i)) mergedTrips.splice(i, 1);
      }
    }
    mergedTrips.sort((a, b) => b.endMs - a.endMs);

    // ---------- Prețul benzinei: media din rezervor ----------
    // Fiecare alimentare (văzută în nivelul rezervorului) amestecă litrii noi, la prețul lor, cu ce era în rezervor.
    // Prețul: bonul înregistrat la Cheltuieli (lei/L sau suma / litri) > estimare după țara alimentării
    // (ANRE în Moldova, buletinul petrolier UE în străinătate). O cursă plătește media din momentul în care a ars benzina.
    const fuelExpenses = await prisma.expense.findMany({
      where: { category: "FUEL" },
      orderBy: { date: "desc" },
      take: 200,
      select: {
        id: true,
        date: true,
        amountOriginal: true,
        currencyOriginal: true,
        fuelPriceMdl: true,
        fuelPriceOriginal: true,
        fuelCurrency: true,
        fuelLitres: true,
        vendor: true,
      },
    });
    const fills: FuelFill[] = [];
    for (const f of fuelExpenses) {
      const atMs = new Date(f.date).getTime();
      if (!Number.isFinite(atMs)) continue;
      const amountMdl =
        typeof f.amountOriginal === "number" && f.amountOriginal > 0
          ? f.amountOriginal * (await getMdlPerUnit(f.currencyOriginal || "MDL"))
          : null;
      fills.push({
        id: f.id,
        // a date without a time is noon of that day (the closest refuel that day wins)
        atMs: new Date(f.date).getUTCHours() === 0 && new Date(f.date).getUTCMinutes() === 0 ? atMs + 12 * 3600000 : atMs,
        litres: f.fuelLitres ?? null,
        priceMdl: f.fuelPriceMdl != null && f.fuelPriceMdl > 0 ? f.fuelPriceMdl : null,
        amountMdl,
        priceOriginal: f.fuelPriceOriginal ?? null,
        currency: f.fuelCurrency ?? f.currencyOriginal ?? null,
        vendor: f.vendor ?? null,
      });
    }
    const tankReadings: TankReading[] = states
      .filter((x) => x.fuelLitres != null)
      .map((x) => ({
        atMs: new Date(x.at).getTime(),
        litres: x.fuelLitres as number,
        event: x.event ?? null,
        pos: x.latitude != null && x.longitude != null ? { lat: x.latitude, lon: x.longitude } : null,
      }));
    const pricedRefuels: PricedRefuel[] = [];
    const usedFills = new Set<string>();
    const fuelOverrides = readFuelOverrides();
    // Where each refuel was: its own position, else the last one known before it (48 h), else the next one.
    // The country gives the expected price, which also tells two refuels of one day apart (matchFills).
    const posReadings = states
      .filter((x) => x.latitude != null && x.longitude != null)
      .map((x) => ({ atMs: new Date(x.at).getTime(), pos: { lat: x.latitude as number, lon: x.longitude as number } }));
    const POS_NEAR_MS = 48 * 3600 * 1000;
    const posNear = (atMs: number) => {
      let before: (typeof posReadings)[number] | null = null;
      let after: (typeof posReadings)[number] | null = null;
      for (const p of posReadings) {
        if (p.atMs <= atMs) before = p;
        else { after = p; break; }
      }
      if (before && atMs - before.atMs <= POS_NEAR_MS) return before.pos;
      if (after && after.atMs - atMs <= POS_NEAR_MS) return after.pos;
      return null;
    };
    const detected = detectRefuels(tankReadings);
    const refuelCountry: (string | null)[] = [];
    const refuelEstimate: Awaited<ReturnType<typeof petrolPriceFor>>[] = [];
    for (const rf of detected) {
      if (!rf.pos) rf.pos = posNear(rf.atMs);
      const cc = await countryAt(rf.pos);
      refuelCountry.push(cc);
      refuelEstimate.push(await petrolPriceFor(rf.atMs, cc, liveFuelCostMdl));
    }
    const matched = matchFills(detected, fills, refuelEstimate.map((e) => e.priceMdl));
    for (let k = 0; k < matched.length; k++) {
      const { refuel, fill } = matched[k];
      const cc = refuelCountry[k];
      const est = refuelEstimate[k];
      const fp = fill ? fillPrice(fill, refuel.addedL) : null;
      const manual = fuelOverrides[String(refuel.atMs)];
      if (fill && (manual || fp)) usedFills.add(fill.id);
      if (manual) {
        pricedRefuels.push({
          ...refuel,
          priceMdl: manual.priceMdl,
          source: "manual",
          country: cc,
          note: manual.currency !== "MDL" ? `preț introdus (${manual.price} ${manual.currency}/L)` : "preț introdus",
          fill: fill || null,
        });
      } else if (fill && fp) {
        pricedRefuels.push({
          ...refuel,
          priceMdl: fp.priceMdl,
          source: fp.source,
          country: cc,
          note: fp.source === "fill" ? "bon înregistrat" : "suma din Cheltuieli / litri",
          fill,
        });
      } else {
        pricedRefuels.push({
          ...refuel,
          priceMdl: est.priceMdl,
          source: est.source,
          country: est.country,
          note: est.note,
          fill: null,
          needsCheck: cc !== "md",
        });
      }
    }
    const firstReadingMs = tankReadings.length ? tankReadings[0].atMs : now;
    const tankPoints = runFuelTankLedger({
      readings: tankReadings,
      refuels: pricedRefuels,
      extraFills: fills.filter((f) => !usedFills.has(f.id) && f.priceMdl != null && f.atMs >= firstReadingMs),
      initialMdl: priceOn("petrol", new Date(firstReadingMs).toISOString().slice(0, 10)) ?? liveFuelCostMdl,
    });
    const tankNow = tankAt(tankPoints, now);

    // Battery Energy Ledger (stivă LIFO pe kWh): exact câți kWh ai încărcat gratis (birou)
    // merg gratis, iar kWh rămași încărcați acasă/plătit costă tarif ANRE (inclusiv curse mixte).
    // Energie pusă în baterie de motor (sau recuperare lungă) în timpul unei curse: plătită deja prin benzina cursei.
    // Pe o cursă unită din mai multe segmente, câștigul = creșterea netă de SoC + ce s-a consumat între timp.
    const engineEvents: LedgerEngineEvent[] = [];
    for (const t of mergedTrips) {
      if (t.socStartPct == null || t.socEndPct == null) continue;
      const net = ((t.socEndPct - t.socStartPct) / 100) * BATTERY_NET_KWH;
      const used = legKwh(t);
      const gained = net + used;
      if (gained >= Math.max(0.3, 0.05 * used)) engineEvents.push({ id: t.id, atMs: t.endMs, kwhAdded: Math.round(gained * 100) / 100 });
    }
    const engineKwhByTrip = new Map(engineEvents.map((e) => [e.id, e.kwhAdded]));

    const ledger = runBatteryEnergyLedger({
      batteryNetKwh: BATTERY_NET_KWH,
      defaultPaidPrice: homePowerCostMdl,
      charges: validSessions.map((se) => {
        const startMs = new Date(se.first.raw?.charge?.startAt || se.first.at).getTime();
        const kwhAdded =
          se.socStart != null && se.socEnd != null && se.socEnd > se.socStart
            ? ((se.socEnd - se.socStart) / 100) * BATTERY_NET_KWH
            : 0;
        const free = isFreeChargingLocation(se.pos, savedPlaces);
        return {
          id: se.first.id,
          atMs: startMs,
          socStartPct: se.socStart,
          socEndPct: se.socEnd,
          kwhAdded,
          free,
          priceKwh: chargePrices.get(se.first.id)?.priceKwh ?? (free ? 0 : homePowerCostMdl),
        };
      }),
      engines: engineEvents,
      trips: mergedTrips.map((t) => ({
        id: t.id,
        atMs: t.startMs,
        socStartPct: t.socStartPct,
        socEndPct: t.socEndPct,
        kwhUsed:
          t.kwh != null && t.kwh > 0
            ? t.kwh
            : t.socStartPct != null && t.socEndPct != null && t.socStartPct > t.socEndPct
            ? ((t.socStartPct - t.socEndPct) / 100) * BATTERY_NET_KWH
            : 0,
        electricKm: t.electricKm,
      })),
      currentSocPct: sSoc?.batterySocPct ?? null,
      currentElectricRangeKm: sRange?.batteryRangeKm ?? null,
    });

    const trips = [] as any[];
    for (const t of sortedTrips.slice(0, 300)) {
      const ongoing = t.event !== "park" && now - t.endMs < 15 * 60000;
      const allowRemoteGeo = trips.length < 15;

      const alloc = ledger.allocations.get(t.id);
      const kwhUsed = t.kwh;
      const fuelUsed = t.fuelL;
      const legs = t.segments.map((g) => ({ startMs: new Date(g.startAt).getTime(), km: g.km }));
      const fuelPriceMdl = Math.round(tripFuelPrice(tankPoints, legs, t.startMs) * 100) / 100;
      const lastRefuel = tankAt(tankPoints, t.endMs).refuel;
      const chargedAtWork = alloc ? alloc.chargedAtWork : false;
      const effectiveKwhPrice = alloc ? alloc.effectiveKwhPrice : homePowerCostMdl;
      const electricCostMdl =
        kwhUsed != null
          ? alloc && alloc.electricCostMdl != null
            ? alloc.electricCostMdl
            : Math.round(kwhUsed * effectiveKwhPrice * 10) / 10
          : null;
      let fuelCostMdl =
        fuelUsed != null ? Math.round(fuelUsed * fuelPriceMdl * 10) / 10 : null;
      let costEstimated = false;
      let estimatedFuelL: number | null = null;

      // Regula A4: Estimare cost pe curse scurte pe benzină când bateria e <= 3%
      // și rezervorul (raportat doar în litri întregi) nu a scăzut încă cu 1 L
      if (fuelUsed == null && t.km >= 0.1) {
        const nonElectricKm =
          t.electricKm != null ? Math.max(0, t.km - t.electricKm) : 0;
        const lowBatteryPetrol =
          t.socStartPct != null &&
          t.socStartPct <= 3 &&
          (kwhUsed == null || kwhUsed < 0.1);

        const petrolKm =
          nonElectricKm >= 0.2
            ? nonElectricKm
            : lowBatteryPetrol
            ? t.km
            : 0;

        if (petrolKm > 0) {
          estimatedFuelL = Math.round(((petrolKm / 100) * PETROL_EST_L_PER_100KM) * 100) / 100;
          fuelCostMdl = Math.round(estimatedFuelL * fuelPriceMdl * 10) / 10;
          costEstimated = true;
        }
      }

      const totalCostMdl =
        electricCostMdl != null || fuelCostMdl != null
          ? Math.round(((electricCostMdl || 0) + (fuelCostMdl || 0)) * 10) / 10
          : null;

      trips.push({
        id: t.id,
        startAt: t.startAt,
        endAt: t.endAt,
        ongoing,
        km: t.km,
        minutes: t.minutes,
        electricKm: t.electricKm,
        kwh: kwhUsed,
        fuelL: fuelUsed,
        estimatedFuelL,
        avgKmh: t.avgKmh,
        maxKmh: t.maxKmh,
        socStartPct: t.socStartPct,
        socEndPct: t.socEndPct,
        from: t.from,
        to: t.to,
        fromName: await placeName(t.from, savedPlaces, allowRemoteGeo),
        toName: await placeName(t.to, savedPlaces, allowRemoteGeo),
        odometerKm: t.odometerKm,
        outsideC: t.outsideC,
        mergedCount: t.mergedCount,
        stops: t.stops,
        segments: t.segments,
        stopMinutes: t.stops.reduce((a, s) => a + s.minutes, 0),
        manualMergeId: t.manualMergeId ?? null,
        fuelPriceMdl,
        fuelPriceSource: lastRefuel
          ? {
              at: new Date(lastRefuel.atMs).toISOString(),
              priceOriginal: lastRefuel.fill?.priceOriginal ?? null,
              currency: lastRefuel.fill?.currency ?? (lastRefuel.source === "eu" ? "EUR" : null),
              litres: Math.round(lastRefuel.addedL * 10) / 10,
              vendor: lastRefuel.fill?.vendor ?? null,
              priceMdl: lastRefuel.priceMdl,
              source: lastRefuel.source,
              note: lastRefuel.note,
              country: lastRefuel.country,
              countryLabel: lastRefuel.country ? COUNTRY_LABEL[lastRefuel.country] || lastRefuel.country.toUpperCase() : null,
            }
          : null,
        fuelPriceMethod: "tank-average",
        engineChargedKwh: engineKwhByTrip.get(t.id) ?? null,
        chargedAtWork,
        energySource: alloc?.energySource ?? "none",
        freeKwh: alloc?.freeKwh ?? 0,
        paidKwh: alloc?.paidKwh ?? 0,
        engineKwh: alloc?.engineKwh ?? 0,
        freeElectricKm: alloc?.freeElectricKm ?? null,
        paidElectricKm: alloc?.paidElectricKm ?? null,
        effectiveKwhPrice,
        electricCostMdl,
        fuelCostMdl,
        totalCostMdl,
        costEstimated,
      });
    }

    // ---------- statistici + rezumat cost & economie (A1: ultimele 30 zile & luna curentă) ----------
    const d = new Date();
    const todayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const weekStart = now - 7 * 86400000;
    const monthStart = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
    const thirtyDaysStart = now - 30 * 86400000;
    const agg = {
      today: { km: 0, el: 0, n: 0, costMdl: 0 },
      week: { km: 0, el: 0, n: 0, costMdl: 0 },
      month: { km: 0, el: 0, n: 0, costMdl: 0 },
      days30: { km: 0, el: 0, n: 0, costMdl: 0, fuelL: 0, fuelCostMdl: 0 },
    };
    let totKm = 0, totEl = 0, totKwh = 0, totFuel = 0;
    for (const tr of trips) {
      const at = new Date(tr.startAt).getTime();
      const km = tr.km || 0, el = tr.electricKm || 0, c = tr.totalCostMdl || 0;
      const fl = tr.fuelL ?? tr.estimatedFuelL ?? 0;
      totKm += km; totEl += el; totKwh += tr.kwh || 0; totFuel += fl;
      if (at >= todayStart) { agg.today.km += km; agg.today.el += el; agg.today.n++; agg.today.costMdl += c; }
      if (at >= weekStart) { agg.week.km += km; agg.week.el += el; agg.week.n++; agg.week.costMdl += c; }
      if (at >= monthStart) { agg.month.km += km; agg.month.el += el; agg.month.n++; agg.month.costMdl += c; }
      if (at >= thirtyDaysStart) {
        agg.days30.km += km;
        agg.days30.el += el;
        agg.days30.n++;
        agg.days30.costMdl += c;
        agg.days30.fuelL += fl;
        agg.days30.fuelCostMdl += tr.fuelCostMdl || 0;
      }
    }

    // Agregare încărcări pe ultimele 30 zile (gratis vs plătit)
    let freeKwh30 = 0, paidKwh30 = 0, paidKwhCost30 = 0;
    for (const ch of chargingSessions) {
      const at = new Date(ch.startAt).getTime();
      if (at < thirtyDaysStart || !ch.kwh) continue;
      if (ch.freeAtWork) {
        freeKwh30 += ch.kwh;
      } else {
        paidKwh30 += ch.kwh;
        paidKwhCost30 += ch.costMdl || 0;
      }
    }

    const r1 = (x: number) => Math.round(x * 10) / 10;
    const freeSavedVsAnreMdl = r1(freeKwh30 * homePowerCostMdl);
    // Economie totală electric vs dacă toți km electrici (ultimele 30 zile) ar fi fost pe benzină (14.5 L/100km)
    const petrolEquivForElMdl = ((agg.days30.el / 100) * PETROL_EST_L_PER_100KM) * liveFuelCostMdl;
    const savedVsPetrolMdl = r1(Math.max(0, petrolEquivForElMdl - paidKwhCost30));
    const costPer100KmMdl = agg.days30.km > 0 ? r1((agg.days30.costMdl / agg.days30.km) * 100) : null;

    const svc = Array.isArray(sService?.raw?.service) ? sService!.raw.service : [];
    const servicePlan = computeServiceItems(
      readServicePlanSync(),
      sOdo?.odometerKm ?? null,
      svc
    );

    // ---------- Timp rămas & oră finalizare încărcare (direct din mașină SAU calibrat pe forecastPowerCharging) ----------
    let chargePowerKw: number | null = null;
    let chargeEta: {
      source: "car" | "estimated";
      endAt: string;
      remainingMin: number;
      powerKw: number | null;
      estimatedNowSocPct: number | null;
    } | null = null;

    if (status === "charging") {
      const nowMs = Date.now();
      const rawBat = latest?.raw?.battery || {};
      const activeSess = chargingSessions.find((c) => c.ongoing) || null;

      // Putere estimată / măsurată
      if (typeof rawBat.chargePowerKw === "number" && rawBat.chargePowerKw > 0) {
        chargePowerKw = r1(rawBat.chargePowerKw);
      } else if (activeSess && typeof activeSess.avgKw === "number" && activeSess.avgKw >= 0.8 && activeSess.minutes >= 15) {
        chargePowerKw = r1(activeSess.avgKw);
      } else if (typeof rawBat.chargePowerRaw === "number" && rawBat.chargePowerRaw > 0) {
        // Calibrat pe X5 xDrive45e: ~30 W / unitate (Birou 76 ≈ 2.28 kW, Garaj 128 ≈ 3.7 kW max AC)
        chargePowerKw = r1(Math.max(1.2, Math.min(3.7, rawBat.chargePowerRaw * 0.03)));
      } else {
        // Medie istorică pentru același loc salvat (Birou vs Garaj)
        const samePlaceKws = chargingSessions
          .filter((c) => !c.ongoing && c.avgKw != null && c.avgKw >= 1 && activeSess?.place && c.place === activeSess.place)
          .slice(0, 6)
          .map((c) => c.avgKw as number);
        if (samePlaceKws.length > 0) {
          chargePowerKw = r1(samePlaceKws.reduce((a, b) => a + b, 0) / samePlaceKws.length);
        } else {
          chargePowerKw = 2.3;
        }
      }

      // 1. Prioritate maximă: timp / oră primită direct de la mașină (ab_x5live >= 0.2.3)
      const carRemainMin =
        typeof rawBat.chargeRemainMin === "number" && rawBat.chargeRemainMin >= 0
          ? rawBat.chargeRemainMin
          : null;
      const carEndAtRaw =
        typeof rawBat.chargeEndAt === "string" && !isNaN(new Date(rawBat.chargeEndAt).getTime())
          ? new Date(rawBat.chargeEndAt)
          : null;

      if (carEndAtRaw) {
        const remMin = Math.max(0, Math.round((carEndAtRaw.getTime() - nowMs) / 60000));
        chargeEta = {
          source: "car",
          endAt: carEndAtRaw.toISOString(),
          remainingMin: remMin,
          powerKw: chargePowerKw,
          estimatedNowSocPct: null,
        };
      } else if (carRemainMin != null && latest) {
        const endMs = latest.at.getTime() + carRemainMin * 60000;
        const remMin = Math.max(0, Math.round((endMs - nowMs) / 60000));
        chargeEta = {
          source: "car",
          endAt: new Date(endMs).toISOString(),
          remainingMin: remMin,
          powerKw: chargePowerKw,
          estimatedNowSocPct: null,
        };
      } else if (sSoc && sSoc.batterySocPct != null && sSoc.batterySocPct < 100 && chargePowerKw && chargePowerKw > 0) {
        // 2. Fallback inteligent calibrat (activ imediat pe 0.2.2)
        const socVal = sSoc.batterySocPct;
        const remKwh = ((100 - socVal) / 100) * BATTERY_NET_KWH;
        const taperFactor = socVal < 90 ? 1.05 : 1.12;
        const totalNeedMin = Math.max(1, Math.round((remKwh / chargePowerKw) * 60 * taperFactor));
        const endMs = sSoc.at.getTime() + totalNeedMin * 60000;
        const elapsedMin = Math.max(0, (nowMs - sSoc.at.getTime()) / 60000);
        const remMin = Math.max(0, Math.round((endMs - nowMs) / 60000));
        const addedEstPct = elapsedMin >= 5 ? ((chargePowerKw * (elapsedMin / 60)) / BATTERY_NET_KWH) * 100 : 0;
        const estNowSoc = elapsedMin >= 5 ? Math.min(99, Math.round(socVal + addedEstPct)) : null;

        chargeEta = {
          source: "estimated",
          endAt: new Date(endMs).toISOString(),
          remainingMin: remMin,
          powerKw: chargePowerKw,
          estimatedNowSocPct: estNowSoc,
        };
      }
    }

    // Prețurile pentru cardul Energie din mașină (GET /api/car/info le citește de aici)
    const activeCharge = chargingSessions.find((c) => c.ongoing) || null;
    writeCostSnapshot({
      at: new Date().toISOString(),
      fuelMdlPerL: tankNow.avgMdl,
      fuelNote: tankNow.refuel ? tankNow.refuel.note : "preț ANRE",
      kwhMdl: ledger.pool.topPriceKwh,
      kwhAvgMdl: ledger.pool.avgPriceKwh,
      chargeKwhMdl: activeCharge ? activeCharge.priceKwh : null,
    });

    return NextResponse.json({
      ok: true,
      updatedAt: latest ? latest.at.toISOString() : null,
      status,
      event: latest?.event ?? null,
      locked: sLock ? sLock.locked : null,
      doorsOpen: doors,
      windowsOpen: windows,
      trunkOpen: locksRaw.trunkOpen ?? null,
      alerts,
      battery: {
        socPct: sSoc?.batterySocPct ?? null,
        rangeKm: sRange?.batteryRangeKm ?? null,
        charging: status === "charging" ? true : (latest?.batteryCharging ?? null),
        voltageV: sHv?.raw?.battery?.voltageV ?? null,
        tempC: sHv?.raw?.battery?.tempC ?? null,
        charge12Pct: s12?.raw?.battery?.charge12Pct ?? null,
        v12: s12?.battery12v ?? null,
        at: sSoc ? sSoc.at.toISOString() : null,
        chargePowerKw,
        chargeEta,
        energyPool: ledger.pool,
      },
      fuel: { litres: sFuel?.fuelLitres ?? null, rangeKm: sFuel?.fuelRangeKm ?? null },
      rangeTotalKm: latest?.rangeTotalKm ?? null,
      odometerKm: sOdo?.odometerKm ?? null,
      outsideC: sOut?.raw?.outsideC ?? null,
      tyresBar: sTyres?.raw?.tyresBar ?? null,
      tyresAt: sTyres ? sTyres.at.toISOString() : null,
      position,
      service: svc,
      servicePlan,
      health: sHealth?.raw?.health ?? null,
      trips,
      chargingSessions,
      savedPlaces,
      fuelTank: {
        avgPriceMdl: tankNow.avgMdl,
        litres: sFuel?.fuelLitres ?? null,
        refuels: pricedRefuels
          .slice(-60)
          .reverse()
          .map((r) => ({
            id: String(r.atMs),
            at: new Date(r.atMs).toISOString(),
            addedL: Math.round(r.addedL * 10) / 10,
            beforeL: r.beforeL,
            priceMdl: Math.round(r.priceMdl * 100) / 100,
            source: r.source,
            note: r.note,
            country: r.country,
            needsCheck: !!r.needsCheck,
            vendor: r.fill?.vendor ?? null,
          })),
      },
      tariffs: {
        powerCostMdl: livePowerCostMdl,
        homePowerCostMdl: homeTariff.priceMdl,
        homePowerVatPct: homeTariff.vatPct,
        workPowerCostMdl: 0,
        fuelCostMdl: liveFuelCostMdl,
        fuelTankAvgMdl: tankNow.avgMdl,
        awayKwhPrices: { ...DEFAULT_AWAY_KWH, ...(((settings as any).awayKwhPrices) || {}) },
        fuelPumpMdl: typeof (settings as any).fuelPumpMdl === "number" && (settings as any).fuelPumpMdl > 0 ? (settings as any).fuelPumpMdl : null,
        batteryNextKwhMdl: ledger.pool.topPriceKwh,
        anreFuelDate: settings.anreFuelDate,
        anrePowerDecision: settings.anrePowerDecision,
        anreFetchedAt: settings.anreFetchedAt,
      },
      vehicleLook: settings.vehicleLook,
      uiStyle: settings.uiStyle || "glass",
      costSummary: {
        periodLabel: "Ultimele 30 zile",
        freeKwh: r1(freeKwh30),
        freeSavedMdl: freeSavedVsAnreMdl,
        paidKwh: r1(paidKwh30),
        paidKwhCostMdl: r1(paidKwhCost30),
        fuelLitres: r1(agg.days30.fuelL),
        fuelCostMdl: r1(agg.days30.fuelCostMdl),
        totalTripCostMdl: r1(agg.days30.costMdl),
        totalKm: r1(agg.days30.km),
        costPer100KmMdl,
        savedVsPetrolMdl,
      },
      stats: {
        today: { km: r1(agg.today.km), electricKm: r1(agg.today.el), trips: agg.today.n, costMdl: r1(agg.today.costMdl) },
        week: { km: r1(agg.week.km), electricKm: r1(agg.week.el), trips: agg.week.n, costMdl: r1(agg.week.costMdl) },
        month: { km: r1(agg.month.km), electricKm: r1(agg.month.el), trips: agg.month.n, costMdl: r1(agg.month.costMdl) },
        avgKwhPer100Km: totEl > 0 ? r1((totKwh / totEl) * 100) : null,
        avgFuelPer100Km: totKm > 0 && totFuel > 0 ? r1((totFuel / totKm) * 100) : null,
        electricSharePct: totKm > 0 ? Math.round((totEl / totKm) * 100) : null,
      },
    });
  } catch (error: any) {
    console.error("Eroare la preluarea stării:", error);
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
}
