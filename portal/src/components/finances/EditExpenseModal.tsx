"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Edit2, X, Check } from "lucide-react";

interface EditExpenseModalProps {
  expense: {
    id: string;
    date: string | Date;
    category: string;
    description: string;
    amountOriginal: number;
    currencyOriginal: string;
    vendor?: string | null;
    odometer?: number | null;
    paymentStatus?: string;
    notes?: string | null;
  };
}

export function EditExpenseModal({ expense }: EditExpenseModalProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const initialDate = new Date(expense.date).toISOString().split("T")[0];
  const [date, setDate] = useState(initialDate);
  const [category, setCategory] = useState(expense.category);
  const [description, setDescription] = useState(expense.description);
  const [amountOriginal, setAmountOriginal] = useState(String(expense.amountOriginal));
  const [currencyOriginal, setCurrencyOriginal] = useState(expense.currencyOriginal);
  const [vendor, setVendor] = useState(expense.vendor || "");
  const [odometer, setOdometer] = useState(expense.odometer ? String(expense.odometer) : "");
  const [paymentStatus, setPaymentStatus] = useState(expense.paymentStatus || "PAID");
  const [notes, setNotes] = useState(expense.notes || "");

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);

    try {
      const res = await fetch(`/api/expenses/${expense.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date,
          category,
          description,
          amountOriginal: parseFloat(amountOriginal),
          currencyOriginal,
          vendor,
          odometer: odometer ? parseInt(odometer, 10) : null,
          paymentStatus,
          notes,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setIsOpen(false);
        router.refresh();
      } else {
        alert(data.error || "Eroare la redactare.");
      }
    } catch (err: any) {
      alert(err.message || "Eroare de rețea.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        className="p-1 rounded text-slate-400 hover:text-idrive-cyan hover:bg-slate-800 transition-colors"
        title="Redactează cheltuiala"
      >
        <Edit2 className="w-3.5 h-3.5" />
      </button>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-lg rounded-xl border border-idrive-border bg-idrive-surface p-6 shadow-2xl relative space-y-4 font-mono text-xs text-left">
            <div className="flex items-center justify-between border-b border-idrive-border pb-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Edit2 className="w-4 h-4 text-idrive-cyan" />
                <span>Redactare Cheltuială</span>
              </h3>
              <button
                onClick={() => setIsOpen(false)}
                className="p-1 rounded text-idrive-textMuted hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-300 block mb-1">Dată:</label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full rounded-lg bg-idrive-bg border border-idrive-border px-3 py-2 text-white focus:outline-none focus:border-idrive-cyan"
                  />
                </div>
                <div>
                  <label className="text-slate-300 block mb-1">Stare Plată:</label>
                  <select
                    value={paymentStatus}
                    onChange={(e) => setPaymentStatus(e.target.value)}
                    className="w-full rounded-lg bg-idrive-bg border border-idrive-border px-3 py-2 text-white font-bold focus:outline-none focus:border-idrive-cyan"
                  >
                    <option value="PAID">ACHITAT</option>
                    <option value="UNPAID">NEACHITAT (În așteptare)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-slate-300 block mb-1">Descriere:</label>
                <input
                  type="text"
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-lg bg-idrive-bg border border-idrive-border px-3 py-2 text-white focus:outline-none focus:border-idrive-cyan"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-300 block mb-1">Sumă:</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={amountOriginal}
                    onChange={(e) => setAmountOriginal(e.target.value)}
                    className="w-full rounded-lg bg-idrive-bg border border-idrive-border px-3 py-2 text-white focus:outline-none focus:border-idrive-cyan font-bold"
                  />
                </div>
                <div>
                  <label className="text-slate-300 block mb-1">Valută:</label>
                  <select
                    value={currencyOriginal}
                    onChange={(e) => setCurrencyOriginal(e.target.value)}
                    className="w-full rounded-lg bg-idrive-bg border border-idrive-border px-3 py-2 text-white focus:outline-none focus:border-idrive-cyan"
                  >
                    <option value="MDL">MDL</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="USD">USD ($)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-300 block mb-1">Furnizor / Service:</label>
                  <input
                    type="text"
                    value={vendor}
                    onChange={(e) => setVendor(e.target.value)}
                    className="w-full rounded-lg bg-idrive-bg border border-idrive-border px-3 py-2 text-white focus:outline-none focus:border-idrive-cyan"
                  />
                </div>
                <div>
                  <label className="text-slate-300 block mb-1">Kilometraj (km):</label>
                  <input
                    type="number"
                    value={odometer}
                    onChange={(e) => setOdometer(e.target.value)}
                    className="w-full rounded-lg bg-idrive-bg border border-idrive-border px-3 py-2 text-white focus:outline-none focus:border-idrive-cyan"
                  />
                </div>
              </div>

              <div>
                <label className="text-slate-300 block mb-1">Observații:</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-lg bg-idrive-bg border border-idrive-border px-3 py-2 text-white focus:outline-none focus:border-idrive-cyan"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-idrive-border">
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="px-4 py-2 rounded-lg bg-idrive-bg border border-idrive-border text-slate-300 hover:text-white"
                >
                  Anulează
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-4 py-2 rounded-lg bg-idrive-cyan text-slate-950 font-bold hover:bg-idrive-cyan/90 disabled:opacity-50"
                >
                  {loading ? "Se salvează..." : "Salvează Modificările"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
