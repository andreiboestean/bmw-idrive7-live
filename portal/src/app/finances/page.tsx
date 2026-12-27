import React from "react";
import prisma from "@/lib/prisma";
import { TcoKpiCards } from "@/components/finances/TcoKpiCards";
import { ExpenseCharts } from "@/components/finances/ExpenseCharts";
import { ExpenseTable } from "@/components/finances/ExpenseTable";
import { ZenmoneySyncButton } from "@/components/finances/ZenmoneySyncButton";
import { AddExpenseModal } from "@/components/finances/AddExpenseModal";
import { PhevSavingsCalculator } from "@/components/finances/PhevSavingsCalculator";

export const dynamic = "force-dynamic";

export default async function FinancesPage() {
  const expenses = await prisma.expense.findMany({
    orderBy: { date: "desc" },
  });

  // Purchase expenses: sum of all VEHICLE_PURCHASE items (procurare auto + import transfer + taxa USD)
  const purchaseExpenses = expenses.filter((e) => e.category === "VEHICLE_PURCHASE");
  const purchasePriceEur = purchaseExpenses.reduce((sum, e) => sum + e.amountEur, 0);
  const purchasePriceMdl = purchaseExpenses.reduce(
    (sum, e) => sum + (e.currencyOriginal === "MDL" ? e.amountOriginal : e.amountEur * 20.17),
    0
  );

  // Operational expenses: everything else (service, repair, tires, registration, fuel, charging, wash)
  const operationalExpenses = expenses.filter((e) => e.category !== "VEHICLE_PURCHASE");
  const operationalEur = operationalExpenses.reduce((sum, e) => sum + e.amountEur, 0);
  const operationalMdl = operationalExpenses.reduce(
    (sum, e) => sum + (e.currencyOriginal === "MDL" ? e.amountOriginal : e.amountEur * 20.17),
    0
  );

  // Unpaid total
  const unpaidExpenses = expenses.filter((e) => e.paymentStatus === "UNPAID");
  const unpaidTotalMdl = unpaidExpenses.reduce(
    (sum, e) => sum + (e.currencyOriginal === "MDL" ? e.amountOriginal : e.amountEur * 20.17),
    0
  );

  // zile în posesie: de la prima cheltuială (data cumpărării) până azi; fără valori inventate
  const firstMs = expenses.length ? Math.min(...expenses.map((e) => new Date(e.date).getTime())) : Date.now();
  const daysOwned = Math.max(1, Math.round((Date.now() - firstMs) / 86400000));
  const monthlyAverageEur = operationalEur / Math.max(1, daysOwned / 30.4);
  const perDayEur = operationalEur / daysOwned;
  const lastExpenseDate = expenses.length ? new Date(expenses[0].date).toISOString().slice(0, 10) : undefined;

  // Group by category (excluding purchase price so charts stay visually balanced)
  const categoryMap: Record<string, number> = {};
  for (const exp of operationalExpenses) {
    categoryMap[exp.category] = (categoryMap[exp.category] || 0) + exp.amountEur;
  }
  const categoryData = Object.entries(categoryMap).map(([name, value]) => ({
    name,
    value: parseFloat(value.toFixed(2)),
  }));

  // Group by month
  const monthMap: Record<string, number> = {};
  for (const exp of operationalExpenses) {
    const d = new Date(exp.date);
    const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    monthMap[monthKey] = (monthMap[monthKey] || 0) + exp.amountEur;
  }

  const monthlyData = Object.entries(monthMap)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, amountEur]) => ({
      month,
      amountEur: parseFloat(amountEur.toFixed(2)),
    }));

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Page Header with Action Buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight flex items-center gap-2">
            <span>Operațiuni Financiare & TCO</span>
            <span className="text-xs font-mono px-2 py-0.5 rounded bg-blue-950 text-idrive-cyan border border-idrive-cyan/40">
              G05 PHEV Ledger
            </span>
          </h1>
          <p className="text-xs font-mono text-idrive-textMuted mt-1">
            Gestiune cheltuieli reale de la procurare, facturi redactabile, calcul diferențiat benzină MD vs exterior și sincronizare Zenmoney.
          </p>
        </div>

        {/* Action Buttons: Add Expense Manually + Sync Zenmoney */}
        <div className="flex flex-wrap items-center gap-3">
          <AddExpenseModal />
          <ZenmoneySyncButton />
        </div>
      </div>

      {/* 1. TCO KPI Overview Cards */}
      <TcoKpiCards
        operationalEur={operationalEur}
        operationalMdl={operationalMdl}
        monthlyAverageEur={monthlyAverageEur}
        perDayEur={perDayEur}
        daysOwned={daysOwned}
        lastExpenseDate={lastExpenseDate}
        expenseCount={expenses.length}
        unpaidTotalMdl={unpaidTotalMdl}
        purchasePriceEur={purchasePriceEur}
        purchasePriceMdl={purchasePriceMdl}
      />

      {/* 2. Real PHEV Electric vs Petrol Savings Calculator */}
      <PhevSavingsCalculator />

      {/* 3. Visual Charts Section */}
      <ExpenseCharts categoryData={categoryData} monthlyData={monthlyData} />

      {/* 4. Complete Expense Ledger Table with Invoices & CRUD */}
      <ExpenseTable expenses={expenses} />
    </div>
  );
}
