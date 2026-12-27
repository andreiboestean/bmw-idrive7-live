"use client";

import React from "react";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Legend,
} from "recharts";

interface CategoryData {
  name: string;
  value: number;
}

interface ExpenseChartsProps {
  categoryData: CategoryData[];
  monthlyData: { month: string; amountEur: number }[];
}

const CATEGORY_COLORS: Record<string, string> = {
  REPAIR: "#EF4444", // Red (Lear Safety Box, Cardan incident)
  SERVICE: "#1C69D2", // BMW M Blue
  FUEL: "#F59E0B", // Amber
  EV_CHARGING: "#00A3E0", // BMW PHEV Turquoise
  WASH_DETAILING: "#10B981", // Emerald
  UPGRADE: "#8B5CF6", // Purple (Dashcam kit)
  TOLL: "#6B7280", // Gray
};

const CATEGORY_NAMES_RO: Record<string, string> = {
  REPAIR: "Reparații Excepționale",
  SERVICE: "Revizii Periodice",
  FUEL: "Benzină (B58)",
  EV_CHARGING: "Energie Electrică HV",
  WASH_DETAILING: "Spălătorie & Detailing",
  UPGRADE: "Upgrade & Accesorii",
  TOLL: "Taxe de Drum & Vignete",
};

export function ExpenseCharts({ categoryData, monthlyData }: ExpenseChartsProps) {
  const formattedCategories = categoryData.map((c) => ({
    ...c,
    displayName: CATEGORY_NAMES_RO[c.name] || c.name,
    color: CATEGORY_COLORS[c.name] || "#00A3E0",
  }));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Category Breakdown (Pie Chart) */}
      <div className="rounded-xl border border-idrive-border bg-idrive-surface p-5 shadow-idrive space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-200 font-mono">
            Repartiție Cheltuieli pe Categorii (EUR)
          </h3>
          <span className="text-[11px] font-mono text-idrive-cyan">
            Ponderea Reparațiilor & Întreținerii
          </span>
        </div>

        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={formattedCategories}
                cx="50%"
                cy="50%"
                innerRadius={60}
                outerRadius={85}
                paddingAngle={4}
                dataKey="value"
                isAnimationActive={false}
                nameKey="displayName"
              >
                {formattedCategories.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.color} stroke="#151A23" strokeWidth={2} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{
                  backgroundColor: "#0B0E14",
                  borderColor: "#232B38",
                  borderRadius: "8px",
                  fontSize: "12px",
                  color: "#E2E8F0",
                  fontFamily: "monospace",
                }}
                formatter={(value: any) => [`€${Number(value).toFixed(2)}`, "Cost Total"]}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-idrive-border/50 text-[11px] font-mono">
          {formattedCategories.map((cat) => (
            <div key={cat.name} className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: cat.color }} />
              <span className="text-slate-300 truncate" title={cat.displayName}>
                {cat.displayName}:
              </span>
              <span className="text-white font-bold ml-auto">€{cat.value.toFixed(0)}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Monthly Timeline Spend (Bar Chart) */}
      <div className="rounded-xl border border-idrive-border bg-idrive-surface p-5 shadow-idrive space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-200 font-mono">
            Evoluție Lunară Cheltuieli (EUR)
          </h3>
          <span className="text-[11px] font-mono text-idrive-textMuted">
            Ultimele Luni
          </span>
        </div>

        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={monthlyData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#232B38" />
              <XAxis dataKey="month" stroke="#8A99AD" fontSize={11} tickLine={false} />
              <YAxis stroke="#8A99AD" fontSize={11} tickLine={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#0B0E14",
                  borderColor: "#232B38",
                  borderRadius: "8px",
                  fontSize: "12px",
                  color: "#E2E8F0",
                  fontFamily: "monospace",
                }}
                formatter={(value: any) => [`€${Number(value).toFixed(2)}`, "Cheltuieli"]}
              />
              <Bar isAnimationActive={false} dataKey="amountEur" fill="#00A3E0" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {monthlyData.length > 0 && (() => {
          const peak = [...monthlyData].sort((a, b) => b.amountEur - a.amountEur)[0];
          return (
            <div className="p-2.5 rounded-lg bg-idrive-bg border border-idrive-border/50 text-[11px] font-mono text-slate-400 flex items-center justify-between">
              <span>Vârf lunar operațional: {peak.month}</span>
              <span className="text-red-400 font-bold">€{peak.amountEur.toFixed(2)}</span>
            </div>
          );
        })()}
      </div>
    </div>
  );
}
