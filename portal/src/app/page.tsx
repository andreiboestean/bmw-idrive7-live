import React from "react";
import prisma from "@/lib/prisma";
import Link from "next/link";
import { VehicleStatusHero } from "@/components/dashboard/VehicleStatusHero";
import { RecentAlertsCard } from "@/components/dashboard/RecentAlertsCard";
import {
  Wallet,
  Wrench,
  Zap,
  Flame,
  ShieldCheck,
  AlertCircle,
  FileText,
  Activity,
  Cpu,
} from "lucide-react";
import { formatNumber } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const vehicle = await prisma.vehicleProfile.findUnique({
    where: { id: "primary" },
  });

  const expenses = await prisma.expense.findMany({
    orderBy: { date: "desc" },
  });

  const purchaseExpenses = expenses.filter((e) => e.category === "VEHICLE_PURCHASE");
  const purchaseEur = purchaseExpenses.reduce((sum, e) => sum + e.amountEur, 0);

  const operationalExpenses = expenses.filter((e) => e.category !== "VEHICLE_PURCHASE");
  const operationalEur = operationalExpenses.reduce((sum, e) => sum + e.amountEur, 0);

  const unpaidExpenses = expenses.filter((e) => e.paymentStatus === "UNPAID");
  const unpaidTotalMdl = unpaidExpenses.reduce(
    (sum, e) => sum + (e.currencyOriginal === "MDL" ? e.amountOriginal : e.amountEur * 19.5),
    0
  );

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* 1. Vehicle Hero Section */}
      <VehicleStatusHero
        vin={vehicle?.vin || process.env.VEHICLE_VIN || "WBA00000000000000"}
        licensePlate={vehicle?.licensePlate || process.env.VEHICLE_PLATE || "X5 45E"}
        odometerKm={vehicle?.currentOdometer || 0}
        socPercent={0}
        electricRangeKm={0}
        totalRangeKm={0}
        isParked={true}
      />

      {/* 2. Sumar Real Finanțe & TCO Zenmoney */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 font-mono text-xs">
        <Link
          href="/finances"
          className="p-4 rounded-xl border border-idrive-border bg-idrive-surface hover:border-idrive-cyan/50 transition-all shadow-idrive space-y-1 block group"
        >
          <div className="flex items-center justify-between text-idrive-textMuted uppercase text-[11px]">
            <span>Cost Achiziție & Vamă</span>
            <Wallet className="w-4 h-4 text-idrive-cyan group-hover:scale-110 transition-transform" />
          </div>
          <div className="text-xl font-extrabold text-white">
            €{formatNumber(purchaseEur, 0)}
          </div>
          <div className="text-[11px] text-slate-400">
            {purchaseExpenses.length} tranzacții reale (Procurare + Vamă)
          </div>
        </Link>

        <Link
          href="/finances"
          className="p-4 rounded-xl border border-idrive-border bg-idrive-surface hover:border-idrive-cyan/50 transition-all shadow-idrive space-y-1 block group"
        >
          <div className="flex items-center justify-between text-idrive-textMuted uppercase text-[11px]">
            <span>Mentenanță & Service Real</span>
            <Wrench className="w-4 h-4 text-emerald-400 group-hover:scale-110 transition-transform" />
          </div>
          <div className="text-xl font-extrabold text-emerald-400">
            €{formatNumber(operationalEur, 0)}
          </div>
          <div className="text-[11px] text-slate-400">
            Revizie ulei BMW OR, frâne, pneuri, piese
          </div>
        </Link>

        <Link
          href="/finances"
          className="p-4 rounded-xl border border-idrive-border bg-idrive-surface hover:border-amber-500/50 transition-all shadow-idrive space-y-1 block group"
        >
          <div className="flex items-center justify-between text-idrive-textMuted uppercase text-[11px]">
            <span>{unpaidTotalMdl > 0 ? "Factură Neachitată" : "Facturi Neachitate"}</span>
            <AlertCircle className="w-4 h-4 text-amber-400 group-hover:scale-110 transition-transform" />
          </div>
          <div className="text-xl font-extrabold text-amber-400">
            {formatNumber(unpaidTotalMdl, 2)} MDL
          </div>
          <div className="text-[11px] text-slate-400">
            {unpaidTotalMdl > 0 ? "Facturi în așteptare de plată" : "Nicio factură neachitată"}
          </div>
        </Link>
      </div>

      {/* 3. Grid: Specificații Reale Tehnice & Istoric Intervenții Mentenanță */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Specificații Tehnice Reale G05 PHEV */}
        <div className="rounded-xl border border-idrive-border bg-idrive-surface p-5 shadow-idrive space-y-4 font-mono text-xs">
          <div className="flex items-center justify-between border-b border-idrive-border pb-3">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-idrive-cyan" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-white">
                Specificații Tehnice Reale G05 45e
              </h2>
            </div>
            <span className="text-[11px] px-2 py-0.5 rounded bg-blue-950 text-idrive-cyan border border-idrive-cyan/40">
              Certificat Tehnic SP2018
            </span>
          </div>

          <div className="space-y-2.5 text-slate-300 text-[11px]">
            <div className="p-3 rounded-lg bg-idrive-bg border border-idrive-border flex items-center justify-between">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-idrive-cyan" />
                Baterie Înaltă Tensiune (HV)
              </span>
              <strong className="text-white">24.0 kWh brut (21.6 kWh net) • 34 Module</strong>
            </div>

            <div className="p-3 rounded-lg bg-idrive-bg border border-idrive-border flex items-center justify-between">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5 text-amber-400" />
                Propulsor Termic B58
              </span>
              <strong className="text-white">3.0L Turbo 6 în linie (286 CP / 450 Nm)</strong>
            </div>

            <div className="p-3 rounded-lg bg-idrive-bg border border-idrive-border flex items-center justify-between">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-emerald-400" />
                Motor Electric Sincron
              </span>
              <strong className="text-white">113 CP (83 kW) / 265 Nm integrat în cutie</strong>
            </div>

            <div className="p-3 rounded-lg bg-idrive-bg border border-idrive-border flex items-center justify-between">
              <span className="text-slate-400">Putere & Cuplu Cumulat</span>
              <strong className="text-idrive-cyan">394 CP (290 kW) • 600 Nm Total</strong>
            </div>

            <div className="p-3 rounded-lg bg-idrive-bg border border-idrive-border flex items-center justify-between">
              <span className="text-slate-400">Transmisie & xDrive</span>
              <strong className="text-white">ZF 8HP76X (GA8P75HZ) • Cutie Transfer ATC 13-1</strong>
            </div>

            <div className="p-3 rounded-lg bg-idrive-bg border border-idrive-border flex items-center justify-between">
              <span className="text-slate-400">Suspensie Dinamică</span>
              <strong className="text-white">Pneumatică 2 Punți (2-Axle Air Suspension)</strong>
            </div>
          </div>
        </div>

        {/* Istoric Mentenanță & Service Real */}
        <RecentAlertsCard />
      </div>
    </div>
  );
}
