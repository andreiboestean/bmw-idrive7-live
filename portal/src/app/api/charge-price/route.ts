import { NextRequest, NextResponse } from "next/server";
import { setChargeOverride } from "@/lib/services/country-prices";

export const dynamic = "force-dynamic";

const CURRENCIES = new Set(["MDL", "EUR", "RON", "USD", "UAH"]);

/**
 * Price of one charging session, typed by hand (a public station, a hotel...): POST { id, price, currency }.
 * price null (or DELETE ?id=) goes back to the automatic price (home tariff / per-country estimate).
 * Web only (behind the SSO), not on the car's :8091 path list.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const id = String(body?.id || "");
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
      return NextResponse.json({ ok: false, error: "id invalid" }, { status: 400 });
    }
    const currency = String(body?.currency || "MDL").toUpperCase();
    if (!CURRENCIES.has(currency)) {
      return NextResponse.json({ ok: false, error: "monedă necunoscută" }, { status: 400 });
    }
    let price: number | null = null;
    if (body?.price !== null && body?.price !== undefined && body?.price !== "") {
      price = Number(String(body.price).replace(",", "."));
      if (!Number.isFinite(price) || price < 0 || price > 100) {
        return NextResponse.json({ ok: false, error: "preț invalid" }, { status: 400 });
      }
    }
    const saved = await setChargeOverride(id, price, currency);
    return NextResponse.json({ ok: true, override: saved });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "error" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id") || "";
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
    return NextResponse.json({ ok: false, error: "id invalid" }, { status: 400 });
  }
  await setChargeOverride(id, null, "MDL");
  return NextResponse.json({ ok: true });
}
