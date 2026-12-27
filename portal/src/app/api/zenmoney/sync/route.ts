import { NextResponse } from "next/server";
import { syncZenmoneyExpenses } from "@/lib/services/zenmoney";
import { getSecurityUserContext, logSecurityAudit } from "@/lib/security/cloudflare-auth";

export async function POST(request: Request) {
  if (process.env.ENABLE_ZENMONEY !== "true") {
    return NextResponse.json(
      {
        success: false,
        error: "ZenMoney integration is disabled. Set ENABLE_ZENMONEY=true or use POST /api/integrations/expenses.",
      },
      { status: 404 }
    );
  }
  try {
    const user = await getSecurityUserContext();
    let customToken: string | undefined = undefined;

    try {
      const body = await request.json();
      if (body?.token && typeof body.token === "string") {
        customToken = body.token.trim();
      }
    } catch {
      // Body may be empty on simple button click
    }

    const result = await syncZenmoneyExpenses(customToken);

    await logSecurityAudit(
      "ZENMONEY_SYNC",
      `Synced ${result.syncedCount} items, filtered ${result.filteredCount}, ignored ${result.ignoredCount}`
    );

    return NextResponse.json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to sync Zenmoney expenses" },
      { status: 500 }
    );
  }
}
