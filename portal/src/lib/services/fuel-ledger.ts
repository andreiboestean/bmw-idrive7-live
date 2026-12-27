/**
 * Fuel tank ledger: the average price (lei/L) of the petrol in the tank, over time.
 *
 * Every refuel mixes new litres at their price with what is left in the tank:
 *   avg' = (inTank × avg + added × price) / (inTank + added)
 * Driving does not change the average; it only lowers the level. A trip's petrol is priced at the average
 * at the time it was burnt, so 10 L bought in Romania on top of 50 L from Moldova moves the price by 1/6 only.
 *
 * Refuels are found in the car's tank readings (whole litres): a rise of at least MIN_REFUEL_L that holds in
 * the next reading, with the car stopped in between. A fuel expense recorded within FILL_MATCH_MS gives the
 * real price (lei/L, or the amount paid / litres added); otherwise the caller prices it (ANRE in Moldova,
 * EU bulletin abroad). A fuel expense with litres and price but no rise in the readings (car offline) still
 * counts, at its own time.
 *
 * Pure: no I/O. Prices are resolved by the caller between detectRefuels() and runFuelTankLedger().
 */

export const TANK_L = 69; // X5 xDrive45e
export const MIN_REFUEL_L = 5;
export const FILL_MATCH_MS = 36 * 3600 * 1000;

export interface TankReading {
  atMs: number;
  litres: number;
  event: string | null;
  pos: { lat: number; lon: number } | null;
}

export interface DetectedRefuel {
  atMs: number;
  beforeL: number;
  addedL: number;
  pos: { lat: number; lon: number } | null;
}

export interface FuelFill {
  id: string;
  atMs: number;
  litres: number | null;
  priceMdl: number | null; // lei/L, when the receipt gave it
  amountMdl: number | null; // the amount paid, in lei
  priceOriginal: number | null;
  currency: string | null;
  vendor: string | null;
}

export interface PricedRefuel {
  atMs: number;
  beforeL: number;
  addedL: number;
  priceMdl: number;
  source: string; // manual | fill | expense | pump | anre | eu | default
  country: string | null;
  /** abroad (or country unknown) without a receipt or a typed price: the price is only an estimate */
  needsCheck?: boolean;
  note: string;
  fill: FuelFill | null;
}

export interface TankPoint {
  atMs: number;
  avgMdl: number;
  refuel: PricedRefuel | null;
}

/** Rises of the tank level between two readings with the car stopped, confirmed by the reading after. */
export function detectRefuels(readings: TankReading[]): DetectedRefuel[] {
  const r = readings
    .filter((x) => Number.isFinite(x.litres) && x.litres >= 0 && x.litres <= TANK_L + 5)
    .sort((a, b) => a.atMs - b.atMs);
  const out: DetectedRefuel[] = [];
  for (let i = 1; i < r.length; i++) {
    const a = r[i - 1];
    const b = r[i];
    const rise = b.litres - a.litres;
    if (rise < MIN_REFUEL_L) continue;
    const stopped = a.event !== "drive" || b.atMs - a.atMs >= 3 * 60000;
    if (!stopped) continue;
    const next = r[i + 1];
    if (next && next.litres < a.litres + MIN_REFUEL_L - 1) continue; // a single high reading: sloshing, not petrol
    out.push({ atMs: b.atMs, beforeL: a.litres, addedL: Math.min(rise, TANK_L - a.litres), pos: b.pos || a.pos });
  }
  return out;
}

/**
 * Pairs detected refuels with recorded fuel expenses (each used once, within FILL_MATCH_MS).
 * ZenMoney has only the day (an expense sits at noon), so two refuels on one day are told apart by litres:
 * an expense fits the refuel whose litres match its own litres, or its amount over the price expected there
 * (`expectedMdl[i]`: the estimate for refuel i, e.g. the country's price). Best pairs first (global greedy):
 * score = hours apart / 36 + relative litre error.
 */
export function matchFills(
  refuels: DetectedRefuel[],
  fills: FuelFill[],
  expectedMdl?: (number | null)[]
): { refuel: DetectedRefuel; fill: FuelFill | null }[] {
  const pairs: { i: number; f: FuelFill; score: number }[] = [];
  refuels.forEach((rf, i) => {
    for (const f of fills) {
      const dt = Math.abs(f.atMs - rf.atMs);
      if (dt > FILL_MATCH_MS) continue;
      if (f.priceMdl == null && f.amountMdl == null) continue;
      let litres: number | null = f.litres != null && f.litres > 0 ? f.litres : null;
      const exp = expectedMdl ? expectedMdl[i] : null;
      if (litres == null && f.amountMdl != null) {
        const p = f.priceMdl != null && f.priceMdl > 0 ? f.priceMdl : exp != null && exp > 0 ? exp : null;
        if (p) litres = f.amountMdl / p;
      }
      const litreErr = litres != null ? Math.min(2, Math.abs(litres - rf.addedL) / Math.max(rf.addedL, MIN_REFUEL_L)) : 0.5;
      pairs.push({ i, f, score: dt / FILL_MATCH_MS + litreErr });
    }
  });
  pairs.sort((a, b) => a.score - b.score);
  const out: { refuel: DetectedRefuel; fill: FuelFill | null }[] = refuels.map((rf) => ({ refuel: rf, fill: null }));
  const used = new Set<string>();
  for (const p of pairs) {
    if (out[p.i].fill || used.has(p.f.id)) continue;
    out[p.i].fill = p.f;
    used.add(p.f.id);
  }
  return out;
}

/** lei/L of a matched fill: its price, or what was paid over the litres added (when plausible). */
export function fillPrice(fill: FuelFill, addedL: number): { priceMdl: number; source: "fill" | "expense" } | null {
  if (fill.priceMdl != null && fill.priceMdl > 0) return { priceMdl: fill.priceMdl, source: "fill" };
  const litres = fill.litres != null && fill.litres > 0 ? fill.litres : addedL;
  if (fill.amountMdl != null && litres >= MIN_REFUEL_L) {
    const p = fill.amountMdl / litres;
    if (p >= 12 && p <= 60) return { priceMdl: Math.round(p * 1000) / 1000, source: "expense" };
  }
  return null;
}

/** Tank level before `atMs`, from the readings. */
function levelBefore(readings: TankReading[], atMs: number): number | null {
  let v: number | null = null;
  for (const x of readings) {
    if (x.atMs > atMs) break;
    v = x.litres;
  }
  return v;
}

/**
 * The average price over time. `initialMdl` prices the petrol already in the tank at the first reading.
 * Extra fills (recorded with litres + price but not seen in the readings) are added at their own time.
 */
export function runFuelTankLedger(params: {
  readings: TankReading[];
  refuels: PricedRefuel[];
  extraFills: FuelFill[];
  initialMdl: number;
}): TankPoint[] {
  const readings = params.readings.slice().sort((a, b) => a.atMs - b.atMs);
  const events: PricedRefuel[] = params.refuels.slice();
  for (const f of params.extraFills) {
    if (f.priceMdl == null || !(f.priceMdl > 0)) continue;
    const before = levelBefore(readings, f.atMs) ?? 0;
    const added = f.litres != null && f.litres > 0 ? f.litres : Math.max(0, TANK_L - before);
    events.push({
      atMs: f.atMs,
      beforeL: before,
      addedL: Math.min(added, TANK_L),
      priceMdl: f.priceMdl,
      source: "fill",
      country: null,
      note: "alimentare înregistrată",
      fill: f,
    });
  }
  events.sort((a, b) => a.atMs - b.atMs);
  const t0 = readings.length ? readings[0].atMs : events.length ? events[0].atMs : 0;
  const points: TankPoint[] = [{ atMs: t0, avgMdl: params.initialMdl, refuel: null }];
  let avg = params.initialMdl;
  for (const e of events) {
    const inTank = Math.max(0, Math.min(TANK_L, e.beforeL));
    const added = Math.max(0, e.addedL);
    if (added <= 0) continue;
    avg = (inTank * avg + added * e.priceMdl) / (inTank + added);
    points.push({ atMs: e.atMs, avgMdl: Math.round(avg * 1000) / 1000, refuel: e });
  }
  return points;
}

/** The tank point in force at `atMs` (the last one at or before it). */
export function tankAt(points: TankPoint[], atMs: number): TankPoint {
  let p = points[0];
  for (const x of points) {
    if (x.atMs <= atMs) p = x;
    else break;
  }
  return p;
}

/**
 * lei/L for a trip made of legs: each leg at the average when it started, weighted by its km
 * (a refuel during a stop prices the legs after it at the new mix).
 */
export function tripFuelPrice(points: TankPoint[], legs: { startMs: number; km: number }[], startMs: number): number {
  const total = legs.reduce((a, l) => a + Math.max(0, l.km), 0);
  if (!legs.length || total <= 0) return tankAt(points, startMs).avgMdl;
  let sum = 0;
  for (const l of legs) sum += Math.max(0, l.km) * tankAt(points, l.startMs).avgMdl;
  return sum / total;
}
