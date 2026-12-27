import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";

export async function GET() {
  try {
    const expenses = await prisma.expense.findMany({
      orderBy: { date: "desc" },
    });

    const totalEur = expenses.reduce((sum, e) => sum + e.amountEur, 0);
    const totalMdl = expenses.reduce((sum, e) => sum + (e.currencyOriginal === "MDL" ? e.amountOriginal : e.amountEur * 19.5), 0);

    // Mileage-based KPIs (current odometer 75,860 km, ownership span ~12,000 km or lifetime)
    const trackedKm = 12000;
    const costPerKmEur = totalEur / trackedKm;

    // Categorized breakdown
    const categoryTotals: Record<string, number> = {};
    for (const exp of expenses) {
      categoryTotals[exp.category] = (categoryTotals[exp.category] || 0) + exp.amountEur;
    }

    const categoryBreakdown = Object.entries(categoryTotals).map(([name, value]) => ({
      name,
      value: parseFloat(value.toFixed(2)),
    }));

    return NextResponse.json({
      success: true,
      data: {
        kpis: {
          totalEur: parseFloat(totalEur.toFixed(2)),
          totalMdl: parseFloat(totalMdl.toFixed(2)),
          costPerKmEur: parseFloat(costPerKmEur.toFixed(3)),
          monthlyAverageEur: parseFloat((totalEur / 6).toFixed(2)), // 6-month tracking
          expenseCount: expenses.length,
        },
        categoryBreakdown,
        expenses,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to fetch financial data" },
      { status: 500 }
    );
  }
}
