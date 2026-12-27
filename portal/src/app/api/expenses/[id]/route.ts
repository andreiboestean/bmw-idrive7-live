import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getExchangeRateToEur } from "@/lib/services/zenmoney";

export async function PUT(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const { id } = params;
    const body = await request.json();
    const {
      date,
      category,
      description,
      amountOriginal,
      currencyOriginal = "MDL",
      odometer,
      vendor,
      paymentStatus = "PAID",
      notes,
    } = body;

    const numAmount = parseFloat(amountOriginal);
    const dateObj = date ? new Date(date) : new Date();
    const dateStr = dateObj.toISOString().split("T")[0];

    let rateEcb = 19.5;
    let amountEur = numAmount;

    if (currencyOriginal === "MDL") {
      rateEcb = await getExchangeRateToEur("MDL", dateStr);
      amountEur = parseFloat((numAmount / rateEcb).toFixed(2));
    } else if (currencyOriginal === "USD") {
      rateEcb = await getExchangeRateToEur("USD", dateStr);
      amountEur = parseFloat((numAmount * rateEcb).toFixed(2));
    }

    const updated = await prisma.expense.update({
      where: { id },
      data: {
        date: dateObj,
        category,
        description,
        amountOriginal: numAmount,
        currencyOriginal,
        amountEur,
        exchangeRateEcb: rateEcb,
        odometer: odometer ? parseInt(odometer, 10) : null,
        vendor: vendor || null,
        paymentStatus,
        notes: notes || null,
      },
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
