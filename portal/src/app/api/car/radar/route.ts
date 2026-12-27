import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import zlib from "zlib";
import { addCustomCamera, getRadarDataset, MAX_MGU_CAMERAS, setCameraMuted } from "@/lib/services/radar-cameras";

export const dynamic = "force-dynamic";

const rateMap = new Map<string, { count: number; resetAt: number }>();

function checkRadarRate(ip: string, maxReqs = 20, windowSec = 60): boolean {
  const now = Date.now();
  const cur = rateMap.get(ip);
  if (!cur || now > cur.resetAt) {
    rateMap.set(ip, { count: 1, resetAt: now + windowSec * 1000 });
    return true;
  }
  if (cur.count >= maxReqs) return false;
  cur.count++;
  return true;
}

function verifyBearer(req: NextRequest): { ok: boolean; status?: number; error?: string } {
  const expected = process.env.CAR_STATE_TOKEN;
  if (!expected) return { ok: false, status: 500, error: "Server auth missing" };
  const auth = req.headers.get("authorization") || req.headers.get("Authorization");
  if (!auth || !auth.startsWith("Bearer ")) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }
  const token = auth.slice(7).trim();
  const a = Buffer.from(token, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, status: 401, error: "Invalid token" };
  }
  return { ok: true };
}

/**
 * Compact camera sync endpoint for ab_x5radar on BMW HU_MGU over Tailscale (:8091).
 * Returns only active (non-muted) cameras in a compact format (~9 KB gzipped).
 */
export async function GET(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for") || req.headers.get("x-real-ip") || "local";
  if (!checkRadarRate(ip, 20, 60)) {
    return NextResponse.json({ ok: false, error: "Rate limit" }, { status: 429 });
  }
  const auth = verifyBearer(req);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status || 401 });
  }

  const ds = getRadarDataset();
  const active = ds.cameras
    .filter((c) => !c.muted)
    .slice(0, MAX_MGU_CAMERAS)
    .map((c) => {
      const item: Record<string, any> = {
        id: c.id,
        lat: Math.round(c.lat * 1e5) / 1e5,
        lon: Math.round(c.lon * 1e5) / 1e5,
        lim: c.limit,
        fam: c.family === "mobile" ? "m" : "f",
        t: c.type,
        hdg: c.heading != null ? Math.round(c.heading) : null,
        dt: c.dirType || 0,
        rear: c.rear ? 1 : 0,
        reg: c.region,
      };
      if (c.model) item.m = String(c.model).slice(0, 32);
      return item;
    });

  const payload = JSON.stringify({
    v: 1,
    updatedAt: ds.updatedAt,
    count: active.length,
    cameras: active,
  });
  const etag = `"${crypto.createHash("sha256").update(payload).digest("hex").slice(0, 16)}"`;
  if (req.headers.get("if-none-match") === etag) {
    return new NextResponse(null, { status: 304, headers: { ETag: etag, "Cache-Control": "no-store" } });
  }

  const acceptEnc = (req.headers.get("accept-encoding") || "").toLowerCase();
  if (acceptEnc.includes("gzip")) {
    const gz = zlib.gzipSync(Buffer.from(payload, "utf-8"));
    return new NextResponse(gz, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Encoding": "gzip",
        ETag: etag,
        "Cache-Control": "no-store",
      },
    });
  }

  return new NextResponse(payload, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ETag: etag,
      "Cache-Control": "no-store",
    },
  });
}

/**
 * Allows the car's iDrive "+ Camera" button to add a custom camera at current GPS + heading.
 */
export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for") || req.headers.get("x-real-ip") || "local";
  if (!checkRadarRate(ip, 10, 60)) {
    return NextResponse.json({ ok: false, error: "Rate limit" }, { status: 429 });
  }
  const auth = verifyBearer(req);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status || 401 });
  }

  try {
    const body = await req.json();
    if (body && (body.action === "mute" || body.action === "unmute") && typeof body.id === "string") {
      setCameraMuted(body.id, body.action === "mute");
      return NextResponse.json({ ok: true, id: body.id, muted: body.action === "mute" });
    }
    const added = addCustomCamera({
      lat: body.lat,
      lon: body.lon,
      limit: body.limit,
      type: body.type || "Cameră viteză",
      family: body.family === "mobile" ? "mobile" : "fixed",
      heading: body.heading,
      note: body.note || "Adăugată din iDrive",
    });
    return NextResponse.json({ ok: true, id: added.id });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err.message || "Invalid payload" }, { status: 400 });
  }
}
