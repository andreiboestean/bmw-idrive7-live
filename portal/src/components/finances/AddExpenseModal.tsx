"use client";

import React, { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  PlusCircle,
  X,
  DollarSign,
  Upload,
  FileText,
  Paperclip,
  ExternalLink,
  Trash2,
  Loader2,
  CheckCircle2,
  Image as ImageIcon,
} from "lucide-react";

export function AddExpenseModal() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  // Form states
  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  const [category, setCategory] = useState("SERVICE");
  const [description, setDescription] = useState("");
  const [amountOriginal, setAmountOriginal] = useState("");
  const [currencyOriginal, setCurrencyOriginal] = useState("MDL");
  const [odometer, setOdometer] = useState("75860");
  const [vendor, setVendor] = useState("");
  const [notes, setNotes] = useState("");

  // Upload state
  const [receiptUrl, setReceiptUrl] = useState("");
  const [receiptFileName, setReceiptFileName] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    setUploadError("");

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setReceiptUrl(data.url);
        setReceiptFileName(file.name);
      } else {
        throw new Error(data.error || "Eroare la încărcarea pe server.");
      }
    } catch (err: any) {
      setUploadError(err.message || "Eroare rețea la încărcare.");
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  function removeFile() {
    setReceiptUrl("");
    setReceiptFileName("");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!description || !amountOriginal) return;

    setLoading(true);
    try {
      const res = await fetch("/api/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date,
          category,
          description,
          amountOriginal,
          currencyOriginal,
          odometer: odometer ? parseInt(odometer, 10) : null,
          vendor,
          receiptUrl: receiptUrl || null,
          notes,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setIsOpen(false);
        // Reset form
        setDescription("");
        setAmountOriginal("");
        setVendor("");
        setNotes("");
        setReceiptUrl("");
        setReceiptFileName("");
        setUploadError("");
        router.refresh();
      } else {
        alert(data.error || "Eroare la salvarea cheltuielii.");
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
        className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs shadow-md transition-all active:scale-95"
      >
        <PlusCircle className="w-4 h-4" />
        <span>Adaugă Cheltuială Nouă</span>
      </button>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150 overflow-y-auto">
          <div className="w-full max-w-lg rounded-xl border border-idrive-border bg-idrive-surface p-6 shadow-2xl relative space-y-4 my-8">
            <div className="flex items-center justify-between border-b border-idrive-border pb-3">
              <h3 className="text-base font-bold text-white font-mono flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-emerald-400" />
                <span>Înregistrează Cheltuială BMW X5</span>
              </h3>
              <button
                onClick={() => setIsOpen(false)}
                className="p-1 rounded text-idrive-textMuted hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3 font-mono text-xs">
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
                  <label className="text-slate-300 block mb-1">Categorie:</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-lg bg-idrive-bg border border-idrive-border px-3 py-2 text-white focus:outline-none focus:border-idrive-cyan"
                  >
                    <option value="SERVICE">Revizie Tehnică / Schimb Ulei</option>
                    <option value="REPAIR">Reparație / Piese</option>
                    <option value="FUEL">Combustibil Benzină</option>
                    <option value="EV_CHARGING">Încărcare Baterie HV</option>
                    <option value="WASH_DETAILING">Spălătorie & Detailing</option>
                    <option value="UPGRADE">Upgrade & Accesorii</option>
                    <option value="TOLL">Asigurare & Vignietă</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-slate-300 block mb-1">Descriere:</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Plin Petrom 98 Extra, Revizie 80k km, Schimb bujii"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-lg bg-idrive-bg border border-idrive-border px-3 py-2 text-white placeholder-slate-600 focus:outline-none focus:border-idrive-cyan"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-300 block mb-1">Sumă:</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    placeholder="Ex: 1450"
                    value={amountOriginal}
                    onChange={(e) => setAmountOriginal(e.target.value)}
                    className="w-full rounded-lg bg-idrive-bg border border-idrive-border px-3 py-2 text-white placeholder-slate-600 focus:outline-none focus:border-idrive-cyan"
                  />
                </div>
                <div>
                  <label className="text-slate-300 block mb-1">Valută:</label>
                  <select
                    value={currencyOriginal}
                    onChange={(e) => setCurrencyOriginal(e.target.value)}
                    className="w-full rounded-lg bg-idrive-bg border border-idrive-border px-3 py-2 text-white focus:outline-none focus:border-idrive-cyan"
                  >
                    <option value="MDL">MDL (Leu Moldovenesc)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="USD">USD ($)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-300 block mb-1">Kilometraj (km):</label>
                  <input
                    type="number"
                    placeholder="Ex: 76100"
                    value={odometer}
                    onChange={(e) => setOdometer(e.target.value)}
                    className="w-full rounded-lg bg-idrive-bg border border-idrive-border px-3 py-2 text-white placeholder-slate-600 focus:outline-none focus:border-idrive-cyan"
                  />
                </div>
                <div>
                  <label className="text-slate-300 block mb-1">Furnizor / Service:</label>
                  <input
                    type="text"
                    placeholder="Ex: BMW Service, Fuel Station, EV Charger"
                    value={vendor}
                    onChange={(e) => setVendor(e.target.value)}
                    className="w-full rounded-lg bg-idrive-bg border border-idrive-border px-3 py-2 text-white placeholder-slate-600 focus:outline-none focus:border-idrive-cyan"
                  />
                </div>
              </div>

              {/* Upload Poză / Factură pe Server */}
              <div className="p-3 rounded-lg bg-idrive-bg border border-idrive-border space-y-2">
                <label className="text-slate-300 font-bold flex items-center gap-1.5">
                  <Paperclip className="w-4 h-4 text-emerald-400" />
                  <span>Atașează Poză Bon / Factură (Salvare pe server):</span>
                </label>

                {!receiptUrl ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-emerald-500/50 bg-slate-900/80 hover:bg-slate-900 text-emerald-400 text-xs font-semibold cursor-pointer transition-all ${
                        isUploading ? "opacity-50 cursor-not-allowed" : "hover:border-emerald-400"
                      }`}
                    >
                      {isUploading ? (
                        <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                      ) : (
                        <Upload className="w-4 h-4" />
                      )}
                      <span>
                        {isUploading ? "Se încarcă pe server..." : "+ Încarcă Poză / Factură PDF"}
                      </span>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*,application/pdf"
                        onChange={handleFileUpload}
                        disabled={isUploading}
                        className="hidden"
                      />
                    </label>
                    <span className="text-[11px] text-slate-400">
                      PDF, JPG, PNG (max 25MB)
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center justify-between bg-slate-900/90 border border-slate-700 rounded-lg px-3 py-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {receiptUrl.match(/\.(jpg|jpeg|png|webp|gif|heic)$/i) ? (
                        <ImageIcon className="w-4 h-4 text-emerald-400 shrink-0" />
                      ) : (
                        <FileText className="w-4 h-4 text-idrive-cyan shrink-0" />
                      )}
                      <span className="text-white text-xs truncate max-w-xs">
                        {receiptFileName || "Fișier atașat"}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 font-bold bg-emerald-950/80 px-1.5 py-0.5 rounded border border-emerald-800">
                        <CheckCircle2 className="w-3 h-3" />
                        Salvat pe server
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={receiptUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] text-idrive-cyan hover:underline flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800"
                      >
                        <span>Vezi</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        onClick={removeFile}
                        className="text-red-400 hover:text-red-300 p-1"
                        title="Șterge atașamentul"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {uploadError && (
                  <p className="text-[11px] text-red-400 font-medium">{uploadError}</p>
                )}
              </div>

              <div>
                <label className="text-slate-300 block mb-1">Observații / Detalii suplimentare:</label>
                <textarea
                  rows={2}
                  placeholder="Ex: Factură atașată, schimbat și lichid de frână"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-lg bg-idrive-bg border border-idrive-border px-3 py-2 text-white placeholder-slate-600 focus:outline-none focus:border-idrive-cyan"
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
                  disabled={loading || isUploading}
                  className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold disabled:opacity-50"
                >
                  {loading ? "Se salvează..." : "Salvează Cheltuiala"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
