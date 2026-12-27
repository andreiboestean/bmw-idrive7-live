import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { checkRateLimit } from "@/lib/security/rate-limiter";

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1. Rate Limiting on /api/* routes (separate read vs mutation budgets)
  if (pathname.startsWith("/api/")) {
    const forwardedFor = request.headers.get("x-forwarded-for");
    const ip = forwardedFor ? forwardedFor.split(",")[0].trim() : "127.0.0.1";

    const rateLimit = checkRateLimit(ip, request.method);
    if (!rateLimit.success) {
      return new NextResponse(
        JSON.stringify({
          error: "Rate limit exceeded. Please try again shortly.",
          retryAfterSeconds: rateLimit.reset,
        }),
        {
          status: 429,
          headers: {
            "Content-Type": "application/json",
            "Retry-After": String(rateLimit.reset),
            "X-RateLimit-Limit": String(rateLimit.limit),
            "X-RateLimit-Remaining": "0",
          },
        }
      );
    }
  }

  // 2. Optional Cloudflare Zero Trust Access Identity Check (enforced only when ALLOWED_EMAIL is configured)
  const cfEmail = request.headers.get("cf-access-authenticated-user-email");
  const isProduction = process.env.NODE_ENV === "production";
  const allowedEmail = (
    process.env.CLOUDFLARE_ACCESS_ALLOWED_EMAIL ||
    process.env.ALLOWED_EMAIL ||
    ""
  ).trim();

  if (
    isProduction &&
    allowedEmail &&
    !pathname.startsWith("/_next/") &&
    !pathname.startsWith("/favicon.ico")
  ) {
    if (cfEmail && cfEmail.toLowerCase() !== allowedEmail.toLowerCase()) {
      return new NextResponse(
        JSON.stringify({
          error: "Access Forbidden: Cloudflare Zero Trust identity mismatch.",
        }),
        { status: 403, headers: { "Content-Type": "application/json" } }
      );
    }
  }

  // 3. OWASP Top 10:2025 hardened security headers
  const response = NextResponse.next();
  const scriptSrc = isProduction
    ? "'self' 'unsafe-inline'"
    : "'self' 'unsafe-eval' 'unsafe-inline'";
  const frameAncestors = (process.env.FRAME_ANCESTORS || "'self'").trim();

  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  response.headers.set("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  response.headers.set("X-DNS-Prefetch-Control", "off");
  if (isProduction) {
    response.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  response.headers.set(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      `script-src ${scriptSrc}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: https:",
      "font-src 'self' data:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-src 'self' https://maps.google.com https://www.google.com",
      "connect-src 'self' https://data-api.ecb.europa.eu https://api.frankfurter.app",
      `frame-ancestors ${frameAncestors}`,
    ].join("; ") + ";"
  );

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons/|manifest.json).*)"],
};
