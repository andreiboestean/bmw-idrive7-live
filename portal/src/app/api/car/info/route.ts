import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import zlib from "zlib";
import { getCarInfo } from "@/lib/services/car-info";
import { series, startFxBackfill, type HistoryKind } from "@/lib/services/price-history";

export const dynamic = "force-dynamic";

const rateMap = new Map<string, { count: number; resetAt: number }>();

function checkInfoRate(ip: string, maxReqs = 20, windowSec = 60): boolean {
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

const HISTORY_KINDS: HistoryKind[] = ["petrol", "power", "fx"];

/**
 * On-demand Briefing (Weather + BNM + ANRE) & MD-RO Borders endpoint for ab_x5live on BMW HU_MGU (:8091).
 * Cached on VM102 so the car never polls external APIs and downloads ~1 KB gzipped only when tab is opened.
 */
export async function GET(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for") || req.headers.get("x-real-ip") || "local";
  if (!checkInfoRate(ip, 20, 60)) {
    return NextResponse.json({ ok: false, error: "Rate limit" }, { status: 429 });
  }
  const auth = verifyBearer(req);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status || 401 });
  }

  // ?h=petrol|power|fx: one price chart (~1 KB gzipped), asked for only when the driver taps the price
  const h = req.nextUrl.searchParams.get("h");
  if (h !== null) {
    if (!HISTORY_KINDS.includes(h as HistoryKind)) {
      return NextResponse.json({ ok: false, error: "Unknown history" }, { status: 400 });
    }
    if (h === "fx") startFxBackfill();
    const body = series(h as HistoryKind);
    return respond(req, JSON.stringify(body), JSON.stringify(body));
  }

  const info = await getCarInfo();
  return respond(req, JSON.stringify(info), JSON.stringify({ ...info, updatedAt: "" }));
}

/** gzip when accepted, ETag over etagBody (304 when it matches), never cached by proxies. */
function respond(req: NextRequest, payload: string, etagBody: string): NextResponse {
  const etag = `"${crypto.createHash("sha256").update(etagBody).digest("hex").slice(0, 16)}"`;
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
