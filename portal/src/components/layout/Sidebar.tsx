"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Gauge,
  CircleDollarSign,
  Wrench,
  Activity,
  Shield,
} from "lucide-react";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  {
    name: "Dashboard & Stare",
    href: "/",
    icon: Gauge,
    badge: "G05",
  },
  {
    name: "X5 Live",
    href: "/live",
    icon: Activity,
    badge: "Live",
  },
  {
    name: "Finanțe & TCO",
    href: "/finances",
    icon: CircleDollarSign,
    badge: "TCO",
  },
  {
    name: "Mentenanță & Facturi",
    href: "/maintenance",
    icon: Wrench,
    badge: "Service",
  },
  {
    name: "Diagnoză DTC & Celule HV",
    href: "/diagnostics",
    icon: Activity,
    badge: "vLinker",
  },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="w-64 border-r border-idrive-border bg-idrive-surface hidden md:flex flex-col justify-between shrink-0 min-h-[calc(100vh-57px)]">
      <div className="p-4 space-y-6">
        {/* Navigation Section */}
        <div>
          <div className="px-3 mb-2 text-[10px] font-mono uppercase tracking-wider text-idrive-textMuted font-semibold">
            Gestiune Automobil
          </div>
          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const isActive = pathname === item.href;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-all group",
                    isActive
                      ? "bg-idrive-cyan/15 text-idrive-cyan border border-idrive-cyan/30 shadow-glowCyan"
                      : "text-slate-300 hover:text-white hover:bg-idrive-surfaceHover border border-transparent"
                  )}
                >
                  <div className="flex items-center gap-3">
                    <Icon
                      className={cn(
                        "w-4 h-4 transition-colors",
                        isActive ? "text-idrive-cyan" : "text-idrive-textMuted group-hover:text-slate-200"
                      )}
                    />
                    <span>{item.name}</span>
                  </div>
                  {item.badge && (
                    <span
                      className={cn(
                        "text-[10px] font-mono px-1.5 py-0.5 rounded",
                        isActive
                          ? "bg-idrive-cyan/20 text-idrive-cyan font-semibold"
                          : "bg-idrive-bg text-idrive-textMuted border border-idrive-border"
                      )}
                    >
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Vehicle Quick Specs Card */}
        <div className="p-3 rounded-lg bg-idrive-bg border border-idrive-border text-xs space-y-2">
          <div className="text-[10px] font-mono uppercase tracking-wider text-idrive-textMuted font-semibold flex items-center justify-between">
            <span>Specificații Tehnice</span>
            <span className="text-idrive-cyan">G05 45e</span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-[11px] font-mono pt-1 border-t border-idrive-border/50">
            <div>
              <span className="text-idrive-textMuted block text-[10px]">Motor:</span>
              <span className="text-slate-200 font-semibold">B58B30M1</span>
            </div>
            <div>
              <span className="text-idrive-textMuted block text-[10px]">Cutie Viteze:</span>
              <span className="text-slate-200 font-semibold">GA8P75HZ</span>
            </div>
            <div>
              <span className="text-idrive-textMuted block text-[10px]">Cutie Transfer:</span>
              <span className="text-slate-200 font-semibold">ATC 13-1</span>
            </div>
            <div>
              <span className="text-idrive-textMuted block text-[10px]">Putere Totală:</span>
              <span className="text-idrive-cyan font-semibold">394 CP / 600 Nm</span>
            </div>
          </div>
          <div className="pt-2 border-t border-idrive-border/50 flex items-center justify-between text-[10px] text-idrive-textMuted">
            <span>Baterie HV: 24 kWh (21.6 net)</span>
            <span className="text-emerald-400">34 Celule</span>
          </div>
        </div>
      </div>

      {/* Footer Security Badge */}
      <div className="p-4 border-t border-idrive-border bg-idrive-bg/40 text-[11px] font-mono text-idrive-textMuted space-y-1">
        <div className="flex items-center gap-1.5 text-slate-300">
          <Shield className="w-3.5 h-3.5 text-emerald-400" />
          <span>Vehicle Safety Active</span>
        </div>
        <p className="text-[10px] text-slate-500">
          BMW X5 xDrive45e (SP2018)
        </p>
      </div>
    </aside>
  );
}
