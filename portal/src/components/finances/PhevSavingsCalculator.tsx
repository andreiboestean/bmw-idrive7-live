"use client";

import React, { useState, useEffect, useRef } from "react";
import { Zap, Fuel, TrendingDown, Calculator, Check, Loader2, Save, RefreshCw, Building2 } from "lucide-react";
import { formatNumber } from "@/lib/utils";

const STORAGE_KEY = "bmw_phev_settings";

export function PhevSavingsCalculator() {
  const [powerCostMdl, setPowerCostMdl] = useState<number>(4.58); // Tarif ANRE Premier Energy bază (fără TVA)
  const [homePowerVatPct, setHomePowerVatPct] = useState<number>(20); // TVA 20% pentru garaj (non-casnic)
  const [fuelCostMdl, setFuelCostMdl] = useState<number>(27.12); // Preț ANRE Benzină per Litru la zi
  const [workChargeSharePct, setWorkChargeSharePct] = useState<number>(80); // % încărcat la lucru (0 MDL/kWh)
  const [monthlyElectricKm, setMonthlyElectricKm] = useState<number>(1000); // km/lună pe electric

  const [anreFuelDate, setAnreFuelDate] = useState<string | null>("30.11.2026");
  const [anrePowerDecision, setAnrePowerDecision] = useState<string | null>("Hot. ANRE nr. 738 din 25.11.2026");
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "syncing" | "error">("idle");
  const [isLoaded, setIsLoaded] = useState<boolean>(false);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  // 1. Încărcare din server (/api/settings care sincronizează automat din ANRE)
  useEffect(() => {
    fetch("/api/settings")
      .then((res) => res.json())
      .then((json) => {
        if (json.success && json.data) {
          const d = json.data;
          if (typeof d.powerCostMdl === "number") setPowerCostMdl(d.powerCostMdl);
          if (typeof d.homePowerVatPct === "number") setHomePowerVatPct(d.homePowerVatPct);
          if (typeof d.fuelCostMdl === "number") setFuelCostMdl(d.fuelCostMdl);
          if (typeof d.monthlyElectricKm === "number") setMonthlyElectricKm(d.monthlyElectricKm);
          if (typeof d.workChargeSharePct === "number") setWorkChargeSharePct(d.workChargeSharePct);
          if (d.anreFuelDate) setAnreFuelDate(d.anreFuelDate);
          if (d.anrePowerDecision) setAnrePowerDecision(d.anrePowerDecision);

          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(d));
          } catch (_) {}
        }
      })
      .catch((err) => {
        console.warn("Nu s-au putut prelua setările de pe server:", err);
      })
      .finally(() => {
        setIsLoaded(true);
      });
  }, []);

  // 2. Sincronizare directă cu ANRE la cerere
  const refreshFromAnre = async () => {
    setSaveStatus("syncing");
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "refresh_anre" }),
      });
      const json = await res.json();
      if (json.success && json.data) {
        const d = json.data;
        setPowerCostMdl(d.powerCostMdl);
        if (typeof d.homePowerVatPct === "number") setHomePowerVatPct(d.homePowerVatPct);
        setFuelCostMdl(d.fuelCostMdl);
        if (d.anreFuelDate) setAnreFuelDate(d.anreFuelDate);
        if (d.anrePowerDecision) setAnrePowerDecision(d.anrePowerDecision);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(d));
        } catch (_) {}
        setSaveStatus("saved");
        setTimeout(() => setSaveStatus("idle"), 3000);
      } else {
        setSaveStatus("error");
      }
    } catch {
      setSaveStatus("error");
    }
  };

  // 3. Salvare setări
  const saveSettings = async (
    power = powerCostMdl,
    fuel = fuelCostMdl,
    km = monthlyElectricKm,
    workPct = workChargeSharePct
  ) => {
    setSaveStatus("saving");
    try {
      const payload = {
        powerCostMdl: power,
        fuelCostMdl: fuel,
        monthlyElectricKm: km,
        workChargeSharePct: workPct,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));

      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (json.success) {
        setSaveStatus("saved");
        setTimeout(() => setSaveStatus("idle"), 3000);
      } else {
        setSaveStatus("error");
      }
    } catch {
      setSaveStatus("error");
    }
  };

  const handleValueChange = (type: "power" | "fuel" | "km" | "workPct", val: number) => {
    let newPower = powerCostMdl;
    let newFuel = fuelCostMdl;
    let newKm = monthlyElectricKm;
    let newWorkPct = workChargeSharePct;

    if (type === "power") {
      newPower = val;
      setPowerCostMdl(val);
    } else if (type === "fuel") {
      newFuel = val;
      setFuelCostMdl(val);
    } else if (type === "km") {
      newKm = val;
      setMonthlyElectricKm(val);
    } else if (type === "workPct") {
      newWorkPct = Math.max(0, Math.min(100, val));
      setWorkChargeSharePct(newWorkPct);
    }

    if (!isLoaded) return;

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(() => {
      saveSettings(newPower, newFuel, newKm, newWorkPct);
    }, 900);
  };

  // Consumuri reale G05 45e în Chișinău
  const evConsumptionPer100Km = 24.0; // kWh / 100 km
  const b58CityConsumptionPer100Km = 14.5; // L / 100 km regim urban benzină pură

  // Regula utilizatorului:
  // - At work / free charger: 0 / kWh
  // - La garaj: powerCostMdl (ANRE fără TVA) + TVA non-casnic (20% => 5.50 MDL / kWh)
  const garagePowerCostMdl = Math.round(powerCostMdl * (1 + homePowerVatPct / 100) * 1000) / 1000;
  const effectiveKwhCostMdl = ((100 - workChargeSharePct) / 100) * garagePowerCostMdl;
  const evCostElsewherePer100Km = evConsumptionPer100Km * garagePowerCostMdl;
  const evCostEffectivePer100Km = evConsumptionPer100Km * effectiveKwhCostMdl;
  const fuelCostPer100Km = b58CityConsumptionPer100Km * fuelCostMdl;

  const savingPer100Km = fuelCostPer100Km - evCostEffectivePer100Km;
  const monthlySavingsMdl = (monthlyElectricKm / 100) * savingPer100Km;
  const yearlySavingsMdl = monthlySavingsMdl * 12;
  const yearlySavingsEur = yearlySavingsMdl / 19.5;

  return (
    <div className="rounded-xl border border-idrive-border bg-gradient-to-br from-idrive-surface via-idrive-surface to-cyan-950/20 p-5 shadow-idrive space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-idrive-cyan" />
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-200 font-mono">
              Calculator Real Economie PHEV (0 MDL/kWh la Lucru + Tarife ANRE la Zi)
            </h3>
          </div>
          <p className="text-[11px] font-mono text-idrive-textMuted mt-0.5">
            Sursă live ANRE ({anreFuelDate || "la zi"} · {anrePowerDecision || "Premier Energy JT"}): La birou = 0 MDL/kWh · Garaj = {formatNumber(garagePowerCostMdl, 2)} MDL/kWh ({formatNumber(powerCostMdl, 2)}{homePowerVatPct > 0 ? ` + ${homePowerVatPct}% TVA` : ""}) · Benzină = {formatNumber(fuelCostMdl, 2)} MDL/L
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(saveStatus === "saving" || saveStatus === "syncing") && (
            <span className="flex items-center gap-1.5 text-[11px] font-mono px-2 py-0.5 rounded bg-blue-950/80 text-blue-300 border border-blue-700/50 animate-pulse">
              <Loader2 className="w-3 h-3 animate-spin" />
              {saveStatus === "syncing" ? "Sincronizare ANRE..." : "Se salvează..."}
            </span>
          )}
          {saveStatus === "saved" && (
            <span className="flex items-center gap-1.5 text-[11px] font-mono px-2 py-0.5 rounded bg-emerald-950/80 text-emerald-300 border border-emerald-600/60">
              <Check className="w-3 h-3" />
              Actualizat & salvat ✓
            </span>
          )}

          <button
            type="button"
            onClick={refreshFromAnre}
            className="flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-1 rounded bg-cyan-950 hover:bg-cyan-900 text-idrive-cyan border border-idrive-cyan/40 transition-colors"
            title="Preia acum prețurile oficiale la zi de pe anre.md"
          >
            <RefreshCw className={`w-3 h-3 ${saveStatus === "syncing" ? "animate-spin" : ""}`} />
            <span>Actualizează din ANRE</span>
          </button>

          <button
            type="button"
            onClick={() => saveSettings()}
            className="flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 transition-colors"
          >
            <Save className="w-3 h-3 text-idrive-cyan" />
            <span>Salvează</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 font-mono text-xs">
        <div className="p-3 rounded-lg bg-emerald-950/30 border border-emerald-700/50 space-y-1">
          <label className="text-emerald-300 block text-[10px] font-bold flex items-center gap-1">
            <Building2 className="w-3 h-3" />
            <span>Încărcare la Lucru (Birou):</span>
          </label>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min="0"
              max="100"
              step="5"
              value={workChargeSharePct}
              onChange={(e) => handleValueChange("workPct", parseInt(e.target.value, 10) || 0)}
              onBlur={() => saveSettings()}
              className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-emerald-400 font-bold focus:outline-none focus:border-emerald-400"
            />
            <span className="text-emerald-400 font-bold">%</span>
          </div>
          <span className="text-[10px] text-idrive-textMuted block">
            Work / free charger = 0,00 / kWh (gratuit)
          </span>
        </div>

        <div className="p-3 rounded-lg bg-idrive-bg border border-idrive-border space-y-1">
          <label className="text-slate-400 block text-[10px]">Preț ANRE Bază (MDL/kWh fără TVA):</label>
          <input
            type="number"
            step="0.01"
            value={powerCostMdl}
            onChange={(e) => handleValueChange("power", parseFloat(e.target.value) || 0)}
            onBlur={() => saveSettings()}
            className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white font-bold focus:outline-none focus:border-idrive-cyan"
          />
          <span className="text-[10px] text-idrive-textMuted block">
            La garaj{homePowerVatPct > 0 ? ` (+${homePowerVatPct}% TVA)` : ""}: {formatNumber(garagePowerCostMdl, 2)} MDL/kWh
          </span>
        </div>

        <div className="p-3 rounded-lg bg-idrive-bg border border-idrive-border space-y-1">
          <label className="text-slate-400 block text-[10px]">Preț Benzină la Zi (MDL/L):</label>
          <input
            type="number"
            step="0.01"
            value={fuelCostMdl}
            onChange={(e) => handleValueChange("fuel", parseFloat(e.target.value) || 0)}
            onBlur={() => saveSettings()}
            className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-amber-400 font-bold focus:outline-none focus:border-idrive-cyan"
          />
          <span className="text-[10px] text-idrive-textMuted block">
            ANRE la zi ({anreFuelDate || "azi"}): {formatNumber(fuelCostMdl, 2)} MDL
          </span>
        </div>

        <div className="p-3 rounded-lg bg-idrive-bg border border-idrive-border space-y-1">
          <label className="text-slate-400 block text-[10px]">Rulaj Electric Lunar (km):</label>
          <input
            type="number"
            step="50"
            value={monthlyElectricKm}
            onChange={(e) => handleValueChange("km", parseInt(e.target.value, 10) || 0)}
            onBlur={() => saveSettings()}
            className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-idrive-cyan font-bold focus:outline-none focus:border-idrive-cyan"
          />
          <span className="text-[10px] text-idrive-textMuted block">~35 km navetă urbană zilnică</span>
        </div>
      </div>

      {/* Comparative Results */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
        <div className="p-3 rounded-lg bg-cyan-950/30 border border-cyan-800/40 font-mono text-xs space-y-1">
          <div className="flex items-center gap-1.5 text-idrive-cyan font-bold">
            <Zap className="w-3.5 h-3.5" />
            <span>Cost Electric / 100 km ({workChargeSharePct}% la lucru)</span>
          </div>
          <div className="text-lg font-extrabold text-white">
            {formatNumber(evCostEffectivePer100Km, 2)} MDL
          </div>
          <span className="text-[10px] text-slate-400">
            La lucru: 0 MDL · În altă parte: {formatNumber(evCostElsewherePer100Km, 2)} MDL / 100 km
          </span>
        </div>

        <div className="p-3 rounded-lg bg-amber-950/30 border border-amber-800/40 font-mono text-xs space-y-1">
          <div className="flex items-center gap-1.5 text-amber-400 font-bold">
            <Fuel className="w-3.5 h-3.5" />
            <span>Cost Benzină B58 / 100 km</span>
          </div>
          <div className="text-lg font-extrabold text-white">
            {formatNumber(fuelCostPer100Km, 2)} MDL
          </div>
          <span className="text-[10px] text-slate-400">
            14.5 L / 100 km × {formatNumber(fuelCostMdl, 2)} MDL/L (ANRE)
          </span>
        </div>

        <div className="p-3 rounded-lg bg-emerald-950/40 border border-emerald-700/60 font-mono text-xs space-y-1">
          <div className="flex items-center gap-1.5 text-emerald-400 font-bold">
            <TrendingDown className="w-3.5 h-3.5" />
            <span>Economie Netă Anuală</span>
          </div>
          <div className="text-lg font-extrabold text-emerald-400">
            {formatNumber(yearlySavingsMdl, 0)} MDL
            <span className="text-xs font-normal text-slate-300 ml-1">
              (≈ €{formatNumber(yearlySavingsEur, 0)})
            </span>
          </div>
          <span className="text-[10px] text-slate-300">
            Economisești {formatNumber(savingPer100Km, 1)} MDL la fiecare 100 km!
          </span>
        </div>
      </div>
    </div>
  );
}
