"use client";

import React, { useState } from "react";
import {
  Car,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Zap,
  Flame,
  Fan,
  Gauge,
  Key,
} from "lucide-react";
import { RemotePreconditioningModal } from "./RemotePreconditioningModal";
import { EditVehicleModal } from "./EditVehicleModal";

interface VehicleStatusHeroProps {
  vin: string;
  licensePlate: string;
  odometerKm: number;
  socPercent: number;
  electricRangeKm: number;
  totalRangeKm: number;
  isParked: boolean;
}

export function VehicleStatusHero({
  vin,
  licensePlate,
  odometerKm,
  socPercent,
  electricRangeKm,
  totalRangeKm,
  isParked,
}: VehicleStatusHeroProps) {
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <div className="relative overflow-hidden rounded-xl border border-idrive-border bg-gradient-to-r from-idrive-surface via-idrive-surface to-slate-900/60 p-6 shadow-idrive">
      {/* Decorative BMW PHEV Cyan Glow Accent */}
      <div className="absolute -right-20 -top-20 h-64 w-64 rounded-full bg-idrive-cyan/10 blur-3xl pointer-events-none" />
      <div className="absolute -left-20 -bottom-20 h-64 w-64 rounded-full bg-idrive-mblue/10 blur-3xl pointer-events-none" />

      <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
        {/* Left Column: Vehicle Profile & Specs */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded text-xs font-mono font-bold uppercase tracking-wider bg-idrive-cyan/20 text-idrive-cyan border border-idrive-cyan/40">
              G05 PHEV • SP2018
            </span>
            <span className="px-2.5 py-0.5 rounded text-xs font-mono font-bold bg-slate-800 text-slate-200 border border-slate-700">
              {licensePlate}
            </span>
            <EditVehicleModal currentOdometer={odometerKm} licensePlate={licensePlate} />
            <span className="px-2.5 py-0.5 rounded text-xs font-mono bg-emerald-950/80 text-emerald-400 border border-emerald-800 flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              Sistem Standstill Nominal
            </span>
          </div>

          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight flex items-center gap-3">
              BMW X5 xDrive45e
              <span className="text-base font-normal text-idrive-textMuted font-mono">
                (2019)
              </span>
            </h1>
            <p className="text-sm text-idrive-textMuted font-mono mt-1">
              VIN: <span className="text-slate-300 font-semibold">{vin}</span> •
              Culoare: <span className="text-slate-300">A90 Dark Graphite Metallic / Sophisto-grau</span>
            </p>
          </div>

          {/* Powertrain & Architecture Badges */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
            <div className="p-2.5 rounded-lg bg-idrive-bg/80 border border-idrive-border/80">
              <span className="text-[11px] text-idrive-textMuted block font-mono">Propulsor ICE</span>
              <span className="text-xs font-bold text-slate-200 flex items-center gap-1 mt-0.5">
                <Flame className="w-3.5 h-3.5 text-amber-500" />
                B58B30M1 (6L Turbo)
              </span>
            </div>

            <div className="p-2.5 rounded-lg bg-idrive-bg/80 border border-idrive-border/80">
              <span className="text-[11px] text-idrive-textMuted block font-mono">Motor Electric & HV</span>
              <span className="text-xs font-bold text-idrive-cyan flex items-center gap-1 mt-0.5">
                <Zap className="w-3.5 h-3.5 text-idrive-cyan" />
                113 CP • 24.0 kWh (34 Celule)
              </span>
            </div>

            <div className="p-2.5 rounded-lg bg-idrive-bg/80 border border-idrive-border/80">
              <span className="text-[11px] text-idrive-textMuted block font-mono">Transmisie & xDrive</span>
              <span className="text-xs font-bold text-slate-200 mt-0.5 block">
                GA8P75HZ • ATC 13-1
              </span>
            </div>

            <div className="p-2.5 rounded-lg bg-idrive-bg/80 border border-idrive-border/80">
              <span className="text-[11px] text-idrive-textMuted block font-mono">Kilometraj Curent</span>
              <span className="text-xs font-bold text-emerald-400 mt-0.5 block font-mono">
                {odometerKm.toLocaleString()} km
              </span>
            </div>
          </div>
        </div>

        {/* Right Column: Pre-Conditioning Remote Action Button */}
        <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-3 justify-center">
          <button
            onClick={() => setModalOpen(true)}
            className="flex items-center justify-center gap-2.5 px-5 py-3 rounded-xl bg-gradient-to-r from-idrive-cyan to-idrive-mblue text-white font-semibold text-sm shadow-glowCyan hover:opacity-95 hover:scale-[1.02] active:scale-[0.98] transition-all"
          >
            <Fan className="w-4 h-4 animate-spin-slow" />
            <span>Pre-climatizare HV la Distanță</span>
          </button>
          <span className="text-[10px] text-amber-400/90 font-mono text-center lg:text-right">
            ⚠️ În MD: Disponibil prin Display Key / OBD. ConnectedDrive GSM funcționează doar în UE.
          </span>
        </div>
      </div>

      {modalOpen && (
        <RemotePreconditioningModal
          isOpen={modalOpen}
          onClose={() => setModalOpen(false)}
          socPercent={socPercent}
        />
      )}
    </div>
  );
}
