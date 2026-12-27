import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import {
  ServicePlanItem,
  readServicePlanSync,
  writeServicePlanSync,
} from "@/lib/services/service-plan";

export const dynamic = "force-dynamic";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseOptInt(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  return !isNaN(n) && isFinite(n) && n >= 0 ? Math.round(n) : null;
}

export async function GET() {
  return NextResponse.json(
    { ok: true, items: readServicePlanSync() },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const items = readServicePlanSync();

    // Update existing item by id
    if (body.id) {
      const idx = items.findIndex((x) => x.id === body.id);
      if (idx !== -1) {
        const cur = items[idx];
        const doneDate =
          body.doneDate === null || body.doneDate === ""
            ? null
            : typeof body.doneDate === "string" && DATE_RE.test(body.doneDate)
            ? body.doneDate
            : cur.doneDate;

        items[idx] = {
          ...cur,
          name:
            typeof body.name === "string" && body.name.trim()
              ? body.name.trim().slice(0, 60)
              : cur.name,
          doneDate,
          doneKm: "doneKm" in body ? parseOptInt(body.doneKm) : cur.doneKm,
          intervalKm:
            "intervalKm" in body
              ? (() => {
                  const v = parseOptInt(body.intervalKm);
                  return v && v > 0 ? v : null;
                })()
              : cur.intervalKm,
          intervalMonths:
            "intervalMonths" in body
              ? (() => {
                  const v = parseOptInt(body.intervalMonths);
                  return v && v > 0 ? v : null;
                })()
              : cur.intervalMonths,
          notes:
            "notes" in body
              ? body.notes
                ? String(body.notes).trim().slice(0, 140)
                : null
              : cur.notes,
        };
        writeServicePlanSync(items);
        return NextResponse.json({ ok: true, items });
      }
    }

    if (items.length >= 50) {
      return NextResponse.json(
        { ok: false, error: "Ai atins limita de 50 de operațiuni de service." },
        { status: 400 }
      );
    }

    // Add new custom service item
    const name = String(body.name || "").trim().slice(0, 60);
    if (!name) {
      return NextResponse.json(
        { ok: false, error: "Completează numele operațiunii de service." },
        { status: 400 }
      );
    }

    const doneDate =
      typeof body.doneDate === "string" && DATE_RE.test(body.doneDate)
        ? body.doneDate
        : new Date().toISOString().slice(0, 10);

    const newItem: ServicePlanItem = {
      id: crypto.randomUUID().slice(0, 8),
      cbsId: null,
      name,
      doneDate,
      doneKm: parseOptInt(body.doneKm),
      intervalKm: (() => {
        const v = parseOptInt(body.intervalKm);
        return v && v > 0 ? v : null;
      })(),
      intervalMonths: (() => {
        const v = parseOptInt(body.intervalMonths);
        return v && v > 0 ? v : null;
      })(),
      notes: body.notes ? String(body.notes).trim().slice(0, 140) : null,
    };

    items.push(newItem);
    writeServicePlanSync(items);
    return NextResponse.json({ ok: true, items });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err.message || "Eroare la salvarea planului de service." },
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
    const items = readServicePlanSync().filter((x) => x.id !== id);
    writeServicePlanSync(items);
    return NextResponse.json({ ok: true, items });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err.message || "Eroare la ștergere." },
      { status: 500 }
    );
  }
}
