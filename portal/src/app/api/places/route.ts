import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import {
  readPlacesSync,
  writePlacesSync,
  SavedPlace,
} from "@/lib/services/anre-prices";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    { ok: true, places: readPlacesSync() },
    { headers: { "Cache-Control": "no-store" } }
  );
}

function parseVatPct(v: unknown): number | undefined {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 50) return undefined;
  return Math.round(v * 100) / 100;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const places = readPlacesSync();

    // Update existing place by id (toggle freeCharging, vatPct, or rename)
    if (body.id) {
      const idx = places.findIndex((p) => p.id === body.id);
      if (idx !== -1) {
        const nextVat = parseVatPct(body.vatPct);
        places[idx] = {
          ...places[idx],
          name: typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 50) : places[idx].name,
          radiusM: typeof body.radiusM === "number" && body.radiusM >= 30 && body.radiusM <= 2000 ? Math.round(body.radiusM) : places[idx].radiusM,
          freeCharging: typeof body.freeCharging === "boolean" ? body.freeCharging : places[idx].freeCharging,
          vatPct: nextVat !== undefined ? nextVat : places[idx].vatPct ?? 0,
        };
        writePlacesSync(places);
        return NextResponse.json({ ok: true, places });
      }
    }

    // Add new place
    const name = String(body.name || "").trim().slice(0, 50);
    const lat = Number(body.lat);
    const lon = Number(body.lon);
    const radiusM = Number(body.radiusM) || 200;
    const freeCharging = Boolean(body.freeCharging);
    const vatPct = freeCharging ? 0 : parseVatPct(body.vatPct) ?? 0;

    if (!name || isNaN(lat) || isNaN(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      return NextResponse.json(
        { ok: false, error: "Completează numele și coordonate valide." },
        { status: 400 }
      );
    }

    if (places.length >= 50) {
      return NextResponse.json(
        { ok: false, error: "Ai atins limita de 50 de locuri salvate." },
        { status: 400 }
      );
    }

    const newPlace: SavedPlace = {
      id: crypto.randomUUID().slice(0, 8),
      name,
      lat: Math.round(lat * 100000) / 100000,
      lon: Math.round(lon * 100000) / 100000,
      radiusM: Math.max(30, Math.min(2000, Math.round(radiusM))),
      freeCharging,
      vatPct,
    };

    places.push(newPlace);
    writePlacesSync(places);
    return NextResponse.json({ ok: true, places });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err.message || "Eroare la salvarea locului." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json({ ok: false, error: "Lipsește id." }, { status: 400 });
    }
    const places = readPlacesSync().filter((p) => p.id !== id);
    writePlacesSync(places);
    return NextResponse.json({ ok: true, places });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err.message || "Eroare la ștergere." },
      { status: 500 }
    );
  }
}
