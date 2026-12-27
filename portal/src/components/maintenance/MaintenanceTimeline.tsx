"use client";

import React, { useState } from "react";
import {
  Wrench,
  Calendar,
  Receipt,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Package,
  FileText,
  Paperclip,
  ExternalLink,
  Image as ImageIcon,
  CircleDollarSign,
} from "lucide-react";
import { formatCurrency, formatDate, formatNumber } from "@/lib/utils";

interface Part {
  id: string;
  partNumber: string;
  nameRo: string;
  nameRu: string;
  category: string;
  oemBrand: string;
  unitPriceMdl: number;
  quantity: number;
  installedAtOdometer: number | null;
}

interface MaintenanceRecord {
  id: string;
  date: string | Date;
  odometer: number;
  title: string;
  category: string;
  description: string;
  partsCostMdl: number;
  laborCostMdl: number;
  totalCostMdl: number;
  totalCostEur: number;
  exchangeRateEcb: number;
  provider: string;
  invoicePdfUrl: string | null;
  paymentStatus?: string;
  expenseId?: string | null;
  zenmoneyId?: string | null;
  replacedParts: Part[];
}

interface MaintenanceTimelineProps {
  records: MaintenanceRecord[];
}

export function MaintenanceTimeline({ records }: MaintenanceTimelineProps) {
  const [expandedId, setExpandedId] = useState<string | null>(records[0]?.id || null);

  if (!records || records.length === 0) {
    return (
      <div className="p-8 text-center rounded-xl border border-idrive-border bg-idrive-surface font-mono text-xs text-idrive-textMuted">
        Nicio intrare de mentenanță înregistrată în dosarul mașinii.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {records.map((record) => {
        const isExpanded = expandedId === record.id;
        const partsCount = record.replacedParts ? record.replacedParts.length : 0;

        return (
          <div
            key={record.id}
            className="rounded-xl border border-idrive-border bg-idrive-surface shadow-idrive overflow-hidden transition-all"
          >
            {/* Record Header */}
            <div
              onClick={() => setExpandedId(isExpanded ? null : record.id)}
              className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer hover:bg-idrive-surfaceHover/50 transition-colors"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded text-xs font-mono font-bold bg-blue-950 text-idrive-cyan border border-idrive-cyan/30">
                    {formatNumber(record.odometer)} km
                  </span>
                  <span className="text-xs font-mono text-slate-400">
                    {formatDate(record.date)}
                  </span>
                  <span className="text-xs font-mono text-idrive-textMuted">•</span>
                  <span className="text-xs font-mono text-slate-300 font-semibold">
                    🏢 {record.provider}
                  </span>
                  {record.invoicePdfUrl && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-cyan-950 text-idrive-cyan border border-idrive-cyan/30">
                      <Paperclip className="w-3 h-3" />
                      <span>Factură / Poză atașată</span>
                    </span>
                  )}
                  {(record.zenmoneyId || record.expenseId) && (
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-950 text-emerald-400 border border-emerald-800"
                      title={record.zenmoneyId ? `ID ZenMoney: ${record.zenmoneyId}` : 'Legat de cheltuială'}
                    >
                      <CircleDollarSign className="w-3 h-3" />
                      <span>ZenMoney</span>
                    </span>
                  )}
                </div>

                <h3 className="text-base sm:text-lg font-bold text-white tracking-tight">
                  {record.title}
                </h3>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-4 font-mono">
                <div className="text-right">
                  <span className="text-base sm:text-lg font-extrabold text-idrive-cyan block">
                    €{formatNumber(record.totalCostEur, 2)}
                  </span>
                  <span className="text-[11px] text-idrive-textMuted block">
                    {formatNumber(record.totalCostMdl, 2)} MDL
                  </span>
                </div>

                <div className="p-1 rounded-md text-idrive-textMuted hover:text-white">
                  {isExpanded ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                </div>
              </div>
            </div>

            {/* Expanded Content Drawer */}
            {isExpanded && (
              <div className="p-5 pt-0 border-t border-idrive-border/60 space-y-5 bg-idrive-bg/40 font-mono text-xs">
                {/* Description Text */}
                <div className="p-3.5 rounded-lg bg-idrive-bg border border-idrive-border/80 text-slate-200 leading-relaxed">
                  <span className="text-[10px] uppercase font-bold text-idrive-cyan block mb-1">
                    Descriere Tehnică Intervenție:
                  </span>
                  <p>{record.description}</p>
                </div>

                {/* Attached Documents / Photos */}
                {record.invoicePdfUrl && (
                  <div className="p-3.5 rounded-lg bg-idrive-surface border border-idrive-border space-y-2">
                    <span className="text-[10px] uppercase font-bold text-idrive-cyan flex items-center gap-1.5">
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>Facturi & Poze Salvate pe Server:</span>
                    </span>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {record.invoicePdfUrl.split(",").map((rawUrl, i) => {
                        const url = rawUrl.trim();
                        if (!url) return null;
                        const isImg = url.match(/\.(jpg|jpeg|png|webp|gif|heic)$/i);
                        return (
                          <a
                            key={i}
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-idrive-bg border border-idrive-cyan/40 text-idrive-cyan text-xs font-bold hover:bg-idrive-cyan/10 transition-colors"
                          >
                            {isImg ? (
                              <ImageIcon className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <FileText className="w-3.5 h-3.5 text-idrive-cyan" />
                            )}
                            <span>{isImg ? `Vezi Poză #${i + 1}` : `Vezi Factură PDF #${i + 1}`}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* ZenMoney Linked Transaction Status */}
                {(record.zenmoneyId || record.expenseId) && (
                  <div className="p-3 rounded-lg bg-emerald-950/20 border border-emerald-800/40 flex items-center justify-between font-mono">
                    <span className="text-emerald-400 font-bold flex items-center gap-1.5 text-xs">
                      <CircleDollarSign className="w-3.5 h-3.5" />
                      <span>Conectat la cheltuială din ZenMoney</span>
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {record.zenmoneyId ? `Zen ID: ${record.zenmoneyId.slice(0, 13)}...` : 'ID asociat'}
                    </span>
                  </div>
                )}

                {/* Payment Status Badge */}
                {record.paymentStatus && (
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] uppercase text-slate-400">Stare plată lucrare:</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        record.paymentStatus === "UNPAID"
                          ? "bg-amber-950 text-amber-300 border border-amber-700"
                          : "bg-emerald-950 text-emerald-400 border border-emerald-800"
                      }`}
                    >
                      {record.paymentStatus === "UNPAID" ? "Neachitat (În așteptare)" : "Achitat"}
                    </span>
                  </div>
                )}

                {/* Replaced Parts Registry Table */}
                {partsCount > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                        <Package className="w-3.5 h-3.5 text-idrive-cyan" />
                        <span>Piese Înlocuite Înregistrate în PartRegistry ({partsCount}):</span>
                      </span>
                      <span className="text-[11px] text-idrive-textMuted">
                        Coduri Oficiale BMW OE
                      </span>
                    </div>

                    <div className="overflow-x-auto rounded-lg border border-idrive-border">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-idrive-bg border-b border-idrive-border text-[10px] uppercase text-idrive-textMuted font-mono">
                            <th className="py-2.5 px-3">Cod Piesă OE</th>
                            <th className="py-2.5 px-3">Denumire Română / Rusă</th>
                            <th className="py-2.5 px-3">Producător OEM</th>
                            <th className="py-2.5 px-3 text-center">Cant.</th>
                            <th className="py-2.5 px-3 text-right">Preț Unitar (MDL)</th>
                            <th className="py-2.5 px-3 text-right">Total (MDL)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-idrive-border/50">
                          {record.replacedParts.map((part) => (
                            <tr key={part.id} className="hover:bg-idrive-surfaceHover/50 transition-colors">
                              <td className="py-2.5 px-3 whitespace-nowrap font-bold text-idrive-cyan">
                                {part.partNumber}
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="text-white font-semibold">{part.nameRo}</div>
                                <div className="text-[10px] text-slate-400">{part.nameRu}</div>
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap text-slate-300">
                                {part.oemBrand}
                              </td>
                              <td className="py-2.5 px-3 text-center whitespace-nowrap font-bold text-white">
                                {part.quantity}
                              </td>
                              <td className="py-2.5 px-3 text-right whitespace-nowrap text-slate-300">
                                {formatNumber(part.unitPriceMdl, 2)}
                              </td>
                              <td className="py-2.5 px-3 text-right whitespace-nowrap font-bold text-white">
                                {formatNumber(part.unitPriceMdl * part.quantity, 2)} MDL
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Labor and Cost Breakdown Footer */}
                <div className="p-3.5 rounded-lg bg-idrive-surface border border-idrive-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div className="space-y-1">
                    <span className="text-[10px] text-idrive-textMuted uppercase block">
                      Repartizare Cost Factură Service:
                    </span>
                    <div className="flex items-center gap-4 text-slate-300">
                      <span>Piese: <strong className="text-white">{formatNumber(record.partsCostMdl, 2)} MDL</strong></span>
                      <span>Manoperă (AW): <strong className="text-white">{formatNumber(record.laborCostMdl, 2)} MDL</strong></span>
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="text-[10px] text-idrive-textMuted block">
                      Total Facturat (cu TVA 20%):
                    </span>
                    <span className="text-base font-extrabold text-idrive-cyan">
                      {formatNumber(record.totalCostMdl, 2)} MDL (€{formatNumber(record.totalCostEur, 2)})
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
