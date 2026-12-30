import { NextRequest, NextResponse } from "next/server";
import {
  AppSettings,
  getHomePowerPrice,
  getLiveSettings,
  readPlacesSync,
  readSettingsSync,
  writeSettingsSync,
} from "@/lib/services/anre-prices";
import { DEFAULT_VEHICLE_LOOK, sanitizeVehicleLook } from "@/lib/vehicle-look";
import { DEFAULT_UI_STYLE, normalizeUiStyle } from "@/lib/ui-style";

export const dynamic = "force-dynamic";

function withHomePower(s: AppSettings) {
  const hp = getHomePowerPrice(s.powerCostMdl, readPlacesSync());
  return {
    ...s,
    homePowerCostMdl: hp.priceMdl,
    homePowerVatPct: hp.vatPct,
  };
}

export async function GET(req: NextRequest) {
  try {
    const force = req.nextUrl.searchParams.get("refresh") === "1";
    const data = await getLiveSettings(force);
    return NextResponse.json({ success: true, data: withHomePower(data) });
  } catch (err: any) {
    return NextResponse.json({
      success: true,
      data: withHomePower(readSettingsSync()),
      fallback: true,
    });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    if (body.action === "refresh_anre") {
      const current = readSettingsSync();
      writeSettingsSync({ ...current, autoUpdateAnre: true });
      const refreshed = await getLiveSettings(true);
      return NextResponse.json({ success: true, data: withHomePower(refreshed) });
    }

    const existing = readSettingsSync();

    // only known fields (no mass assignment): prices are numbers in a sane range, or null to go back to ANRE
    const price = (v: unknown, max: number): number | null | undefined => {
      if (v === undefined) return undefined;
      if (v === null || v === "") return null;
      const n = Number(String(v).replace(",", "."));
      return Number.isFinite(n) && n > 0 && n <= max ? Math.round(n * 1000) / 1000 : undefined;
    };
    const pump = price(body.fuelPumpMdl, 200);
    const CURR = new Set(["MDL", "EUR", "RON", "USD", "UAH"]);
    let away = existing.awayKwhPrices;
    if (body.awayKwhPrices && typeof body.awayKwhPrices === "object") {
      away = { ...(existing.awayKwhPrices || {}) };
      for (const k of ["ro", "bg", "gr", "default"]) {
        const e = body.awayKwhPrices[k];
        if (e === null) { delete away[k]; continue; }
        if (!e || typeof e !== "object") continue;
        const p = price(e.price, 100);
        const c = String(e.currency || "").toUpperCase();
        if (p && CURR.has(c)) away[k] = { price: p, currency: c };
      }
    }

    const vehicleLook =
      body.vehicleLook && typeof body.vehicleLook === "object"
        ? sanitizeVehicleLook(body.vehicleLook, existing.vehicleLook || DEFAULT_VEHICLE_LOOK)
        : existing.vehicleLook || { ...DEFAULT_VEHICLE_LOOK };

    const uiStyle =
      body.uiStyle !== undefined
        ? normalizeUiStyle(body.uiStyle)
        : normalizeUiStyle(existing.uiStyle || DEFAULT_UI_STYLE);

    const updated = {
      ...existing,
      vehicleLook,
      uiStyle,
      fuelPumpMdl: pump === undefined ? existing.fuelPumpMdl ?? null : pump,
      awayKwhPrices: away,
      powerCostMdl:
        typeof body.powerCostMdl === "number" && !isNaN(body.powerCostMdl)
          ? body.powerCostMdl
          : parseFloat(body.powerCostMdl) || existing.powerCostMdl,
      fuelCostMdl:
        typeof body.fuelCostMdl === "number" && !isNaN(body.fuelCostMdl)
          ? body.fuelCostMdl
          : parseFloat(body.fuelCostMdl) || existing.fuelCostMdl,
      monthlyElectricKm:
        typeof body.monthlyElectricKm === "number" && !isNaN(body.monthlyElectricKm)
          ? body.monthlyElectricKm
          : parseInt(body.monthlyElectricKm, 10) || existing.monthlyElectricKm,
      workChargeSharePct:
        typeof body.workChargeSharePct === "number" && !isNaN(body.workChargeSharePct)
          ? Math.max(0, Math.min(100, body.workChargeSharePct))
          : existing.workChargeSharePct ?? 80,
      autoUpdateAnre:
        typeof body.autoUpdateAnre === "boolean"
          ? body.autoUpdateAnre
          : existing.autoUpdateAnre,
      updatedAt: new Date().toISOString(),
    };

    writeSettingsSync(updated);

    return NextResponse.json({ success: true, data: withHomePower(updated) });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Eroare la salvarea setărilor." },
      { status: 500 }
    );
  }
}
