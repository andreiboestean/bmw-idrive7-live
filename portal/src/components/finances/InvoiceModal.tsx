"use client";

import React, { useState } from "react";
import { Receipt, X, Printer, CheckCircle2, AlertCircle, Building2, Car } from "lucide-react";
import { formatNumber } from "@/lib/utils";

interface InvoiceModalProps {
  invoiceData: {
    invoiceNumber: string;
    date: string;
    vendor: string;
    vendorAddress?: string;
    client: string;
    vehicle: string;
    odometer: number;
    items: { code: string; name: string; qty: number; price: number; total: number }[];
    subtotal: number;
    vat20: number;
    grandTotalMdl: number;
    grandTotalEur: number;
    paymentStatus: string;
  };
}

export function InvoiceModal({ invoiceData }: InvoiceModalProps) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-blue-950/80 border border-idrive-cyan/50 text-idrive-cyan hover:bg-idrive-cyan hover:text-slate-950 text-[11px] font-mono font-semibold transition-all shadow-glowCyan cursor-pointer"
        title="Deschide și vizualizează factura fiscală oficială"
      >
        <Receipt className="w-3.5 h-3.5" />
        <span>Vezi Factura #{invoiceData.invoiceNumber}</span>
      </button>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
          <div className="w-full max-w-2xl rounded-xl border border-idrive-border bg-slate-900 p-6 shadow-2xl relative space-y-5 max-h-[90vh] overflow-y-auto font-mono text-xs text-slate-200">
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-slate-700/80 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-blue-950 border border-idrive-cyan/40 flex items-center justify-center text-idrive-cyan font-bold">
                  BMW
                </div>
                <div>
                  <h3 className="text-base font-bold text-white tracking-wide">
                    FACTURĂ FISCALĂ / ACT DE LUCRĂRI
                  </h3>
                  <p className="text-[11px] text-idrive-textMuted">
                    Nr. {invoiceData.invoiceNumber} • Data: {invoiceData.date}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
                  title="Tipărește factura"
                >
                  <Printer className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setIsOpen(false)}
                  className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Provider and Client Box */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-3.5 rounded-lg bg-slate-950 border border-slate-800 text-[11px]">
              <div className="space-y-1">
                <span className="text-[10px] uppercase font-bold text-idrive-cyan block">Furnizor Prestator:</span>
                <p className="font-bold text-white">{invoiceData.vendor}</p>
                <p className="text-slate-400">{invoiceData.vendorAddress || "Chișinău, Republica Moldova"}</p>
                <p className="text-slate-500">Dealer Autorizat BMW & MINI</p>
              </div>

              <div className="space-y-1">
                <span className="text-[10px] uppercase font-bold text-emerald-400 block">Beneficiar & Automobil:</span>
                <p className="font-bold text-white">{invoiceData.client}</p>
                <p className="text-slate-400">{invoiceData.vehicle}</p>
                <p className="text-slate-400">Kilometraj la intrare: <strong className="text-white">{formatNumber(invoiceData.odometer)} km</strong></p>
              </div>
            </div>

            {/* Status Badge */}
            <div className="flex items-center justify-between p-2.5 rounded-lg bg-amber-950/40 border border-amber-800/60 text-xs">
              <span className="text-slate-300">Stare Plată Factură:</span>
              <span className="px-2.5 py-0.5 rounded bg-amber-900/80 text-amber-300 border border-amber-700 font-bold uppercase tracking-wider text-[11px]">
                {invoiceData.paymentStatus}
              </span>
            </div>

            {/* Invoice Parts and Labor Items Table */}
            <div className="overflow-x-auto rounded-lg border border-slate-800">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="bg-slate-950 text-slate-400 uppercase text-[10px] border-b border-slate-800">
                    <th className="py-2 px-3">Cod Piesă / Operațiune</th>
                    <th className="py-2 px-3">Denumire Piese & Manoperă</th>
                    <th className="py-2 px-3 text-center">Cant.</th>
                    <th className="py-2 px-3 text-right">Preț Unitar (MDL)</th>
                    <th className="py-2 px-3 text-right">Total (MDL)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {invoiceData.items.map((item, idx) => (
                    <tr key={idx} className="hover:bg-slate-800/40">
                      <td className="py-2 px-3 text-idrive-cyan font-bold whitespace-nowrap">
                        {item.code}
                      </td>
                      <td className="py-2 px-3 text-white">
                        {item.name}
                      </td>
                      <td className="py-2 px-3 text-center whitespace-nowrap">
                        {item.qty}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-300 whitespace-nowrap">
                        {formatNumber(item.price, 2)}
                      </td>
                      <td className="py-2 px-3 text-right text-white font-bold whitespace-nowrap">
                        {formatNumber(item.total, 2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Totals Breakdown */}
            <div className="flex flex-col items-end space-y-1.5 pt-2 border-t border-slate-800 text-xs">
              <div className="flex justify-between w-64 text-slate-400">
                <span>Subtotal Piese & AW:</span>
                <span>{formatNumber(invoiceData.subtotal, 2)} MDL</span>
              </div>
              <div className="flex justify-between w-64 text-slate-400">
                <span>TVA (20%):</span>
                <span>{formatNumber(invoiceData.vat20, 2)} MDL</span>
              </div>
              <div className="flex justify-between w-64 text-base font-extrabold text-idrive-cyan pt-1 border-t border-slate-700">
                <span>TOTAL FACTURĂ:</span>
                <span>{formatNumber(invoiceData.grandTotalMdl, 2)} MDL</span>
              </div>
              <div className="text-[11px] text-slate-400">
                Echivalent curs ECB: <strong>€{formatNumber(invoiceData.grandTotalEur, 2)}</strong>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
