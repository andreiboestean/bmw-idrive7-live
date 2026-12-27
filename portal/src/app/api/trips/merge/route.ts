import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * Unire MANUALĂ a curselor: păstrăm doar intervalul [startAt, endAt] al grupului.
 * La fiecare calcul al curselor, toate cursele din acel interval sunt contopite
 * (km, minute, litri, kWh și costurile se însumează automat).
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const startMs = new Date(body?.startAt).getTime();
    const endMs = new Date(body?.endAt).getTime();
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs - startMs < 60_000) {
      return NextResponse.json({ success: false, error: "Interval invalid." }, { status: 400 });
    }
    // dacă există deja o unire care acoperă exact zona, o refolosim (fără duplicate)
    const existing = await prisma.tripMerge.findFirst({
      where: { startMs: { gte: BigInt(startMs - 5000) }, endMs: { lte: BigInt(endMs + 5000) } },
    });
    if (existing) {
      return NextResponse.json({ success: true, data: { id: existing.id, existing: true } });
    }
    const row = await prisma.tripMerge.create({
      data: { startMs: BigInt(startMs), endMs: BigInt(endMs), note: body?.note || null },
    });
    return NextResponse.json({ success: true, data: { id: row.id } });
  } catch (err: unknown) {
    return NextResponse.json({ success: false, error: "Unirea nu a putut fi salvată." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const id = new URL(request.url).searchParams.get("id");
    if (!id) return NextResponse.json({ success: false, error: "Lipsește id." }, { status: 400 });
    await prisma.tripMerge.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: false, error: "Unirea nu a putut fi ștearsă." }, { status: 500 });
  }
}
