import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { DEMO_TRIP_POINTS } from "@/lib/demo-data";

export const dynamic = "force-dynamic";

/**
 * Punctele GPS REALE ale unei curse (pentru harta din portal).
 * - Pentru cursele noi (BMW Live >= 0.4.15/0.4.16 cu `trip.path`): returnează exact traseul GPS parcurs de mașină.
 * - Pentru cursele vechi (unde mașina a salvat doar punctul de plecare și cel de parcare): NU mai inventăm
 *   străzi prin OSRM (care alege scurtături diferite de traseul real), ci returnăm strict punctele reale salvate
 *   cu `endpointsOnly: true` (afișate pe hartă ca pini Plecare → Sosire cu linie punctată discretă).
 */
function num(v: string | null): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function validCoord(lat: unknown, lon: unknown): boolean {
  return (
    typeof lat === "number" &&
    typeof lon === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    !(lat === 0 && lon === 0) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lon) <= 180
  );
}

export async function GET(request: Request) {
  try {
    if (process.env.DEMO_MODE === "true") {
      return NextResponse.json({
        ok: true,
        points: DEMO_TRIP_POINTS,
        breadcrumbCount: DEMO_TRIP_POINTS.length,
        endpointsOnly: false,
      });
    }
    const url = new URL(request.url);
    const startMs = new Date(url.searchParams.get("startAt") || "").getTime();
    const endMs = new Date(url.searchParams.get("endAt") || "").getTime();
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      return NextResponse.json({ ok: false, error: "Interval invalid." }, { status: 400 });
    }

    const fromLat = num(url.searchParams.get("fromLat"));
    const fromLon = num(url.searchParams.get("fromLon"));
    const toLat = num(url.searchParams.get("toLat"));
    const toLon = num(url.searchParams.get("toLon"));

    // Fereastră strânsă [-45s, +15s] ca să nu preia coordonate de la alte curse apropiate în timp
    const rows = await prisma.vehicleState.findMany({
      where: {
        at: { gte: new Date(startMs - 45000), lte: new Date(endMs + 15000) },
      },
      orderBy: { at: "asc" },
      select: { at: true, latitude: true, longitude: true, rawJson: true },
      take: 600,
    });

    const pts: [number, number][] = [];
    let breadcrumbCount = 0;
    const push = (lat: number, lon: number) => {
      if (!validCoord(lat, lon)) return;
      const last = pts[pts.length - 1];
      if (last && Math.abs(last[0] - lat) < 8e-5 && Math.abs(last[1] - lon) < 8e-5) return;
      pts.push([lat, lon]);
    };

    if (fromLat != null && fromLon != null) push(fromLat, fromLon);

    for (const r of rows) {
      const rMs = r.at.getTime();
      let raw: any = null;
      try {
        raw = JSON.parse(r.rawJson);
      } catch {}

      const t = raw?.trip;
      if (rMs >= startMs - 5000 && rMs <= endMs + 5000 && t) {
        if (t.from && validCoord(t.from.lat, t.from.lon)) push(t.from.lat, t.from.lon);
        if (Array.isArray(t.path) && t.path.length > 0) {
          for (const p of t.path) {
            if (Array.isArray(p) && validCoord(p[0], p[1])) {
              push(p[0], p[1]);
              breadcrumbCount++;
            } else if (p && validCoord(p.lat, p.lon)) {
              push(p.lat, p.lon);
              breadcrumbCount++;
            }
          }
        }
      }

      if (r.latitude != null && r.longitude != null) {
        if (rMs >= startMs - 5000 || pts.length === 0) {
          push(r.latitude, r.longitude);
        }
      }

      if (rMs >= startMs - 5000 && rMs <= endMs + 5000 && t?.to && validCoord(t.to.lat, t.to.lon)) {
        push(t.to.lat, t.to.lon);
      }
    }

    if (toLat != null && toLon != null) push(toLat, toLon);

    const hasRealTrack = breadcrumbCount >= 3 && pts.length >= 3;

    return NextResponse.json({
      ok: true,
      points: pts,
      markers: pts,
      estimated: false,
      endpointsOnly: !hasRealTrack,
      source: rows.length,
    });
  } catch {
    return NextResponse.json({ ok: false, error: "Nu pot citi traseul." }, { status: 500 });
  }
}
