import { NextResponse } from "next/server";
import { getLiveTelemetrySnapshot } from "@/lib/services/telemetry";
import { getSecurityUserContext } from "@/lib/security/cloudflare-auth";

export async function GET() {
  try {
    const user = await getSecurityUserContext();
    const data = await getLiveTelemetrySnapshot();

    return NextResponse.json({
      success: true,
      user: {
        email: user.email,
        source: user.source,
      },
      data,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to get telemetry" },
      { status: 500 }
    );
  }
}
