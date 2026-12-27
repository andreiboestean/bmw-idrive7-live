import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import zlib from "zlib";
import {
  MAX_SINGLE_LOG_BYTES,
  deleteCarLog,
  listCarLogs,
  readCarCommands,
  readCarLogContent,
  saveCarLog,
} from "@/lib/services/car-logs";

export const dynamic = "force-dynamic";

// Rate limiter local pentru POST loguri (max 15 cereri / minut / IP)
const logRateMap = new Map<string, { count: number; resetAt: number }>();

function checkLogRateLimit(ip: string, maxReqs = 15, windowSec = 60): boolean {
  const now = Date.now();
  const entry = logRateMap.get(ip);
  if (!entry || now > entry.resetAt) {
    logRateMap.set(ip, { count: 1, resetAt: now + windowSec * 1000 });
    return true;
  }
  if (entry.count >= maxReqs) return false;
  entry.count++;
  return true;
}

function verifyBearerToken(req: NextRequest): { ok: boolean; status?: number; error?: string } {
  const expectedToken = process.env.CAR_STATE_TOKEN;
  if (!expectedToken) {
    console.error("CAR_STATE_TOKEN nu este configurat în mediu!");
    return { ok: false, status: 500, error: "Server auth configuration missing" };
  }

  const authHeader =
    req.headers.get("authorization") || req.headers.get("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return { ok: false, status: 401, error: "Missing or malformed Authorization header" };
  }

  const token = authHeader.substring(7).trim();
  const tokenBuf = Buffer.from(token, "utf8");
  const expectedBuf = Buffer.from(expectedToken, "utf8");
  if (
    tokenBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(tokenBuf, expectedBuf)
  ) {
    return { ok: false, status: 401, error: "Invalid token" };
  }

  return { ok: true };
}

function formatEntries(entries: any[]): string {
  return entries
    .map((e) => {
      if (typeof e === "string") return e;
      if (!e || typeof e !== "object") return String(e ?? "");
      const t = e.t || e.at || e.ts || e.time || "";
      const lvl = e.lvl || e.level || "";
      const tag = e.tag || e.module || e.src || "";
      const msg = e.msg ?? e.message ?? JSON.stringify(e);
      const parts = [
        t ? `[${t}]` : null,
        lvl ? `[${String(lvl).toUpperCase()}]` : null,
        tag ? `[${tag}]` : null,
        String(msg),
      ].filter(Boolean);
      return parts.join(" ");
    })
    .join("\n");
}

export async function POST(req: NextRequest) {
  try {
    const ip =
      req.headers.get("x-forwarded-for") ||
      req.headers.get("x-real-ip") ||
      "local";
    if (!checkLogRateLimit(ip, 15, 60)) {
      return NextResponse.json(
        { ok: false, error: "Rate limit exceeded (max 15 log uploads/min)." },
        { status: 429 }
      );
    }

    const auth = verifyBearerToken(req);
    if (!auth.ok) {
      return NextResponse.json(
        { ok: false, error: auth.error },
        { status: auth.status || 401 }
      );
    }

    const rawBytes = Buffer.from(await req.arrayBuffer());
    if (rawBytes.length === 0) {
      return NextResponse.json(
        { ok: false, error: "Empty log payload" },
        { status: 400 }
      );
    }

    const contentEncoding = (
      req.headers.get("content-encoding") || ""
    ).toLowerCase();
    const isGzipMagic =
      rawBytes.length >= 2 && rawBytes[0] === 0x1f && rawBytes[1] === 0x8b;

    let decodedBuf = rawBytes;
    if (contentEncoding.includes("gzip") || isGzipMagic) {
      try {
        decodedBuf = zlib.gunzipSync(rawBytes, {
          maxOutputLength: MAX_SINGLE_LOG_BYTES,
        });
      } catch (e: any) {
        return NextResponse.json(
          { ok: false, error: "Invalid or oversized gzip payload" },
          { status: 400 }
        );
      }
    }

    const rawStr = decodedBuf.toString("utf-8");
    const contentType = (req.headers.get("content-type") || "").toLowerCase();
    const qp = req.nextUrl.searchParams;

    let id: string | undefined =
      qp.get("id") || req.headers.get("x-car-log-id") || undefined;
    let at: string | undefined = qp.get("at") || undefined;
    let app: string | null =
      qp.get("app") || req.headers.get("x-car-app") || null;
    let trigger: unknown =
      qp.get("trigger") || req.headers.get("x-car-trigger") || "unknown";
    let reason: string | null =
      qp.get("reason") || req.headers.get("x-car-reason") || null;
    let truncated = false;
    let stats: { upMin?: number | null; rssMb?: number | null } | null = null;
    let text = rawStr;

    const looksJson =
      contentType.includes("application/json") ||
      rawStr.trimStart().startsWith("{");

    if (looksJson) {
      try {
        const parsed = JSON.parse(rawStr);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          if (parsed.id) id = String(parsed.id);
          if (parsed.at) at = String(parsed.at);
          if (parsed.app || parsed.version) {
            app = String(parsed.app || parsed.version);
          }
          if (parsed.trigger) trigger = parsed.trigger;
          if (parsed.reason) reason = String(parsed.reason);
          if (typeof parsed.truncated === "boolean") {
            truncated = parsed.truncated;
          }
          if (parsed.stats && typeof parsed.stats === "object") {
            stats = {
              upMin:
                typeof parsed.stats.upMin === "number"
                  ? parsed.stats.upMin
                  : null,
              rssMb:
                typeof parsed.stats.rssMb === "number"
                  ? parsed.stats.rssMb
                  : null,
            };
          }

          if (typeof parsed.text === "string") {
            text = parsed.text;
          } else if (typeof parsed.raw === "string") {
            text = parsed.raw;
          } else if (typeof parsed.log === "string") {
            text = parsed.log;
          } else if (Array.isArray(parsed.lines)) {
            text = parsed.lines.map((l: unknown) => String(l ?? "")).join("\n");
          } else if (Array.isArray(parsed.entries)) {
            text = formatEntries(parsed.entries);
          } else {
            text = JSON.stringify(parsed, null, 2);
          }
        }
      } catch {
        // Dacă pare JSON dar e text brut (ex. JSONL pe mai multe linii), păstrăm rawStr ca atare
        text = rawStr;
      }
    }

    const { duplicate, ignored, meta } = saveCarLog({
      id,
      at,
      app,
      trigger,
      reason,
      text,
      truncated,
      stats,
    });

    return NextResponse.json({
      ok: true,
      id: meta.id,
      duplicate,
      ignored: Boolean(ignored),
      lines: meta.lines,
      errors: meta.errors,
      warnings: meta.warnings,
      bytes: meta.bytes,
    });
  } catch (err: any) {
    console.error("Eroare la procesarea logurilor mașinii:", err);
    return NextResponse.json(
      { ok: false, error: err.message || "Internal server error" },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get("id");
    const filter = (req.nextUrl.searchParams.get("filter") || "all").toLowerCase();
    const download = req.nextUrl.searchParams.get("download") === "1";

    if (id) {
      const found = readCarLogContent(id);
      if (!found) {
        return NextResponse.json(
          { ok: false, error: "Log not found" },
          { status: 404 }
        );
      }

      let content = found.text;
      if (filter === "error") {
        content = content
          .split(/\r?\n/)
          .filter((l) => /\b(error|err|fatal|exception|crash|uncaught)\b/i.test(l))
          .join("\n");
      } else if (filter === "warn") {
        content = content
          .split(/\r?\n/)
          .filter((l) =>
            /\b(error|err|fatal|exception|crash|uncaught|warn|warning)\b/i.test(l)
          )
          .join("\n");
      }

      if (download) {
        const safeName = `x5-mgu-${found.meta.at.slice(0, 19).replace(/[:T]/g, "-")}-${found.meta.trigger}.log`;
        return new NextResponse(content, {
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Content-Disposition": `attachment; filename="${safeName}"`,
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
          },
        });
      }

      return NextResponse.json(
        {
          ok: true,
          meta: found.meta,
          text: content,
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        logs: listCarLogs(),
        commands: readCarCommands(),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: any) {
    console.error("Eroare la citirea logurilor mașinii:", err);
    return NextResponse.json(
      { ok: false, error: err.message || "Internal server error" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json(
        { ok: false, error: "Lipsește parametrul id" },
        { status: 400 }
      );
    }
    const deleted = deleteCarLog(id);
    if (!deleted) {
      return NextResponse.json(
        { ok: false, error: "Log inexistent" },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true, logs: listCarLogs() });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err.message || "Eroare la ștergere" },
      { status: 500 }
    );
  }
}
