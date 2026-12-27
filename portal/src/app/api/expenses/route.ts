import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getExchangeRateToEur } from "@/lib/services/zenmoney";
import { getMdlPerUnit } from "@/lib/services/fx";

export async function GET() {
  try {
    const expenses = await prisma.expense.findMany({
      orderBy: { date: "desc" },
    });
    return NextResponse.json({ success: true, data: expenses });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      date,
      category,
      description,
      amountOriginal,
      currencyOriginal = "MDL",
      odometer,
      vendor,
      receiptUrl,
      notes,
      fuelLitres,
      fuelPriceOriginal,
      fuelCurrency,
    } = body;

    if (!description || !amountOriginal) {
      return NextResponse.json(
        { success: false, error: "Descrierea și suma sunt obligatorii." },
        { status: 400 }
      );
    }

    const numAmount = parseFloat(amountOriginal);
    const dateObj = date ? new Date(date) : new Date();
    const dateStr = dateObj.toISOString().split("T")[0];

    // Compute EUR equivalent and ECB rate
    let rateEcb = 19.5;
    let amountEur = numAmount;

    if (currencyOriginal === "MDL") {
      rateEcb = await getExchangeRateToEur("MDL", dateStr);
      amountEur = parseFloat((numAmount / rateEcb).toFixed(2));
    } else if (currencyOriginal === "USD") {
      rateEcb = await getExchangeRateToEur("USD", dateStr);
      amountEur = parseFloat((numAmount * rateEcb).toFixed(2));
    } else if (currencyOriginal !== "EUR") {
      // RON, UAH etc: convertim prin cursul BNM în lei, apoi în EUR
      const mdl = numAmount * (await getMdlPerUnit(currencyOriginal));
      const eurPerMdl = 1 / (await getMdlPerUnit("EUR"));
      amountEur = parseFloat((mdl * eurPerMdl).toFixed(2));
      rateEcb = parseFloat((numAmount / Math.max(0.0001, amountEur)).toFixed(4));
    }

    const newExpense = await prisma.expense.create({
      data: {
        date: dateObj,
        category: category || "SERVICE",
        description,
        amountOriginal: numAmount,
        currencyOriginal,
        amountEur,
        exchangeRateEcb: rateEcb,
        odometer: odometer ? parseInt(odometer, 10) : null,
        vendor: vendor || null,
        receiptUrl: receiptUrl || null,
        notes: notes || null,
        ...(fuelLitres || fuelPriceOriginal
          ? await (async () => {
              const litres = fuelLitres ? parseFloat(String(fuelLitres)) : null;
              const cur = String(fuelCurrency || currencyOriginal).toUpperCase();
              // dacă nu vine prețul, îl deducem din sumă / litri
              const priceOriginal =
                fuelPriceOriginal != null && fuelPriceOriginal !== ""
                  ? parseFloat(String(fuelPriceOriginal))
                  : litres && litres > 0
                  ? numAmount / litres
                  : null;
              const mdlPerUnit = await getMdlPerUnit(cur);
              return {
                fuelLitres: litres,
                fuelCurrency: cur,
                fuelPriceOriginal: priceOriginal != null ? Math.round(priceOriginal * 1000) / 1000 : null,
                // Prețul efectiv plătit pe litru, în lei (ex. 7,78 RON/L × 4,05 = 31,5 lei/L)
                fuelPriceMdl:
                  priceOriginal != null
                    ? Math.round(priceOriginal * mdlPerUnit * 1000) / 1000
                    : null,
              };
            })()
          : {}),
      },
    });

    // If odometer provided and higher than current, update vehicle odometer
    if (odometer) {
      const odoNum = parseInt(odometer, 10);
      const vehicle = await prisma.vehicleProfile.findUnique({ where: { id: "primary" } });
      if (vehicle && odoNum > vehicle.currentOdometer) {
        await prisma.vehicleProfile.update({
          where: { id: "primary" },
          data: { currentOdometer: odoNum },
        });
      }
    }

    return NextResponse.json({ success: true, data: newExpense });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ success: false, error: "ID lipsă" }, { status: 400 });
    }

    await prisma.expense.delete({ where: { id } });
    return NextResponse.json({ success: true, message: "Cheltuială ștearsă." });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
