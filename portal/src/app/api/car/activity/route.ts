import { NextRequest, NextResponse } from "next/server";
import { carActivity } from "@/lib/services/car-logs";

export const dynamic = "force-dynamic";

// Doar din interfața web (Authelia); nu e în lista Caddy :8091 a mașinii.
export async function GET(req: NextRequest) {
  const raw = Number(req.nextUrl.searchParams.get("limit") || 60);
  const limit = Number.isFinite(raw) ? Math.max(1, Math.min(200, Math.round(raw))) : 60;
  try {
    return NextResponse.json({ ok: true, items: carActivity(limit) });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: "Nu pot citi logurile." }, { status: 500 });
  }
}
