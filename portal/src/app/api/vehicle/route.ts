import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";

export async function GET() {
  try {
    const vehicle = await prisma.vehicleProfile.findUnique({
      where: { id: "primary" },
    });
    return NextResponse.json({ success: true, data: vehicle });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const body = await request.json();
    const { currentOdometer, lastIstepVersion, licensePlate } = body;

    const data: any = {};
    if (currentOdometer) data.currentOdometer = parseInt(currentOdometer, 10);
    if (lastIstepVersion) data.lastIstepVersion = lastIstepVersion;
    if (licensePlate) data.licensePlate = licensePlate;

    const updated = await prisma.vehicleProfile.update({
      where: { id: "primary" },
      data,
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
