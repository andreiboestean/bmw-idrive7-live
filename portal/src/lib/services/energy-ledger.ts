/**
 * Chronological LIFO Battery Energy Ledger (kWh) for BMW X5 xDrive45e.
 *
 * Tracks exact layers of free (0 lei/kWh, e.g. work) vs paid (ANRE tariff, e.g. home)
 * energy stored inside the HV battery (21.6 kWh net):
 * - Charging at a free location pushes a FREE layer of added kWh onto the stack.
 * - Charging at a paid location pushes a PAID layer of added kWh onto the stack.
 * - Driving consumes from the top of the stack (LIFO): you get exactly as many kWh/km
 *   free as you charged free, and once those are used up, remaining kWh/km automatically
 *   bill at the paid tariff (including mixed trips that cross the boundary).
 * - Each paid layer keeps its own price (home ANRE tariff, a public station abroad, a price typed by hand).
 * - A trip that ends with more charge than it started with (the engine charged the battery, or long
 *   regeneration) pushes an ENGINE layer at 0 lei/kWh: that energy was paid for with the trip's petrol,
 *   so it is not billed again when a later trip uses it.
 */

export interface LedgerChargeEvent {
  id: string;
  atMs: number;
  socStartPct: number | null;
  socEndPct: number | null;
  kwhAdded: number;
  free: boolean;
  priceKwh: number;
}

export interface LedgerTripEvent {
  id: string;
  atMs: number;
  socStartPct: number | null;
  socEndPct: number | null;
  kwhUsed: number;
  electricKm: number | null;
}

export interface LedgerEngineEvent {
  id: string;
  atMs: number; // end of the trip
  kwhAdded: number;
}

export interface TripEnergyAllocation {
  freeKwh: number;
  paidKwh: number;
  engineKwh: number;
  freeElectricKm: number | null;
  paidElectricKm: number | null;
  electricCostMdl: number | null;
  effectiveKwhPrice: number;
  chargedAtWork: boolean;
  energySource: "free" | "paid" | "engine" | "mixed" | "none";
}

export interface BatteryEnergyPool {
  freeKwh: number;
  paidKwh: number;
  engineKwh: number;
  totalKwh: number;
  freePct: number;
  paidPct: number;
  enginePct: number;
  topPriceKwh: number; // lei/kWh of the next kWh a trip will use (top of the stack)
  avgPriceKwh: number; // lei/kWh, average of everything in the battery
  freeRangeKm: number | null;
  paidRangeKm: number | null;
  nextFreeKwh: number; // kWh gratis imediat disponibili pe vârful stivei
}

interface EnergyLayer {
  free: boolean;
  engine: boolean;
  kwh: number;
  price: number;
}

const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;

export function runBatteryEnergyLedger(params: {
  batteryNetKwh: number;
  defaultPaidPrice: number;
  charges: LedgerChargeEvent[];
  trips: LedgerTripEvent[];
  engines?: LedgerEngineEvent[];
  currentSocPct: number | null;
  currentElectricRangeKm: number | null;
}): {
  allocations: Map<string, TripEnergyAllocation>;
  pool: BatteryEnergyPool;
} {
  const {
    batteryNetKwh,
    defaultPaidPrice,
    charges,
    trips,
    currentSocPct,
    currentElectricRangeKm,
  } = params;

  type TimelineEvent =
    | { kind: "charge"; atMs: number; data: LedgerChargeEvent }
    | { kind: "trip"; atMs: number; data: LedgerTripEvent }
    | { kind: "engine"; atMs: number; data: LedgerEngineEvent };

  const timeline: TimelineEvent[] = [];
  for (const c of charges) {
    if (c.kwhAdded > 0.05) {
      timeline.push({ kind: "charge", atMs: c.atMs, data: c });
    }
  }
  for (const t of trips) {
    timeline.push({ kind: "trip", atMs: t.atMs, data: t });
  }
  for (const e of params.engines || []) {
    if (e.kwhAdded > 0.05) timeline.push({ kind: "engine", atMs: e.atMs, data: e });
  }
  // Chronological order; if same timestamp, charge precedes trip
  timeline.sort((a, b) => a.atMs - b.atMs || (a.kind === "charge" ? -1 : 1));

  const stack: EnergyLayer[] = [];

  const stackTotal = () => stack.reduce((acc, l) => acc + l.kwh, 0);

  const pushLayer = (free: boolean, kwh: number, price: number, engine = false) => {
    if (kwh <= 1e-6) return;
    const top = stack.length ? stack[stack.length - 1] : null;
    if (top && top.free === free && top.engine === engine && Math.abs(top.price - price) < 0.01) {
      top.kwh += kwh;
    } else {
      stack.push({ free, engine, kwh, price });
    }
  };

  const trimTop = (amount: number) => {
    let rem = amount;
    while (rem > 1e-6 && stack.length) {
      const top = stack[stack.length - 1];
      const take = Math.min(top.kwh, rem);
      top.kwh -= take;
      rem -= take;
      if (top.kwh <= 1e-6) stack.pop();
    }
  };

  const trimBottomTo = (maxKwh: number) => {
    let excess = stackTotal() - maxKwh;
    while (excess > 1e-6 && stack.length) {
      const bot = stack[0];
      const take = Math.min(bot.kwh, excess);
      bot.kwh -= take;
      excess -= take;
      if (bot.kwh <= 1e-6) stack.shift();
    }
  };

  const syncToSoc = (socPct: number | null) => {
    if (socPct == null || !isFinite(socPct)) return;
    const target = Math.max(0, Math.min(batteryNetKwh, (socPct / 100) * batteryNetKwh));
    const cur = stackTotal();
    if (cur > target + 0.35) {
      // Consum neînregistrat între curse (preîncălzire / climatizare în parcare)
      trimTop(cur - target);
    } else if (target > cur + 0.8) {
      // Energie existentă / încărcare anterioară neînregistrată -> implicit plătită
      pushLayer(false, target - cur, defaultPaidPrice);
    }
  };

  const consumeTop = (kwh: number) => {
    let rem = kwh;
    let freeUsed = 0;
    let paidUsed = 0;
    let engineUsed = 0;
    let paidCost = 0;

    while (rem > 1e-6 && stack.length) {
      const top = stack[stack.length - 1];
      const take = Math.min(top.kwh, rem);
      top.kwh -= take;
      rem -= take;
      if (top.free) {
        freeUsed += take;
      } else if (top.engine) {
        engineUsed += take;
      } else {
        paidUsed += take;
        paidCost += take * top.price;
      }
      if (top.kwh <= 1e-6) stack.pop();
    }
    if (rem > 1e-6) {
      paidUsed += rem;
      paidCost += rem * defaultPaidPrice;
    }
    return { freeUsed, paidUsed, engineUsed, paidCost };
  };

  let initialized = false;
  const allocations = new Map<string, TripEnergyAllocation>();

  for (const ev of timeline) {
    if (ev.kind === "engine") {
      // the trip just ended above its starting charge: that energy came from its petrol
      pushLayer(false, ev.data.kwhAdded, 0, true);
      trimBottomTo(batteryNetKwh);
      initialized = true;
      continue;
    }
    if (ev.kind === "charge") {
      const c = ev.data;
      if (!initialized && c.socStartPct != null && c.socStartPct > 0) {
        pushLayer(false, (c.socStartPct / 100) * batteryNetKwh, defaultPaidPrice);
        initialized = true;
      } else {
        syncToSoc(c.socStartPct);
        initialized = true;
      }
      pushLayer(c.free, c.kwhAdded, c.free ? 0 : c.priceKwh);
      trimBottomTo(batteryNetKwh);
    } else {
      const t = ev.data;
      if (!initialized && t.socStartPct != null && t.socStartPct > 0) {
        pushLayer(false, (t.socStartPct / 100) * batteryNetKwh, defaultPaidPrice);
        initialized = true;
      } else {
        syncToSoc(t.socStartPct);
        initialized = true;
      }

      if (t.kwhUsed <= 1e-6) {
        allocations.set(t.id, {
          freeKwh: 0,
          paidKwh: 0,
          engineKwh: 0,
          freeElectricKm: t.electricKm != null ? 0 : null,
          paidElectricKm: t.electricKm != null ? r1(t.electricKm) : null,
          electricCostMdl: null,
          effectiveKwhPrice: defaultPaidPrice,
          chargedAtWork: false,
          energySource: "none",
        });
        continue;
      }

      const { freeUsed, paidUsed, engineUsed, paidCost } = consumeTop(t.kwhUsed);
      const totalUsed = freeUsed + paidUsed + engineUsed;
      const freeShare = totalUsed > 0 ? freeUsed / totalUsed : 0;

      const freeElectricKm =
        t.electricKm != null ? r1(t.electricKm * freeShare) : null;
      const paidElectricKm =
        t.electricKm != null && freeElectricKm != null
          ? r1(Math.max(0, t.electricKm - freeElectricKm))
          : null;

      let energySource: "free" | "paid" | "engine" | "mixed" | "none" = "none";
      const parts = [freeUsed >= 0.05, paidUsed >= 0.05, engineUsed >= 0.05].filter(Boolean).length;
      if (parts > 1) {
        energySource = "mixed";
      } else if (freeUsed >= 0.05) {
        energySource = "free";
      } else if (paidUsed >= 0.05) {
        energySource = "paid";
      } else if (engineUsed >= 0.05) {
        energySource = "engine";
      }

      allocations.set(t.id, {
        freeKwh: r2(freeUsed),
        paidKwh: r2(paidUsed),
        engineKwh: r2(engineUsed),
        freeElectricKm,
        paidElectricKm,
        electricCostMdl: r1(paidCost),
        effectiveKwhPrice: totalUsed > 0 ? r2(paidCost / totalUsed) : defaultPaidPrice,
        chargedAtWork: energySource === "free",
        energySource,
      });
    }
  }

  // Sincronizăm stiva finală cu SoC-ul live curent al mașinii
  if (currentSocPct != null) {
    syncToSoc(currentSocPct);
  }

  let freeKwh = 0;
  let paidKwh = 0;
  let engineKwh = 0;
  let valueMdl = 0;
  for (const l of stack) {
    if (l.free) freeKwh += l.kwh;
    else if (l.engine) engineKwh += l.kwh;
    else {
      paidKwh += l.kwh;
      valueMdl += l.kwh * l.price;
    }
  }
  const totalKwh = freeKwh + paidKwh + engineKwh;
  const freePct = totalKwh > 0.05 ? Math.round((freeKwh / totalKwh) * 100) : 0;
  const enginePct = totalKwh > 0.05 ? Math.round((engineKwh / totalKwh) * 100) : 0;
  const paidPct = totalKwh > 0.05 ? Math.max(0, 100 - freePct - enginePct) : 0;

  // Câți kWh gratis sunt imediat pe vârful stivei (disponibili primii la următoarele deplasări)
  const topLayer = stack.length ? stack[stack.length - 1] : null;
  const nextFreeKwh = topLayer && topLayer.free ? r1(topLayer.kwh) : 0;
  const topPriceKwh = topLayer ? (topLayer.free || topLayer.engine ? 0 : r2(topLayer.price)) : defaultPaidPrice;
  const avgPriceKwh = totalKwh > 0.05 ? r2(valueMdl / totalKwh) : defaultPaidPrice;

  let freeRangeKm: number | null = null;
  let paidRangeKm: number | null = null;
  if (currentElectricRangeKm != null && totalKwh > 0.05) {
    freeRangeKm = Math.round(currentElectricRangeKm * (freeKwh / totalKwh));
    paidRangeKm = Math.max(0, Math.round(currentElectricRangeKm * (paidKwh / totalKwh)));
  }

  return {
    allocations,
    pool: {
      freeKwh: r1(freeKwh),
      paidKwh: r1(paidKwh),
      engineKwh: r1(engineKwh),
      totalKwh: r1(totalKwh),
      freePct,
      paidPct,
      enginePct,
      topPriceKwh,
      avgPriceKwh,
      freeRangeKm,
      paidRangeKm,
      nextFreeKwh,
    },
  };
}
