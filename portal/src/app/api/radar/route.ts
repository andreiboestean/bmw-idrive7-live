import { NextRequest, NextResponse } from "next/server";
import {
  addCustomCamera,
  deleteCustomCamera,
  deleteImportedPack,
  getRadarDataset,
  importIgoSpeedcamText,
  setCameraMuted,
} from "@/lib/services/radar-cameras";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const dataset = getRadarDataset();
    const bboxParam = req.nextUrl.searchParams.get("bbox");
    if (bboxParam) {
      const parts = bboxParam.split(",").map((s) => Number(s.trim()));
      if (
        parts.length !== 4 ||
        parts.some((n) => !Number.isFinite(n)) ||
        parts[0] < -90 ||
        parts[2] > 90 ||
        parts[0] > parts[2] ||
        parts[1] < -180 ||
        parts[3] > 180 ||
        parts[1] > parts[3] ||
        parts[2] - parts[0] > 15 ||
        parts[3] - parts[1] > 15
      ) {
        return NextResponse.json({ ok: false, error: "Parametru bbox invalid." }, { status: 400 });
      }
      const [south, west, north, east] = parts;
      const cameras = dataset.cameras.filter(
        (c) => !c.muted && c.lat >= south && c.lat <= north && c.lon >= west && c.lon <= east
      );
      return NextResponse.json(
        { ok: true, count: cameras.length, cameras },
        { headers: { "Cache-Control": "no-store" } }
      );
    }
    return NextResponse.json(
      { ok: true, ...dataset },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err.message || "Eroare la citirea bazei radar." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    if (body.action === "mute" || body.action === "unmute") {
      setCameraMuted(body.id, body.action === "mute");
      return NextResponse.json({ ok: true, ...getRadarDataset() });
    }

    if (body.action === "import_igo") {
      const result = importIgoSpeedcamText({
        text: body.text,
        name: body.name,
        regionHint: body.region,
      });
      return NextResponse.json({ ok: true, importResult: result, ...getRadarDataset() });
    }

    if (body.action === "delete_pack") {
      const removed = deleteImportedPack(body.packId);
      if (!removed) {
        return NextResponse.json({ ok: false, error: "Pachetul nu a fost găsit." }, { status: 404 });
      }
      return NextResponse.json({ ok: true, ...getRadarDataset() });
    }

    const cam = addCustomCamera({
      lat: body.lat,
      lon: body.lon,
      limit: body.limit,
      type: body.type,
      family: body.family,
      heading: body.heading,
      note: body.note,
    });

    return NextResponse.json({ ok: true, added: cam, ...getRadarDataset() });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err.message || "Cerere invalidă." },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json({ ok: false, error: "Lipsește id." }, { status: 400 });
    }
    const ok = deleteCustomCamera(id);
    if (!ok) {
      return NextResponse.json({ ok: false, error: "Camera proprie nu a fost găsită." }, { status: 404 });
    }
    return NextResponse.json({ ok: true, ...getRadarDataset() });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err.message || "Eroare la ștergere." },
      { status: 500 }
    );
  }
}
