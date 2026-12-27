import React from "react";
import prisma from "@/lib/prisma";
import { MaintenanceTimeline } from "@/components/maintenance/MaintenanceTimeline";
import { AddMaintenanceModal } from "@/components/maintenance/AddMaintenanceModal";
import { formatNumber } from "@/lib/utils";
import { Wrench, Package, ShieldCheck, FileCheck } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function MaintenancePage() {
  const records = await prisma.maintenanceRecord.findMany({
    include: {
      replacedParts: true,
    },
    orderBy: { odometer: "desc" },
  });

  const totalSpentMdl = records.reduce((acc, r) => acc + r.totalCostMdl, 0);
  const totalSpentEur = records.reduce((acc, r) => acc + r.totalCostEur, 0);
  const totalParts = records.reduce((acc, r) => acc + r.replacedParts.length, 0);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight flex items-center gap-2">
            <span>Dosar Mentenanță & Registru Piese Replaced</span>
            <span className="text-xs font-mono px-2 py-0.5 rounded bg-blue-950 text-idrive-cyan border border-idrive-cyan/40">
              BMW Service & Technical Logbook
            </span>
          </h1>
          <p className="text-xs font-mono text-idrive-textMuted mt-1">
            Istoric complet al lucrărilor de service, coduri OE piese, manoperă (AW) și cupluri TIS folosite.
          </p>
        </div>

        <AddMaintenanceModal />
      </div>

      {/* KPI Overview Summary Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl border border-idrive-border bg-idrive-surface shadow-idrive space-y-1">
          <div className="flex items-center justify-between text-xs font-mono text-idrive-textMuted uppercase">
            <span>Intervenții Documentate</span>
            <FileCheck className="w-4 h-4 text-idrive-cyan" />
          </div>
          <div className="text-xl font-extrabold text-white font-mono">
            {records.length} lucrări de service
          </div>
          <div className="text-[11px] font-mono text-slate-400">
            De la 74.720 km până la 75.860 km
          </div>
        </div>

        <div className="p-4 rounded-xl border border-idrive-border bg-idrive-surface shadow-idrive space-y-1">
          <div className="flex items-center justify-between text-xs font-mono text-idrive-textMuted uppercase">
            <span>Piese Înregistrate OE</span>
            <Package className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-xl font-extrabold text-white font-mono">
            {totalParts} repere unice
          </div>
          <div className="text-[11px] font-mono text-slate-400">
            Flanșă ATC 13, Cuplaj elastic cardan, Filtre MANN
          </div>
        </div>

        <div className="p-4 rounded-xl border border-idrive-border bg-idrive-surface shadow-idrive space-y-1">
          <div className="flex items-center justify-between text-xs font-mono text-idrive-textMuted uppercase">
            <span>Total Investit în Mentenanță</span>
            <Wrench className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-xl font-extrabold text-idrive-cyan font-mono">
            €{formatNumber(totalSpentEur, 2)}
          </div>
          <div className="text-[11px] font-mono text-slate-400">
            {formatNumber(totalSpentMdl, 2)} MDL facturat
          </div>
        </div>
      </div>

      {/* Service Timeline with Expanding Drawers */}
      <MaintenanceTimeline records={records} />
    </div>
  );
}
