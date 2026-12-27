"use client";

import React, { useEffect, useRef, useState } from "react";
import { CircleDollarSign, TrendingUp, Calendar, ShieldCheck, ShieldAlert, Gauge } from "lucide-react";
import { formatCurrency, formatNumber } from "@/lib/utils";

interface TcoKpiCardsProps {
  operationalEur: number;
  operationalMdl: number;
  monthlyAverageEur: number;
  perDayEur: number;
  daysOwned: number;
  expenseCount: number;
  unpaidTotalMdl?: number;
  purchasePriceEur: number;
  purchasePriceMdl: number;
  lastExpenseDate?: string;
}

/** Număr care urcă de la 0 la valoare (respectă prefers-reduced-motion). */
function useCountUp(target: number, ms = 1100) {
  const [v, setV] = useState(0);
  const raf = useRef<number>();
  useEffect(() => {
    if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setV(target);
      return;
    }
    const t0 = performance.now();
    const step = (t: number) => {
      const x = Math.min(1, (t - t0) / ms);
      setV(target * (1 - Math.pow(1 - x, 3)));
      if (x < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => { if (raf.current) cancelAnimationFrame(raf.current); };
  }, [target, ms]);
  return v;
}

function Eur({ value, decimals = 0 }: { value: number; decimals?: number }) {
  const v = useCountUp(value);
  return <>{formatCurrency(decimals ? Math.round(v * 100) / 100 : Math.round(v), "EUR")}</>;
}

export function TcoKpiCards({
  operationalEur,
  operationalMdl,
  monthlyAverageEur,
  perDayEur,
  daysOwned,
  expenseCount,
  unpaidTotalMdl = 0,
  purchasePriceEur,
  lastExpenseDate,
}: TcoKpiCardsProps) {
  const total = purchasePriceEur + operationalEur;
  const pctPurchase = total ? (purchasePriceEur / total) * 100 : 0;
  const [on, setOn] = useState(false);
  useEffect(() => { const id = requestAnimationFrame(() => setOn(true)); return () => cancelAnimationFrame(id); }, []);
  const rv = (i: number) => ({ style: { animationDelay: `${i * 90}ms` }, className: "bmw-rise" });

  return (
    <div className="space-y-4">
      {/* Hero: cost total + împărțirea achiziție / exploatare */}
      <div {...rv(0)} className="bmw-rise relative overflow-hidden rounded-2xl border border-idrive-border bg-idrive-surface shadow-idrive p-5 sm:p-6">
        <div className="bmw-glow" aria-hidden="true" />
        <div className="relative flex flex-col lg:flex-row lg:items-end lg:justify-between gap-5">
          <div className="min-w-0">
            <div className="text-[11px] font-mono uppercase tracking-widest text-idrive-cyan">Cost total de la cumpărare · date din ZenMoney</div>
            <div className="mt-1 text-4xl sm:text-5xl font-extrabold text-white font-mono tracking-tight tabular-nums">
              <Eur value={total} />
            </div>
            <div className="mt-1 text-xs font-mono text-slate-400">
              {expenseCount} cheltuieli · {daysOwned} zile în posesie{lastExpenseDate ? ` · ultima ${lastExpenseDate}` : ""}
            </div>
          </div>
          <div className="w-full lg:max-w-md">
            <div className="flex h-3 rounded-full overflow-hidden bg-black/30 gap-0.5" role="img" aria-label={`Achiziție ${pctPurchase.toFixed(0)}%, exploatare ${(100 - pctPurchase).toFixed(0)}%`}>
              <div className="bmw-bar bg-idrive-cyan" style={{ width: on ? `${pctPurchase}%` : "0%" }} />
              <div className="bmw-bar bg-amber-400" style={{ width: on ? `${100 - pctPurchase}%` : "0%" }} />
            </div>
            <div className="mt-2 flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs font-mono text-slate-300">
              <span><i className="inline-block w-2 h-2 rounded-full bg-idrive-cyan mr-1.5" />Achiziție & import {formatCurrency(purchasePriceEur, "EUR")}</span>
              <span><i className="inline-block w-2 h-2 rounded-full bg-amber-400 mr-1.5" />Exploatare {formatCurrency(operationalEur, "EUR")}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div {...rv(1)} className="bmw-rise bmw-card p-5 rounded-xl border border-idrive-border bg-idrive-surface shadow-idrive space-y-2">
          <div className="flex items-center justify-between text-xs font-mono text-idrive-textMuted uppercase">
            <span>Exploatare (fără achiziție)</span><CircleDollarSign className="w-4 h-4 text-idrive-cyan" />
          </div>
          <div className="text-2xl font-extrabold text-white font-mono tabular-nums"><Eur value={operationalEur} /></div>
          <div className="text-xs font-mono text-slate-400">≈ {formatNumber(operationalMdl, 0)} MDL · service, piese, combustibil, spălătorie</div>
        </div>

        <div {...rv(2)} className="bmw-rise bmw-card p-5 rounded-xl border border-idrive-border bg-idrive-surface shadow-idrive space-y-2">
          <div className="flex items-center justify-between text-xs font-mono text-idrive-textMuted uppercase">
            <span>Pe lună</span><TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-extrabold text-white font-mono tabular-nums"><Eur value={monthlyAverageEur} /></div>
          <div className="text-xs font-mono text-slate-400">medie de exploatare pe {daysOwned} zile</div>
        </div>

        <div {...rv(3)} className="bmw-rise bmw-card p-5 rounded-xl border border-idrive-border bg-idrive-surface shadow-idrive space-y-2">
          <div className="flex items-center justify-between text-xs font-mono text-idrive-textMuted uppercase">
            <span>Pe zi</span><Calendar className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-extrabold text-white font-mono tabular-nums"><Eur value={perDayEur} decimals={2} /></div>
          <div className="text-xs font-mono text-slate-400">cât costă mașina zilnic, fără achiziție</div>
        </div>

        <div
          {...rv(4)}
          className={`bmw-rise bmw-card p-5 rounded-xl border shadow-idrive space-y-2 ${unpaidTotalMdl > 0 ? "border-amber-800/60 bg-amber-950/20" : "border-emerald-900/60 bg-emerald-950/10"}`}
        >
          <div className={`flex items-center justify-between text-xs font-mono uppercase ${unpaidTotalMdl > 0 ? "text-amber-300" : "text-emerald-300"}`}>
            <span>Facturi neachitate</span>
            {unpaidTotalMdl > 0 ? <ShieldAlert className="w-4 h-4 text-amber-400" /> : <ShieldCheck className="w-4 h-4 text-emerald-400" />}
          </div>
          <div className={`text-2xl font-extrabold font-mono tabular-nums ${unpaidTotalMdl > 0 ? "text-amber-400" : "text-emerald-400"}`}>
            {formatNumber(unpaidTotalMdl, 2)} MDL
          </div>
          <div className={`text-xs font-mono ${unpaidTotalMdl > 0 ? "text-amber-300" : "text-emerald-300"}`}>
            {unpaidTotalMdl > 0 ? "Facturi în așteptare de plată" : "Nicio factură neachitată"}
          </div>
        </div>
      </div>
    </div>
  );
}
