import React from "react";
import prisma from "@/lib/prisma";
import { readDiagnosticScans } from "@/lib/services/diagnostic-timeline";
import { DiagnosticsTimeline } from "@/components/diagnostics/DiagnosticsTimeline";
import { RealBimmerLinkDiagnostics } from "@/components/diagnostics/RealBimmerLinkDiagnostics";

export const dynamic = "force-dynamic";

export default async function DiagnosticsPage() {
  const scans = readDiagnosticScans();
  const faultNotes = await prisma.knowledgeNote.findMany({
    where: { category: { in: ["FAULT_CODE", "BIMMERLINK"] } },
    orderBy: { title: "asc" },
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight flex items-center gap-2">
          <span>Diagnoză OBD-II & Evoluție Erori în Timp</span>
          <span className="text-xs font-mono px-2 py-0.5 rounded bg-blue-950 text-idrive-cyan border border-idrive-cyan/40">
            BimmerLink • SP2018
          </span>
        </h1>
        <p className="text-xs font-mono text-idrive-textMuted mt-1">
          Istoricul cronologic complet al tuturor codurilor de eroare extrase din rapoartele BimmerLink PDF și scanările SP2018 (26.09.2026 – 16.12.2026).
        </p>
      </div>

      <DiagnosticsTimeline scans={scans} />

      {faultNotes.length > 0 && (
        <div className="rounded-xl border border-idrive-border bg-idrive-surface p-5 space-y-3 font-mono text-xs">
          <h2 className="text-sm font-bold text-white uppercase tracking-wider">
            Analize & Remedieri Salvate ({faultNotes.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {faultNotes.map((n) => (
              <div
                key={n.id}
                className="p-3.5 rounded-lg bg-idrive-bg border border-idrive-border space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-idrive-cyan border border-idrive-border">
                    {n.ecu || n.category}
                  </span>
                  <span className="text-[10px] text-slate-500">{n.category}</span>
                </div>
                <div className="font-bold text-white text-xs">{n.title}</div>
                {n.symptomSummary && (
                  <p className="text-[11px] text-slate-400 leading-relaxed">{n.symptomSummary}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <RealBimmerLinkDiagnostics />
    </div>
  );
}
