import { headers } from "next/headers";
import prisma from "@/lib/prisma";

export interface SecurityUserContext {
  email: string;
  source: "cloudflare_access" | "reverse_proxy" | "local_session" | "development_bypass";
  ip: string;
  authenticated: boolean;
}

export async function getSecurityUserContext(): Promise<SecurityUserContext> {
  const reqHeaders = headers();
  const cfEmail = reqHeaders.get("cf-access-authenticated-user-email");
  const remoteEmail = reqHeaders.get("remote-email") || reqHeaders.get("remote-user");
  const forwardedFor = reqHeaders.get("x-forwarded-for");
  const realIp =
    reqHeaders.get("x-real-ip") ||
    (forwardedFor ? forwardedFor.split(",")[0].trim() : "127.0.0.1");

  const allowedEmail = (
    process.env.CLOUDFLARE_ACCESS_ALLOWED_EMAIL ||
    process.env.ALLOWED_EMAIL ||
    ""
  ).trim();

  if (cfEmail) {
    const isOwner = !allowedEmail || cfEmail.toLowerCase() === allowedEmail.toLowerCase();
    return {
      email: cfEmail,
      source: "cloudflare_access",
      ip: realIp,
      authenticated: isOwner,
    };
  }

  if (remoteEmail) {
    const isOwner = !allowedEmail || remoteEmail.toLowerCase() === allowedEmail.toLowerCase();
    return {
      email: remoteEmail,
      source: "reverse_proxy",
      ip: realIp,
      authenticated: isOwner,
    };
  }

  if (process.env.NODE_ENV !== "production") {
    return {
      email: allowedEmail || "dev@localhost",
      source: "development_bypass",
      ip: realIp,
      authenticated: true,
    };
  }

  return {
    email: "owner@local",
    source: "local_session",
    ip: realIp,
    authenticated: !allowedEmail,
  };
}

export async function logSecurityAudit(action: string, details?: string) {
  try {
    const user = await getSecurityUserContext();
    await prisma.securityAuditLog.create({
      data: {
        userEmail: user.email,
        ipAddress: user.ip,
        action,
        details: details || `Source: ${user.source}`,
      },
    });
  } catch (err) {
    console.error("Failed to write security audit log:", err);
  }
}
