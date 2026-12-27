import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";

export async function GET() {
  try {
    const records = await prisma.maintenanceRecord.findMany({
      include: {
        replacedParts: true,
      },
      orderBy: { odometer: "desc" },
    });

    const totalSpentMdl = records.reduce((acc, r) => acc + r.totalCostMdl, 0);
    const totalSpentEur = records.reduce((acc, r) => acc + r.totalCostEur, 0);

    return NextResponse.json({
      success: true,
      data: {
        records,
        summary: {
          totalInterventions: records.length,
          totalSpentMdl,
          totalSpentEur,
        },
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch maintenance records" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      date,
      odometer,
      title,
      category = "SERVICE",
      description,
      partsCostMdl = 0,
      laborCostMdl = 0,
      provider = process.env.DEFAULT_SERVICE_PROVIDER || "BMW Service",
      torqueSpecsUsed,
      invoicePdfUrl,
      expenseId,
      zenmoneyId,
      parts = [], // Array of { partNumber, nameRo, nameRu, category, oemBrand, unitPriceMdl, quantity }
    } = body;

    if (!title || !odometer || !description) {
      return NextResponse.json(
        { success: false, error: "Titlul, kilometrajul și descrierea sunt obligatorii." },
        { status: 400 }
      );
    }

    const odoNum = parseInt(odometer, 10);
    const pCost = parseFloat(partsCostMdl) || 0;
    const lCost = parseFloat(laborCostMdl) || 0;
    const subtotal = pCost + lCost;
    // Calculate total with 20% TVA if from dealer/service
    const totalMdl = parseFloat((subtotal * 1.2).toFixed(2));
    const rateEcb = 19.5;
    const totalEur = parseFloat((totalMdl / rateEcb).toFixed(2));

    // Check if linked to an existing ZenMoney / portal expense
    let linkedExpense = null;
    if (expenseId) {
      linkedExpense = await prisma.expense.findUnique({ where: { id: expenseId } });
    } else if (zenmoneyId) {
      linkedExpense = await prisma.expense.findFirst({ where: { zenmoneyId } });
    }

    const finalExpenseId = linkedExpense?.id || expenseId || null;
    const finalZenmoneyId = linkedExpense?.zenmoneyId || zenmoneyId || null;

    const record = await prisma.maintenanceRecord.create({
      data: {
        date: date ? new Date(date) : new Date(),
        odometer: odoNum,
        title,
        category,
        description,
        partsCostMdl: pCost,
        laborCostMdl: lCost,
        totalCostMdl: totalMdl,
        totalCostEur: totalEur,
        exchangeRateEcb: rateEcb,
        provider,
        invoicePdfUrl: invoicePdfUrl || null,
        torqueSpecsUsed: torqueSpecsUsed || null,
        expenseId: finalExpenseId,
        zenmoneyId: finalZenmoneyId,
        replacedParts: {
          create: parts.map((p: any) => ({
            partNumber: p.partNumber,
            nameRo: p.nameRo || p.partNumber,
            nameRu: p.nameRu || p.partNumber,
            category: p.category || "GENERAL",
            oemBrand: p.oemBrand || "BMW OE",
            unitPriceMdl: parseFloat(p.unitPriceMdl) || 0,
            quantity: parseInt(p.quantity, 10) || 1,
            installedAtOdometer: odoNum,
          })),
        },
      },
      include: {
        replacedParts: true,
      },
    });

    // If linked to an existing ZenMoney expense, update its receiptUrl if a file was uploaded
    if (linkedExpense) {
      if (invoicePdfUrl && !linkedExpense.receiptUrl) {
        await prisma.expense.update({
          where: { id: linkedExpense.id },
          data: { receiptUrl: invoicePdfUrl },
        });
      }
    } else {
      // If NOT linked, automatically create a new expense in Expense table so finances stay updated
      await prisma.expense.create({
        data: {
          date: date ? new Date(date) : new Date(),
          category: category === "HIGH_VOLTAGE" || category === "DRIVETRAIN" ? "REPAIR" : "SERVICE",
          description: `Factură service ${provider}: ${title}`,
          amountOriginal: totalMdl,
          currencyOriginal: "MDL",
          amountEur: totalEur,
          exchangeRateEcb: rateEcb,
          odometer: odoNum,
          vendor: provider,
          receiptUrl: invoicePdfUrl || null,
          notes: `Generat automat din dosarul de mentenanță. Manoperă: ${lCost} MDL, Piese: ${pCost} MDL.`,
        },
      });
    }

    // Update current vehicle odometer if higher
    const vehicle = await prisma.vehicleProfile.findUnique({ where: { id: "primary" } });
    if (vehicle && odoNum > vehicle.currentOdometer) {
      await prisma.vehicleProfile.update({
        where: { id: "primary" },
        data: { currentOdometer: odoNum },
      });
    }

    return NextResponse.json({ success: true, data: record });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to create maintenance record" },
      { status: 500 }
    );
  }
}
