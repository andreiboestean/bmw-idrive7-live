"use client";

import React, { useState } from "react";
import { Globe, Wifi, AlertTriangle, ShieldCheck, CheckCircle2, X } from "lucide-react";

export function MyBmwConnectionModal() {
  const [isOpen, setIsOpen] = useState(false);
  const [currentRegion, setCurrentRegion] = useState<"MD" | "EU">("MD");

  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono bg-slate-900 border border-slate-700 hover:border-idrive-cyan transition-colors"
        title="Informații conectivitate telematică BMW în Moldova vs Europa"
      >
        <span className="w-2 h-2 rounded-full bg-amber-400"></span>
        <span className="text-slate-300">Regim Telematic:</span>
        <span className="text-amber-400 font-bold">
          {currentRegion === "MD" ? "🇲🇩 În Moldova (Fără eSIM)" : "🇪🇺 Roaming UE (Activ)"}
        </span>
      </button>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-150">
          <div className="w-full max-w-lg rounded-xl border border-idrive-border bg-idrive-surface p-6 shadow-2xl relative space-y-4 font-mono text-xs text-slate-200">
            <div className="flex items-start justify-between border-b border-idrive-border pb-3">
              <div className="flex items-center gap-2.5">
                <Globe className="w-5 h-5 text-idrive-cyan" />
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Statut Real Conectivitate BMW G05 în Republica Moldova
                  </h3>
                  <p className="text-[11px] text-idrive-textMuted">
                    Limitare de rețea ConnectedDrive în afara spațiului UE
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsOpen(false)}
                className="p-1 rounded text-idrive-textMuted hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Crucial Explanation of Moldovan Reality */}
            <div className="p-3.5 rounded-lg bg-amber-950/40 border border-amber-800/60 text-[11px] leading-relaxed space-y-2 text-slate-200">
              <div className="flex items-center gap-2 font-bold text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>De ce NU funcționează BMW ConnectedDrive pe teritoriul Moldovei?</span>
              </div>
              <p>
                Modulul telematic de fabrică (**ATM**) din portbagajul mașinii este echipat cu un **eSIM BMW** dedicat.
                BMW Group are acorduri de roaming de date exclusiv în **Uniunea Europeană, Marea Britanie și America de Nord**.
              </p>
              <p>
                În **Republica Moldova**, operatorii locali (Orange MD, Moldcell) **nu au acord de roaming de date cu BMW ConnectedDrive**.
                Prin urmare, în Moldova mașina este complet deconectată de la serverele BMW (fără semnal GSM).
              </p>
            </div>

            {/* How Telemetry Works in Moldova vs Europe */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
              <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-1.5">
                <span className="font-bold text-amber-400 block">🇲🇩 Pe Teritoriul Moldovei:</span>
                <ul className="list-disc list-inside space-y-1 text-slate-300">
                  <li>Aplicația MyBMW este inactivă (fără conexiune la mașină).</li>
                  <li>Comenzile de la distanță (pre-climatizare/încuiere din telefon) **nu funcționează**.</li>
                  <li>Diagnoza și telemetria se fac **local** prin adaptorul **vLinker MC+ (OBD-II)**.</li>
                  <li>Datele de bord se sincronizează prin memorarea ultimului regim de rulare.</li>
                </ul>
              </div>

              <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-1.5">
                <span className="font-bold text-emerald-400 block">🇪🇺 La Trecerea Vămii în UE (România):</span>
                <ul className="list-disc list-inside space-y-1 text-slate-300">
                  <li>eSIM-ul BMW se conectează automat în roaming (Vodafone / Orange RO).</li>
                  <li>Aplicația MyBMW redevine activă.</li>
                  <li>Serverele BMW primesc datele de presiune pneuri, SOC baterie și poziția GPS.</li>
                </ul>
              </div>
            </div>

            {/* Toggle Region Setting */}
            <div className="p-3 rounded-lg bg-idrive-bg border border-idrive-border flex items-center justify-between">
              <span className="text-slate-300">Comută regimul curent al vehiculului:</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCurrentRegion("MD")}
                  className={`px-2.5 py-1 rounded text-[11px] font-bold ${
                    currentRegion === "MD"
                      ? "bg-amber-950 text-amber-300 border border-amber-700"
                      : "bg-slate-800 text-slate-400"
                  }`}
                >
                  🇲🇩 În Moldova (Local OBD-II)
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentRegion("EU")}
                  className={`px-2.5 py-1 rounded text-[11px] font-bold ${
                    currentRegion === "EU"
                      ? "bg-emerald-950 text-emerald-400 border border-emerald-700"
                      : "bg-slate-800 text-slate-400"
                  }`}
                >
                  🇪🇺 În Europa (ConnectedDrive)
                </button>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="px-4 py-1.5 rounded-lg bg-idrive-cyan text-slate-950 font-bold text-xs"
              >
                Am înțeles
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
