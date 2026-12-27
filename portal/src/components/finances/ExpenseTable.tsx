"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Filter, Trash2, Receipt, Zap, Paperclip, ExternalLink } from "lucide-react";
import { formatDate, formatNumber } from "@/lib/utils";
import { InvoiceModal } from "./InvoiceModal";
import { EditExpenseModal } from "./EditExpenseModal";

interface Expense {
  id: string;
  zenmoneyId?: string | null;
  date: string | Date;
  category: string;
  description: string;
  amountOriginal: number;
  currencyOriginal: string;
  amountEur: number;
  exchangeRateEcb: number;
  odometer?: number | null;
  vendor?: string | null;
  receiptUrl?: string | null;
  invoiceDetails?: string | null;
  paymentStatus?: string;
  location?: string | null;
  fuelPriceRef?: number | null;
  savedVsFuelMdl?: number | null;
  notes?: string | null;
}

interface ExpenseTableProps {
  expenses: Expense[];
}

const CATEGORY_TAGS: Record<string, { label: string; badgeClass: string }> = {
  VEHICLE_PURCHASE: { label: "Achiziție Mașină", badgeClass: "bg-purple-950/90 text-purple-200 border-purple-700" },
  REPAIR: { label: "Reparație", badgeClass: "bg-red-950/70 text-red-300 border-red-800" },
  SERVICE: { label: "Revizie", badgeClass: "bg-blue-950/70 text-blue-300 border-blue-800" },
  FUEL: { label: "Combustibil", badgeClass: "bg-amber-950/70 text-amber-300 border-amber-800" },
  EV_CHARGING: { label: "Încărcare EV", badgeClass: "bg-cyan-950/70 text-cyan-300 border-cyan-800" },
  WASH_DETAILING: { label: "Detailing", badgeClass: "bg-emerald-950/70 text-emerald-300 border-emerald-800" },
  UPGRADE: { label: "Upgrade", badgeClass: "bg-purple-950/70 text-purple-300 border-purple-800" },
  TOLL: { label: "Taxă Drum / Înmatriculare", badgeClass: "bg-slate-800 text-slate-300 border-slate-700" },
};

export function ExpenseTable({ expenses }: ExpenseTableProps) {
  const router = useRouter();
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filteredExpenses = expenses.filter((exp) => {
    const matchesCategory = selectedCategory === "ALL" || exp.category === selectedCategory;
    const matchesSearch =
      exp.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (exp.vendor && exp.vendor.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (exp.notes && exp.notes.toLowerCase().includes(searchTerm.toLowerCase()));
    return matchesCategory && matchesSearch;
  });

  async function handleDelete(id: string, desc: string) {
    if (!confirm(`Sigur dorești să ștergi cheltuiala: "${desc}"?`)) return;

    setDeletingId(id);
    try {
      const res = await fetch(`/api/expenses?id=${id}`, { method: "DELETE" });
      if (res.ok) {
        router.refresh();
      } else {
        alert("Eroare la ștergere.");
      }
    } catch (err: any) {
      alert(err.message || "Eroare rețea.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="rounded-xl border border-idrive-border bg-idrive-surface shadow-idrive overflow-hidden space-y-4 p-5">
      {/* Search & Category Filter Toolbar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-3 text-idrive-textMuted" />
          <input
            type="text"
            placeholder="Căutare după descriere, furnizor, notă..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full rounded-lg bg-idrive-bg border border-idrive-border pl-9 pr-4 py-2 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-idrive-cyan"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
          <Filter className="w-4 h-4 text-idrive-textMuted shrink-0 hidden sm:block" />
          {["ALL", "REPAIR", "SERVICE", "FUEL", "EV_CHARGING", "WASH_DETAILING", "TOLL"].map(
            (cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-mono transition-all shrink-0 ${
                  selectedCategory === cat
                    ? "bg-idrive-cyan text-slate-950 font-bold shadow-glowCyan"
                    : "bg-idrive-bg text-slate-300 hover:text-white border border-idrive-border"
                }`}
              >
                {cat === "ALL" ? "Toate" : CATEGORY_TAGS[cat]?.label || cat}
              </button>
            )
          )}
        </div>
      </div>

      {/* Table Component */}
      <div className="overflow-x-auto rounded-lg border border-idrive-border">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-idrive-bg/90 border-b border-idrive-border text-[11px] font-mono uppercase text-idrive-textMuted">
              <th className="py-3 px-4">Data</th>
              <th className="py-3 px-4">Categorie</th>
              <th className="py-3 px-4">Descriere & Furnizor</th>
              <th className="py-3 px-4 text-center">Stare Plată</th>
              <th className="py-3 px-4 text-right">Sumă Originală</th>
              <th className="py-3 px-4 text-right">Total EUR</th>
              <th className="py-3 px-4 text-center">Acțiuni</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-idrive-border/50 font-mono">
            {filteredExpenses.length === 0 ? (
              <tr>
                <td colSpan={7} className="text-center py-8 text-idrive-textMuted">
                  Nicio tranzacție găsită conform filtrelor selectate.
                </td>
              </tr>
            ) : (
              filteredExpenses.map((exp) => {
                const tagInfo = CATEGORY_TAGS[exp.category] || {
                  label: exp.category,
                  badgeClass: "bg-slate-800 text-slate-300",
                };
                const isUnpaid = exp.paymentStatus === "UNPAID";

                let parsedInvoice = null;
                if (exp.invoiceDetails) {
                  try {
                    parsedInvoice = JSON.parse(exp.invoiceDetails);
                  } catch (e) {}
                }

                return (
                  <tr key={exp.id} className="hover:bg-idrive-surfaceHover/50 transition-colors">
                    <td className="py-3 px-4 whitespace-nowrap text-slate-300 font-semibold">
                      {formatDate(exp.date)}
                    </td>

                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase border ${tagInfo.badgeClass}`}
                      >
                        {tagInfo.label}
                      </span>
                    </td>

                    <td className="py-3 px-4 max-w-xs sm:max-w-md">
                      <div className="font-semibold text-white flex items-center gap-2">
                        <span>{exp.description}</span>
                        {exp.location === "NON_MD" && (
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-950 text-amber-300 border border-amber-800">
                            🌍 În afara MD
                          </span>
                        )}
                        {exp.location === "MD" && exp.category === "EV_CHARGING" && (
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-cyan-950 text-cyan-300 border border-cyan-800">
                            🇲🇩 În MD
                          </span>
                        )}
                      </div>

                      <div className="text-[11px] text-idrive-textMuted flex flex-wrap items-center gap-2 mt-1">
                        {exp.vendor && <span>🏢 {exp.vendor}</span>}
                        {exp.odometer && <span>• {formatNumber(exp.odometer)} km</span>}

                        {/* Calculated EV savings compared to petrol on that day */}
                        {exp.savedVsFuelMdl && (
                          <span className="text-emerald-400 font-semibold flex items-center gap-1">
                            <Zap className="w-3 h-3" />
                            Economisit vs benzină: +{formatNumber(exp.savedVsFuelMdl, 1)} MDL
                          </span>
                        )}

                        {/* Interactive Digital Invoice Viewer Button */}
                        {parsedInvoice && (
                          <InvoiceModal invoiceData={parsedInvoice} />
                        )}

                        {exp.receiptUrl && (
                          <a
                            href={exp.receiptUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-idrive-cyan hover:underline bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5"
                          >
                            <Paperclip className="w-3 h-3 text-idrive-cyan" />
                            <span>Factură / Atașament</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        )}
                      </div>
                    </td>

                    <td className="py-3 px-4 text-center whitespace-nowrap">
                      {isUnpaid ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-950 text-amber-300 border border-amber-700 animate-pulse">
                          NEACHITAT
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-950/60 text-emerald-400 border border-emerald-800">
                          ACHITAT
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-4 whitespace-nowrap text-right font-semibold text-slate-200">
                      {formatNumber(exp.amountOriginal, 2)} {exp.currencyOriginal}
                    </td>

                    <td className="py-3 px-4 whitespace-nowrap text-right font-bold text-idrive-cyan text-sm">
                      €{formatNumber(exp.amountEur, 2)}
                    </td>

                    <td className="py-3 px-4 text-center whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1">
                        <EditExpenseModal expense={exp} />
                        <button
                          onClick={() => handleDelete(exp.id, exp.description)}
                          disabled={deletingId === exp.id}
                          className="p-1 rounded text-slate-500 hover:text-red-400 hover:bg-red-950/40 transition-colors"
                          title="Șterge rând"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
