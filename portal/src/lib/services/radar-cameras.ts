import fs from "fs";
import path from "path";
import crypto from "crypto";
import { getDataDir } from "./anre-prices";
import seedData from "@/data/radar-seed-md-ro.json";

export type RadarRegion = "MD" | "RO" | "BG" | "GR" | "CUSTOM";

export interface RadarCamera {
  id: string;
  lat: number;
  lon: number;
  limit: number | null;
  family: "fixed" | "mobile" | "dummy" | "weight_control" | "custom";
  type: string;
  model: string | null;
  heading: number | null;
  dirType: number;
  rear: boolean;
  region: RadarRegion;
  source: string;
  packId?: string | null;
  custom?: boolean;
  muted?: boolean;
  note?: string | null;
}

export interface ImportedPackMeta {
  id: string;
  name: string;
  count: number;
  addedAt: string;
}

interface RadarUserStore {
  custom: RadarCamera[];
  imported: RadarCamera[];
  packs: ImportedPackMeta[];
  mutedIds: string[];
}

const MAX_CUSTOM_CAMERAS = 200;
const MAX_IMPORTED_CAMERAS = 2500;
export const MAX_MGU_CAMERAS = 4000;
const MAX_IMPORT_BYTES = 512 * 1024; // 512 KB cap per iGO speedcam.txt upload
const MAX_IMPORT_LINES = 6000;

function getUserStorePath(): string {
  return path.join(getDataDir(), "radar-user.json");
}

function readUserStore(): RadarUserStore {
  try {
    const fp = getUserStorePath();
    if (!fs.existsSync(fp)) return { custom: [], imported: [], packs: [], mutedIds: [] };
    const raw = JSON.parse(fs.readFileSync(fp, "utf-8"));
    return {
      custom: Array.isArray(raw?.custom) ? raw.custom : [],
      imported: Array.isArray(raw?.imported) ? raw.imported : [],
      packs: Array.isArray(raw?.packs) ? raw.packs : [],
      mutedIds: Array.isArray(raw?.mutedIds) ? raw.mutedIds.map(String) : [],
    };
  } catch {
    return { custom: [], imported: [], packs: [], mutedIds: [] };
  }
}

function writeUserStore(store: RadarUserStore): void {
  const fp = getUserStorePath();
  const tmp = `${fp}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2), "utf-8");
  fs.renameSync(tmp, fp);
}

function inferRegion(lat: number, lon: number, fallback?: string): RadarRegion {
  if (fallback === "MD" || fallback === "RO" || fallback === "BG" || fallback === "GR") return fallback;
  if (lat >= 45.45 && lat <= 48.5 && lon >= 26.62 && lon <= 30.18) return "MD";
  if (lat >= 43.6 && lat <= 48.3 && lon >= 20.2 && lon <= 29.7) return "RO";
  if (lat >= 41.2 && lat <= 44.22 && lon >= 22.3 && lon <= 28.65) return "BG";
  if (lat >= 34.8 && lat <= 41.75 && lon >= 19.3 && lon <= 28.4) return "GR";
  return "CUSTOM";
}

function approxDistM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = (lat2 - lat1) * 111320;
  const dLon = (lon2 - lon1) * 111320 * Math.cos(((lat1 + lat2) * Math.PI) / 360);
  return Math.sqrt(dLat * dLat + dLon * dLon);
}

export function getRadarDataset() {
  const user = readUserStore();
  const mutedSet = new Set(user.mutedIds);

  const base: RadarCamera[] = (seedData.cameras as any[]).map((c) => ({
    ...c,
    custom: false,
    muted: mutedSet.has(c.id),
  }));

  const imported: RadarCamera[] = user.imported.map((c) => ({
    ...c,
    custom: false,
    muted: mutedSet.has(c.id),
  }));

  const custom: RadarCamera[] = user.custom.map((c) => ({
    ...c,
    custom: true,
    muted: mutedSet.has(c.id),
  }));

  const cameras = [...custom, ...imported, ...base];

  let md = 0;
  let ro = 0;
  let bg = 0;
  let gr = 0;
  let chisinau = 0;
  let fixed = 0;
  let mobile = 0;
  let muted = 0;

  for (const c of cameras) {
    if (c.muted) muted++;
    const reg = c.region === "CUSTOM" ? inferRegion(c.lat, c.lon) : c.region;
    if (reg === "MD") {
      md++;
      if (c.lat >= 46.93 && c.lat <= 47.12 && c.lon >= 28.72 && c.lon <= 28.98) {
        chisinau++;
      }
    } else if (reg === "RO") {
      ro++;
    } else if (reg === "BG") {
      bg++;
    } else if (reg === "GR") {
      gr++;
    }
    if (c.family === "mobile") mobile++;
    else fixed++;
  }

  return {
    updatedAt: (seedData as any).updatedAt || null,
    revision: (seedData as any).revision || null,
    packs: user.packs,
    stats: {
      total: cameras.length,
      md,
      ro,
      bg,
      gr,
      chisinau,
      fixed,
      mobile,
      custom: custom.length,
      imported: imported.length,
      muted,
    },
    cameras,
  };
}

export function addCustomCamera(input: {
  lat: number;
  lon: number;
  limit?: number | null;
  type?: string;
  family?: "fixed" | "mobile" | "custom";
  heading?: number | null;
  note?: string | null;
}): RadarCamera {
  const store = readUserStore();
  if (store.custom.length >= MAX_CUSTOM_CAMERAS) {
    throw new Error(`Ai atins limita de ${MAX_CUSTOM_CAMERAS} camere proprii.`);
  }
  const lat = Number(input.lat);
  const lon = Number(input.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    throw new Error("Coordonate GPS invalide.");
  }
  const limRaw = input.limit != null ? Number(input.limit) : null;
  const limit = limRaw != null && Number.isFinite(limRaw) && limRaw >= 10 && limRaw <= 160
    ? Math.round(limRaw)
    : null;
  const hdgRaw = input.heading != null ? Number(input.heading) : null;
  const heading = hdgRaw != null && Number.isFinite(hdgRaw) && hdgRaw >= 0 && hdgRaw < 360
    ? Math.round(hdgRaw)
    : null;

  const cam: RadarCamera = {
    id: `user-${crypto.randomUUID().slice(0, 8)}`,
    lat: Math.round(lat * 1e6) / 1e6,
    lon: Math.round(lon * 1e6) / 1e6,
    limit,
    family: input.family === "mobile" ? "mobile" : "fixed",
    type: String(input.type || "Cameră viteză").trim().slice(0, 48) || "Cameră viteză",
    model: null,
    heading,
    dirType: heading != null ? 1 : 0,
    rear: false,
    region: "CUSTOM",
    source: "X5 Live",
    custom: true,
    muted: false,
    note: input.note ? String(input.note).trim().slice(0, 100) : null,
  };

  store.custom.unshift(cam);
  writeUserStore(store);
  return cam;
}

function mapIgoType(code: number): { type: string; family: "fixed" | "mobile" } {
  switch (code) {
    case 2:
      return { type: "Cameră semafor + viteză", family: "fixed" };
    case 3:
      return { type: "Cameră semafor", family: "fixed" };
    case 4:
      return { type: "Control viteză medie", family: "fixed" };
    case 5:
      return { type: "Radar mobil", family: "mobile" };
    case 7:
      return { type: "Cameră bandă bus", family: "fixed" };
    default:
      return { type: "Cameră viteză", family: "fixed" };
  }
}

/**
 * Parses standard iGO / SCDB / Lufop speedcam.txt lines:
 *   X,Y,TYPE,SPEED,DIRTYPE,DIRECTION
 * Deduplicates within 40 m of existing cameras and caps total stored cameras for MGU RAM safety.
 */
export function importIgoSpeedcamText(input: {
  text: string;
  name?: string;
  regionHint?: string;
}): { pack: ImportedPackMeta; added: number; skippedDuplicates: number; invalidLines: number } {
  const rawText = String(input.text || "");
  if (!rawText.trim()) {
    throw new Error("Fișierul sau textul speedcam.txt este gol.");
  }
  if (Buffer.byteLength(rawText, "utf8") > MAX_IMPORT_BYTES) {
    throw new Error("Fișierul depășește limita de 512 KB (împarte pe țări pentru performanța MGU).");
  }

  const store = readUserStore();
  const baseCameras = (seedData.cameras as any[]) || [];
  const existing = [...store.custom, ...store.imported, ...baseCameras];

  const remainingSlots = Math.max(0, MAX_IMPORTED_CAMERAS - store.imported.length);
  if (remainingSlots === 0) {
    throw new Error(`Limita de ${MAX_IMPORTED_CAMERAS} camere importate a fost atinsă (protecție RAM MGU). Șterge un pachet vechi mai întâi.`);
  }

  // Fast coarse grid for 40 m dedup
  const grid = new Map<string, { lat: number; lon: number }[]>();
  const addGrid = (lat: number, lon: number) => {
    const k = `${Math.floor(lat * 100)}:${Math.floor(lon * 100)}`;
    const arr = grid.get(k);
    if (arr) arr.push({ lat, lon });
    else grid.set(k, [{ lat, lon }]);
  };
  const isNearExisting = (lat: number, lon: number) => {
    const cy = Math.floor(lat * 100);
    const cx = Math.floor(lon * 100);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const arr = grid.get(`${cy + dy}:${cx + dx}`);
        if (!arr) continue;
        for (const p of arr) {
          if (approxDistM(lat, lon, p.lat, p.lon) <= 40) return true;
        }
      }
    }
    return false;
  };
  for (const c of existing) addGrid(c.lat, c.lon);

  const packId = `pack-${crypto.randomUUID().slice(0, 8)}`;
  const cleanName = String(input.name || "Import iGO").replace(/[^\w.\- ()]/g, "").trim().slice(0, 48) || "Import iGO";
  const lines = rawText.split(/\r?\n/).slice(0, MAX_IMPORT_LINES);
  const parsed: RadarCamera[] = [];
  let skippedDuplicates = 0;
  let invalidLines = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith("#") || line.startsWith(";") || /^x\s*[,;]\s*y/i.test(line)) {
      continue;
    }
    const parts = line.split(/[;,]/).map((s) => s.trim());
    if (parts.length < 4) {
      invalidLines++;
      continue;
    }
    const lon = Number(parts[0]);
    const lat = Number(parts[1]);
    const typeCode = parseInt(parts[2], 10);
    const speedRaw = parseInt(parts[3], 10);
    const dirTypeRaw = parts.length >= 5 ? parseInt(parts[4], 10) : 0;
    const dirRaw = parts.length >= 6 ? parseInt(parts[5], 10) : NaN;

    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) {
      invalidLines++;
      continue;
    }
    if (isNearExisting(lat, lon)) {
      skippedDuplicates++;
      continue;
    }
    if (parsed.length >= remainingSlots) {
      break;
    }

    const mapped = mapIgoType(Number.isFinite(typeCode) ? typeCode : 1);
    const limit = Number.isFinite(speedRaw) && speedRaw >= 10 && speedRaw <= 160 ? speedRaw : null;
    const dirType = dirTypeRaw === 1 || dirTypeRaw === 2 ? dirTypeRaw : 0;
    const heading = dirType > 0 && Number.isFinite(dirRaw) && dirRaw >= 0 && dirRaw < 360 ? dirRaw : null;
    const region = inferRegion(lat, lon, input.regionHint);

    const cam: RadarCamera = {
      id: `igo-${packId.slice(-6)}-${parsed.length + 1}`,
      lat: Math.round(lat * 1e5) / 1e5,
      lon: Math.round(lon * 1e5) / 1e5,
      limit,
      family: mapped.family,
      type: mapped.type,
      model: null,
      heading,
      dirType,
      rear: false,
      region,
      source: cleanName,
      packId,
      custom: false,
      muted: false,
    };
    parsed.push(cam);
    addGrid(cam.lat, cam.lon);
  }

  if (parsed.length === 0) {
    throw new Error(
      skippedDuplicates > 0
        ? `Toate cele ${skippedDuplicates} camere valide există deja în bază.`
        : "Nu am găsit linii valide în format iGO (X,Y,TYPE,SPEED,DIRTYPE,DIRECTION)."
    );
  }

  const pack: ImportedPackMeta = {
    id: packId,
    name: cleanName,
    count: parsed.length,
    addedAt: new Date().toISOString(),
  };
  store.imported = [...parsed, ...store.imported];
  store.packs = [pack, ...store.packs];
  writeUserStore(store);

  return { pack, added: parsed.length, skippedDuplicates, invalidLines };
}

export function deleteImportedPack(packId: string): boolean {
  const cleanId = String(packId || "").trim();
  if (!cleanId) return false;
  const store = readUserStore();
  const before = store.packs.length;
  store.packs = store.packs.filter((p) => p.id !== cleanId);
  store.imported = store.imported.filter((c) => c.packId !== cleanId);
  if (store.packs.length === before) return false;
  writeUserStore(store);
  return true;
}

export function setCameraMuted(id: string, muted: boolean): void {
  const cleanId = String(id || "").trim().slice(0, 64);
  if (!cleanId) throw new Error("ID cameră invalid.");
  const store = readUserStore();
  const set = new Set(store.mutedIds);
  if (muted) set.add(cleanId);
  else set.delete(cleanId);
  store.mutedIds = Array.from(set).slice(0, 1000);
  writeUserStore(store);
}

export function deleteCustomCamera(id: string): boolean {
  const cleanId = String(id || "").trim();
  const store = readUserStore();
  const before = store.custom.length;
  store.custom = store.custom.filter((c) => c.id !== cleanId);
  if (store.custom.length === before) return false;
  store.mutedIds = store.mutedIds.filter((x) => x !== cleanId);
  writeUserStore(store);
  return true;
}
