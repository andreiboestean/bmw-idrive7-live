import fs from "fs";
import path from "path";
import { getDataDir } from "./anre-prices";

/**
 * Daily history of the prices the car shows in Briefing: ANRE petrol 95 (lei/L), ANRE electricity (lei/kWh)
 * and the BNM official rates (lei for 1 EUR / USD / RON). Kept in /data/price-history.json (~1.100 rows a year).
 *
 * - petrol: every ANRE read merges the series anre.md embeds in its home page (the last ~2 weeks), so a gap
 *   heals itself as long as the portal reads ANRE at least once in that window.
 * - power: the tariff on each day it was read; it changes a few times a year, the chart draws it as steps.
 * - fx: today's rates on every BNM read; the year before is filled once from bnm.md, one day per second.
 *
 * series() gives the car a compact, downsampled view (at most MAX_POINTS points) for one chart.
 */

export type HistoryKind = "petrol" | "power" | "fx";
type Day = string; // YYYY-MM-DD
type Fx = [number | null, number | null, number | null]; // EUR, USD, RON

interface Store {
  v: 1;
  petrol: Record<Day, number>;
  power: Record<Day, number>;
  fx: Record<Day, Fx>;
}

const MAX_POINTS = 120;
const FX_DAYS = 365;
const BACKFILL_DELAY_MS = 1000;

function storePath(): string {
  return path.join(getDataDir(), "price-history.json");
}

function readStore(): Store {
  try {
    const s = JSON.parse(fs.readFileSync(storePath(), "utf8"));
    if (s && s.v === 1) return { v: 1, petrol: s.petrol || {}, power: s.power || {}, fx: s.fx || {} };
  } catch {
    /* first run */
  }
  return { v: 1, petrol: {}, power: {}, fx: {} };
}

function writeStore(s: Store): void {
  const file = storePath();
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(s));
  fs.renameSync(tmp, file);
}

export function dayOf(d: Date): Day {
  return d.toISOString().slice(0, 10);
}

/** "11.12.2026" -> "2026-12-11" */
export function dayFromDmy(dmy: string): Day | null {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(dmy.trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

const okPrice = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v > lo && v < hi;

/** The petrol 95 series anre.md draws on its home page: [[ms, lei], ...] (data[2] there). */
export function parseAnrePetrolSeries(html: string): [Day, number][] {
  const m = /data\[2\]\s*=\s*(\[\[[0-9.,\[\]\s]+\]\])/.exec(html);
  if (!m) return [];
  try {
    const arr = JSON.parse(m[1]) as [number, number][];
    return arr
      .filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && okPrice(p[1], 10, 60))
      .map((p) => [dayOf(new Date(p[0])), p[1]] as [Day, number]);
  } catch {
    return [];
  }
}

export function recordAnre(a: {
  fuelCostMdl: number | null;
  fuelDate: string | null;
  powerCostMdl: number | null;
  fuelSeries?: [Day, number][];
}): void {
  try {
    const s = readStore();
    for (const [d, v] of a.fuelSeries || []) s.petrol[d] = v;
    const fd = a.fuelDate ? dayFromDmy(a.fuelDate) : null;
    if (fd && okPrice(a.fuelCostMdl, 10, 60)) s.petrol[fd] = a.fuelCostMdl;
    if (okPrice(a.powerCostMdl, 0.5, 20)) s.power[dayOf(new Date())] = a.powerCostMdl;
    writeStore(s);
  } catch (e) {
    console.warn("price-history: ANRE record failed:", e);
  }
}

/** Lei for one unit of the currency, from a BNM official_exchange_rates XML. */
export function parseBnmRate(xml: string, ccy: string): number | null {
  const m = xml.match(
    new RegExp(`<CharCode>${ccy}</CharCode>[\\s\\S]*?<Nominal>(\\d+)</Nominal>[\\s\\S]*?<Value>([0-9.]+)</Value>`, "i")
  );
  if (!m) return null;
  const v = Number(m[2]) / (Number(m[1]) || 1);
  return Number.isFinite(v) ? Math.round(v * 10000) / 10000 : null;
}

export function recordFx(day: Day, eur: number | null, usd: number | null, ron: number | null): void {
  if (eur == null && usd == null && ron == null) return;
  try {
    const s = readStore();
    s.fx[day] = [eur, usd, ron];
    writeStore(s);
  } catch (e) {
    console.warn("price-history: FX record failed:", e);
  }
}

let backfillRunning = false;

/** Fill the missing days of the last year from bnm.md, one request a second; runs once at a time, in the background. */
export function startFxBackfill(): void {
  if (backfillRunning) return;
  backfillRunning = true;
  (async () => {
    const s = readStore();
    const today = new Date();
    const missing: Date[] = [];
    for (let i = 1; i <= FX_DAYS; i++) {
      const d = new Date(today.getTime() - i * 86400000);
      if (!s.fx[dayOf(d)]) missing.push(d);
    }
    let fetched = 0;
    for (const d of missing) {
      const dmy = `${String(d.getUTCDate()).padStart(2, "0")}.${String(d.getUTCMonth() + 1).padStart(2, "0")}.${d.getUTCFullYear()}`;
      try {
        const r = await fetch(`https://www.bnm.md/ro/official_exchange_rates?get_xml=1&date=${dmy}`, {
          headers: { "User-Agent": "Mozilla/5.0 (BMW-X5-Portal/1.0)" },
          signal: AbortSignal.timeout(8000),
          cache: "no-store",
        });
        if (r.ok) {
          const xml = await r.text();
          const rate: Fx = [parseBnmRate(xml, "EUR"), parseBnmRate(xml, "USD"), parseBnmRate(xml, "RON")];
          if (rate.some((v) => v != null)) {
            s.fx[dayOf(d)] = rate;
            fetched++;
            if (fetched % 20 === 0) {
              const cur = readStore();
              cur.fx = { ...cur.fx, ...s.fx };
              writeStore(cur);
            }
          }
        }
      } catch {
        /* next day */
      }
      await new Promise((res) => setTimeout(res, BACKFILL_DELAY_MS));
    }
    if (fetched) {
      const cur = readStore();
      cur.fx = { ...cur.fx, ...s.fx };
      writeStore(cur);
    }
    console.info(`price-history: BNM backfill done (${fetched} of ${missing.length} days)`);
  })()
    .catch((e) => console.warn("price-history: BNM backfill failed:", e))
    .finally(() => {
      backfillRunning = false;
    });
}

function pick<T>(rows: T[], max: number): T[] {
  if (rows.length <= max) return rows;
  const out: T[] = [];
  const step = (rows.length - 1) / (max - 1);
  for (let i = 0; i < max; i++) out.push(rows[Math.round(i * step)]);
  return out;
}

const r2 = (v: number | null) => (v == null ? null : Math.round(v * 100) / 100);

/**
 * One chart for the car: { k, unit, from, to, labels, pts: [[day index from "from", v1, v2...]], min, max, last }.
 * fx: the last 365 days, three lines (EUR, USD, RON); petrol / power: everything kept, up to 365 days.
 */
export function series(kind: HistoryKind): {
  k: HistoryKind;
  unit: string;
  labels: string[];
  from: Day | null;
  to: Day | null;
  pts: (number | null)[][];
  min: number | null;
  max: number | null;
  last: (number | null)[];
  n: number;
} {
  const s = readStore();
  const since = dayOf(new Date(Date.now() - FX_DAYS * 86400000));
  let rows: [Day, (number | null)[]][];
  if (kind === "fx") rows = Object.keys(s.fx).sort().filter((d) => d >= since).map((d) => [d, s.fx[d].map(r2)]);
  else rows = Object.keys(s[kind]).sort().filter((d) => d >= since).map((d) => [d, [r2(s[kind][d])]]);
  const unit = kind === "petrol" ? "lei/L" : kind === "power" ? "lei/kWh" : "lei";
  const labels = kind === "fx" ? ["EUR", "USD", "RON"] : [kind === "petrol" ? "Benzina 95" : "Electricitate"];
  if (!rows.length) return { k: kind, unit, labels, from: null, to: null, pts: [], min: null, max: null, last: [], n: 0 };
  const from = rows[0][0];
  const t0 = Date.parse(from);
  const kept = pick(rows, MAX_POINTS);
  const pts = kept.map(([d, v]) => [Math.round((Date.parse(d) - t0) / 86400000), ...v]);
  const all = rows.flatMap(([, v]) => v).filter((v): v is number => v != null);
  return {
    k: kind,
    unit,
    labels,
    from,
    to: rows[rows.length - 1][0],
    pts,
    min: all.length ? Math.min(...all) : null,
    max: all.length ? Math.max(...all) : null,
    last: rows[rows.length - 1][1],
    n: rows.length,
  };
}

/** The ANRE price of a day: petrol 95 (lei/L) or electricity (lei/kWh) on that day or the last day before it. */
export function priceOn(kind: "petrol" | "power", day: Day): number | null {
  const s = readStore()[kind];
  let best: Day | null = null;
  for (const d of Object.keys(s)) if (d <= day && (best === null || d > best)) best = d;
  return best !== null && Number.isFinite(s[best]) ? s[best] : null;
}
