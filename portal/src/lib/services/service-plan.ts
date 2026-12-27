import fs from "fs";
import path from "path";
import { getDataDir } from "./anre-prices";

export interface ServicePlanItem {
  id: string;
  cbsId?: number | null;
  name: string;
  doneDate: string | null; // YYYY-MM-DD
  doneKm: number | null;
  intervalKm: number | null;
  intervalMonths: number | null;
  notes?: string | null;
}

export interface ComputedServiceItem extends ServicePlanItem {
  drivenKm: number | null;
  remainingKm: number | null;
  elapsedDays: number | null;
  elapsedLabel: string | null;
  dueDateIso: string | null;
  dueDateShort: string | null;
  remainingDays: number | null;
  remainingTimeLabel: string | null;
  kmPct: number | null;
  timePct: number | null;
  progressPct: number;
  status: "ok" | "soon" | "due";
  cbsDue?: string | null;
  cbsDueDate?: string | null;
}

export const DEFAULT_SERVICE_PLAN: ServicePlanItem[] = [
  {
    id: "oil",
    cbsId: 1,
    name: "Ulei motor",
    doneDate: "2026-10-29",
    doneKm: 75500,
    intervalKm: 10000,
    intervalMonths: 12,
    notes: "Interval recomandat B58 (10.000 km / 12 luni)",
  },
  {
    id: "brake_fluid",
    cbsId: 3,
    name: "Lichid de frână",
    doneDate: "2026-10-29",
    doneKm: 75500,
    intervalKm: null,
    intervalMonths: 24,
    notes: "Schimbat pe 29.10.2026 (interval 24 luni)",
  },
  {
    id: "itp",
    cbsId: 32,
    name: "Inspecție tehnică (ITP)",
    doneDate: "2026-04-01",
    doneKm: null,
    intervalKm: null,
    intervalMonths: 12,
    notes: "Valabil 12 luni",
  },
  {
    id: "vehicle_check",
    cbsId: 100,
    name: "Verificare vehicul",
    doneDate: "2026-10-29",
    doneKm: 75500,
    intervalKm: 60000,
    intervalMonths: 48,
    notes: "Verificare generală + fluide transmisie",
  },
];

function getServicePlanPath(): string {
  return path.join(getDataDir(), "service-plan.json");
}

export function readServicePlanSync(): ServicePlanItem[] {
  try {
    const fp = getServicePlanPath();
    if (!fs.existsSync(fp)) {
      return DEFAULT_SERVICE_PLAN.map((x) => ({ ...x }));
    }
    const raw = JSON.parse(fs.readFileSync(fp, "utf-8"));
    if (!Array.isArray(raw) || raw.length === 0) {
      return DEFAULT_SERVICE_PLAN.map((x) => ({ ...x }));
    }
    return raw.map((x: any, idx: number) => ({
      id: String(x.id || `svc_${idx}`),
      cbsId: typeof x.cbsId === "number" ? x.cbsId : null,
      name: String(x.name || "Revizie").slice(0, 60),
      doneDate:
        typeof x.doneDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x.doneDate)
          ? x.doneDate
          : null,
      doneKm:
        typeof x.doneKm === "number" && !isNaN(x.doneKm) && x.doneKm >= 0
          ? Math.round(x.doneKm)
          : null,
      intervalKm:
        typeof x.intervalKm === "number" && !isNaN(x.intervalKm) && x.intervalKm > 0
          ? Math.round(x.intervalKm)
          : null,
      intervalMonths:
        typeof x.intervalMonths === "number" &&
        !isNaN(x.intervalMonths) &&
        x.intervalMonths > 0
          ? Math.round(x.intervalMonths)
          : null,
      notes: typeof x.notes === "string" ? x.notes.slice(0, 140) : null,
    }));
  } catch {
    return DEFAULT_SERVICE_PLAN.map((x) => ({ ...x }));
  }
}

export function writeServicePlanSync(items: ServicePlanItem[]): void {
  try {
    fs.writeFileSync(
      getServicePlanPath(),
      JSON.stringify(items, null, 2),
      "utf-8"
    );
  } catch (e) {
    console.error("Eroare la salvarea service-plan.json:", e);
  }
}

function addMonths(dateStr: string, months: number): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + months, d));
  return dt;
}

function formatDurationDays(absDays: number): string {
  if (absDays < 1) return "azi";
  if (absDays === 1) return "1 zi";
  if (absDays < 45) return `${absDays} zile`;
  const months = Math.round(absDays / 30.4375);
  if (months < 12) return months === 1 ? "1 lună" : `${months} luni`;
  const years = Math.floor(months / 12);
  const remM = months % 12;
  const yTxt = years === 1 ? "1 an" : `${years} ani`;
  if (remM === 0) return yTxt;
  const mTxt = remM === 1 ? "1 lună" : `${remM} luni`;
  return `${yTxt} ${mTxt}`;
}

export function computeServiceItems(
  plan: ServicePlanItem[],
  currentOdometer: number | null,
  cbsList: Array<{ id: number; name?: string; due?: string | null; dueDate?: string | null; status?: string }> = []
): ComputedServiceItem[] {
  const now = new Date();
  const todayUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const cbsMap = new Map(cbsList.map((c) => [c.id, c]));

  return plan.map((item) => {
    const cbs = item.cbsId != null ? cbsMap.get(item.cbsId) : undefined;

    let drivenKm: number | null = null;
    let remainingKm: number | null = null;
    let kmPct: number | null = null;

    if (currentOdometer != null && item.doneKm != null) {
      drivenKm = Math.max(0, currentOdometer - item.doneKm);
      if (item.intervalKm != null && item.intervalKm > 0) {
        remainingKm = item.intervalKm - drivenKm;
        kmPct = Math.round((drivenKm / item.intervalKm) * 100);
      }
    }

    let elapsedDays: number | null = null;
    let elapsedLabel: string | null = null;
    let dueDateIso: string | null = null;
    let dueDateShort: string | null = null;
    let remainingDays: number | null = null;
    let remainingTimeLabel: string | null = null;
    let timePct: number | null = null;

    if (item.doneDate) {
      const [y, m, d] = item.doneDate.split("-").map(Number);
      const doneMs = Date.UTC(y, m - 1, d);
      elapsedDays = Math.max(0, Math.round((todayUtcMs - doneMs) / 86400000));
      elapsedLabel = formatDurationDays(elapsedDays);

      if (item.intervalMonths != null && item.intervalMonths > 0) {
        const dueDt = addMonths(item.doneDate, item.intervalMonths);
        const dueMs = dueDt.getTime();
        dueDateIso = dueDt.toISOString().slice(0, 10);
        const mm = String(dueDt.getUTCMonth() + 1).padStart(2, "0");
        dueDateShort = `${mm}/${dueDt.getUTCFullYear()}`;
        remainingDays = Math.round((dueMs - todayUtcMs) / 86400000);
        remainingTimeLabel = formatDurationDays(Math.abs(remainingDays));
        const totalSpanDays = Math.max(1, Math.round((dueMs - doneMs) / 86400000));
        timePct = Math.round((elapsedDays / totalSpanDays) * 100);
      }
    }

    const progressPct = Math.max(0, kmPct ?? 0, timePct ?? 0);

    let status: "ok" | "soon" | "due" = "ok";
    if (
      (remainingKm != null && remainingKm <= 0) ||
      (remainingDays != null && remainingDays <= 0)
    ) {
      status = "due";
    } else if (
      progressPct >= 80 ||
      (remainingKm != null && remainingKm <= 1500) ||
      (remainingDays != null && remainingDays <= 45)
    ) {
      status = "soon";
    }

    return {
      ...item,
      drivenKm,
      remainingKm,
      elapsedDays,
      elapsedLabel,
      dueDateIso,
      dueDateShort,
      remainingDays,
      remainingTimeLabel,
      kmPct,
      timePct,
      progressPct,
      status,
      cbsDue: cbs?.due ?? null,
      cbsDueDate: cbs?.dueDate ?? null,
    };
  });
}
