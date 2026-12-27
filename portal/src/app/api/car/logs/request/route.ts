import { NextRequest, NextResponse } from "next/server";
import {
  cancelCarLogsRequest,
  readCarCommands,
  requestCarLogs,
} from "@/lib/services/car-logs";

export const dynamic = "force-dynamic";

// Rută folosită exclusiv din interfața web (protejată de Authelia, neexpusă pe portul :8091 al mașinii)
export async function GET() {
  return NextResponse.json({ ok: true, commands: readCarCommands() });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || "request").toLowerCase();

    if (action === "cancel") {
      const commands = cancelCarLogsRequest();
      return NextResponse.json({ ok: true, commands });
    }

    const lines = typeof body?.lines === "number" ? body.lines : 500;
    const commands = requestCarLogs(lines);
    return NextResponse.json({ ok: true, commands });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err.message || "Eroare la actualizarea cererii de loguri." },
      { status: 500 }
    );
  }
}
