"use client";

import React from "react";
import Link from "next/link";
import { CheckCircle2, ChevronRight, Wrench } from "lucide-react";

export function RecentAlertsCard() {
  return (
    <div className="rounded-xl border border-idrive-border bg-idrive-surface p-5 shadow-idrive space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Wrench className="w-4 h-4 text-idrive-cyan" />
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-200 font-mono">
            Maintenance & Service Status
          </h2>
        </div>
        <Link
          href="/maintenance"
          className="text-xs text-idrive-cyan hover:underline flex items-center gap-1 font-mono"
        >
          <span>Full Logbook</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      <div className="space-y-3">
        <div className="p-3.5 rounded-lg bg-emerald-950/20 border border-emerald-800/40 text-xs space-y-1.5">
          <div className="flex items-center justify-between font-mono">
            <span className="font-bold text-emerald-400 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              Read-Only Telemetry & Service Tracker Active
            </span>
          </div>
          <p className="text-slate-300 text-[11px] leading-relaxed">
            Record oil services, brake fluid flushes, transfer case maintenance, and OE part numbers in the
            Maintenance Logbook, or connect BMW Live (HU_MGU) for live CBS service intervals.
          </p>
        </div>
      </div>
    </div>
  );
}
