"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Moon,
  Sun,
  SunMoon,
  Wrench,
  CircleDollarSign,
  Gauge,
  Activity,
} from "lucide-react";
import { MyBmwConnectionModal } from "../dashboard/MyBmwConnectionModal";

type ThemePref = "auto" | "light" | "dark";

export function Header() {
  const pathname = usePathname();
  const [themePref, setThemePref] = useState<ThemePref>("auto");

  useEffect(() => {
    const sync = () => {
      try {
        const p = localStorage.getItem("x5live-theme") as ThemePref | null;
        if (p === "light" || p === "dark" || p === "auto") setThemePref(p);
      } catch {}
    };
    sync();
    window.addEventListener("x5-theme-change", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("x5-theme-change", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const cycleTheme = () => {
    const next: ThemePref =
      themePref === "auto" ? "light" : themePref === "light" ? "dark" : "auto";
    setThemePref(next);
    try {
      localStorage.setItem("x5live-theme", next);
      window.dispatchEvent(new Event("x5-theme-change"));
    } catch {}
  };

  return (
    <header className="sticky top-0 z-40 border-b border-idrive-border bg-idrive-surface/90 backdrop-blur-md px-4 sm:px-6 py-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Brand / Vehicle Title */}
        <div className="flex items-center gap-3">
          <Link href="/" className="flex items-center gap-3 group">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-idrive-cyan via-idrive-mblue to-blue-900 flex items-center justify-center font-bold text-white shadow-glowCyan group-hover:scale-105 transition-transform">
              <span className="text-xs tracking-tighter">BMW</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm tracking-wide text-white group-hover:text-idrive-cyan transition-colors">
                  {process.env.NEXT_PUBLIC_VEHICLE_MODEL || "BMW X5 xDrive45e"}
                </span>
                <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-blue-950 text-idrive-cyan border border-idrive-cyan/30">
                  {process.env.NEXT_PUBLIC_VEHICLE_PLATFORM || "G05 PHEV"}
                </span>
                {process.env.NEXT_PUBLIC_VEHICLE_PLATE ? (
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                    {process.env.NEXT_PUBLIC_VEHICLE_PLATE}
                  </span>
                ) : null}
              </div>
              <div className="text-[11px] text-idrive-textMuted font-mono">
                iDrive 7 · HU_MGU Read-Only Telemetry
              </div>
            </div>
          </Link>
        </div>

        {/* Real Status Indicators & Vehicle Cloud Connection */}
        <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3 max-w-full">
          {/* Direct Link to X5 Live */}
          <Link
            href="/live"
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/25 transition-colors"
          >
            <Activity className="w-3.5 h-3.5" />
            <span>X5 Live</span>
          </Link>

          {/* Direct Link to Maintenance */}
          <Link
            href="/maintenance"
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono font-bold bg-idrive-cyan/15 text-idrive-cyan border border-idrive-cyan/30 hover:bg-idrive-cyan/25 transition-colors"
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>Dosar Mentenanță & Service</span>
          </Link>

          {/* Connection Configuration Button */}
          <MyBmwConnectionModal />

          {/* Sleep Guard Indicator */}
          <div
            className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono bg-idrive-bg border border-idrive-border"
            title="Sleep Guard: Protejează bateria 12V AGM în staționare"
          >
            <Moon className="w-3.5 h-3.5 text-idrive-cyan" />
            <span className="text-slate-300">Sleep Guard:</span>
            <span className="text-idrive-cyan font-semibold">Activ (4h)</span>
          </div>

          {/* Theme Switcher Button (Auto / Deschis / Închis) */}
          <button
            type="button"
            onClick={cycleTheme}
            title={
              themePref === "auto"
                ? "Temă: Automat (după sistem)"
                : themePref === "light"
                ? "Temă: Deschisă"
                : "Temă: Închisă"
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-mono font-semibold bg-idrive-bg border border-idrive-border text-slate-200 hover:bg-idrive-surfaceHover transition-colors"
          >
            {themePref === "auto" ? (
              <SunMoon className="w-3.5 h-3.5 text-idrive-cyan" />
            ) : themePref === "light" ? (
              <Sun className="w-3.5 h-3.5 text-amber-400" />
            ) : (
              <Moon className="w-3.5 h-3.5 text-idrive-cyan" />
            )}
            <span>
              {themePref === "auto"
                ? "Auto"
                : themePref === "light"
                ? "Deschis"
                : "Închis"}
            </span>
          </button>
        </div>
      </div>

      {/* Mobile & Small Screen Navigation Bar */}
      <div className="flex md:hidden items-center gap-2 overflow-x-auto pt-1 text-xs font-mono">
        <Link
          href="/"
          className={`flex items-center gap-1 px-2.5 py-1 rounded border shrink-0 ${
            pathname === "/"
              ? "bg-idrive-cyan/20 text-idrive-cyan border-idrive-cyan/40 font-bold"
              : "bg-slate-900 border-slate-800 text-slate-300"
          }`}
        >
          <Gauge className="w-3.5 h-3.5" />
          <span>Dashboard</span>
        </Link>
        <Link
          href="/finances"
          className={`flex items-center gap-1 px-2.5 py-1 rounded border shrink-0 ${
            pathname === "/finances"
              ? "bg-idrive-cyan/20 text-idrive-cyan border-idrive-cyan/40 font-bold"
              : "bg-slate-900 border-slate-800 text-slate-300"
          }`}
        >
          <CircleDollarSign className="w-3.5 h-3.5" />
          <span>Finanțe & TCO</span>
        </Link>
        <Link
          href="/maintenance"
          className={`flex items-center gap-1 px-2.5 py-1 rounded border shrink-0 ${
            pathname === "/maintenance"
              ? "bg-idrive-cyan/20 text-idrive-cyan border-idrive-cyan/40 font-bold"
              : "bg-blue-950/80 border-idrive-cyan/40 text-idrive-cyan font-bold"
          }`}
        >
          <Wrench className="w-3.5 h-3.5" />
          <span>Mentenanță & Facturi</span>
        </Link>
      </div>
    </header>
  );
}
