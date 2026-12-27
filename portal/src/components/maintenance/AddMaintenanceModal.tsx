"use client";

import React, { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  PlusCircle,
  X,
  Wrench,
  Package,
  Trash2,
  Upload,
  FileText,
  Paperclip,
  ExternalLink,
  CheckCircle2,
  Loader2,
  CircleDollarSign,
  Link2,
  Image as ImageIcon,
} from "lucide-react";

interface PartInput {
  partNumber: string;
  nameRo: string;
  nameRu: string;
  oemBrand: string;
  unitPriceMdl: string;
  quantity: string;
}

interface UploadedDoc {
  url: string;
  name: string;
}

interface ZenmoneyExpense {
  id: string;
  zenmoneyId?: string | null;
  date: string | Date;
  category: string;
  description: string;
  amountOriginal: number;
  currencyOriginal: string;
  amountEur: number;
  vendor?: string | null;
  receiptUrl?: string | null;
}

export function AddMaintenanceModal() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  // Form state
  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  const [odometer, setOdometer] = useState("75860");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("SERVICE");
  const [provider, setProvider] = useState("BMW Service");
  const [description, setDescription] = useState("");
  const [laborCostMdl, setLaborCostMdl] = useState("");
  const [partsCostMdl, setPartsCostMdl] = useState("");
  const [paymentStatus, setPaymentStatus] = useState("PAID");

  const [parts, setParts] = useState<PartInput[]>([]);

  // Upload state
  const [uploadedDocs, setUploadedDocs] = useState<UploadedDoc[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");

  // ZenMoney Linking state
  const [availableExpenses, setAvailableExpenses] = useState<ZenmoneyExpense[]>([]);
  const [selectedExpenseId, setSelectedExpenseId] = useState("");
  const [loadingExpenses, setLoadingExpenses] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setLoadingExpenses(true);
      fetch("/api/expenses")
        .then((res) => res.json())
        .then((data) => {
          if (data.success && Array.isArray(data.data)) {
            setAvailableExpenses(data.data);
          }
        })
        .catch(() => {})
        .finally(() => setLoadingExpenses(false));
    }
  }, [isOpen]);

  function handleSelectExpense(e: React.ChangeEvent<HTMLSelectElement>) {
    const expId = e.target.value;
    setSelectedExpenseId(expId);

    if (!expId) return;

    const exp = availableExpenses.find((x) => x.id === expId);
    if (!exp) return;

    // Auto-fill date
    try {
      const d = new Date(exp.date);
      if (!isNaN(d.getTime())) {
        setDate(d.toISOString().split("T")[0]);
      }
    } catch {}

    // Auto-fill title if empty
    if (!title || title.trim() === "") {
      setTitle(exp.description);
    }

    // Auto-fill provider if available
    if (exp.vendor && exp.vendor !== "Zenmoney") {
      setProvider(exp.vendor);
    }

    // Match category
    if (exp.category === "HIGH_VOLTAGE" || exp.category === "REPAIR") {
      setCategory(exp.category === "HIGH_VOLTAGE" ? "HIGH_VOLTAGE" : "DRIVETRAIN");
    }

    // Pre-fill costs if in MDL
    if (exp.currencyOriginal === "MDL") {
      const preTax = (exp.amountOriginal / 1.2).toFixed(2);
      if (!partsCostMdl && !laborCostMdl) {
        setLaborCostMdl(preTax);
      }
    }

    // Pre-fill attached receipt if already existed
    if (exp.receiptUrl && uploadedDocs.length === 0) {
      setUploadedDocs([{ url: exp.receiptUrl, name: "Factură existentă ZenMoney" }]);
    }
  }

  function addPartRow() {
    setParts([
      ...parts,
      {
        partNumber: "",
        nameRo: "",
        nameRu: "",
        oemBrand: "BMW OE",
        unitPriceMdl: "",
        quantity: "1",
      },
    ]);
  }

  function removePartRow(index: number) {
    setParts(parts.filter((_, idx) => idx !== index));
  }

  function updatePartRow(index: number, field: keyof PartInput, value: string) {
    const updated = [...parts];
    updated[index][field] = value;
    setParts(updated);

    // Auto-calculate partsCostMdl
    const sum = updated.reduce((acc, p) => {
      const price = parseFloat(p.unitPriceMdl) || 0;
      const qty = parseInt(p.quantity, 10) || 1;
      return acc + price * qty;
    }, 0);
    if (sum > 0) setPartsCostMdl(sum.toFixed(2));
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsUploading(true);
    setUploadError("");

    try {
      const newDocs: UploadedDoc[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const formData = new FormData();
        formData.append("file", file);

        const res = await fetch("/api/upload", {
          method: "POST",
          body: formData,
        });

        const data = await res.json();
        if (res.ok && data.success) {
          newDocs.push({
            url: data.url,
            name: file.name,
          });
        } else {
          throw new Error(data.error || `Eroare la încărcarea fișierului ${file.name}`);
        }
      }

      setUploadedDocs((prev) => [...prev, ...newDocs]);
    } catch (err: any) {
      setUploadError(err.message || "Eroare la încărcarea pe server.");
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  function removeUploadedDoc(index: number) {
    setUploadedDocs((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title || !odometer || !description) return;

    setLoading(true);
    try {
      const invoicePdfUrl = uploadedDocs.map((d) => d.url).join(",");
      const selectedExp = availableExpenses.find((x) => x.id === selectedExpenseId);

      const res = await fetch("/api/maintenance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date,
          odometer,
          title,
          category,
          provider,
          description,
          laborCostMdl: parseFloat(laborCostMdl) || 0,
          partsCostMdl: parseFloat(partsCostMdl) || 0,
          paymentStatus,
          invoicePdfUrl: invoicePdfUrl || null,
          expenseId: selectedExpenseId || null,
          zenmoneyId: selectedExp?.zenmoneyId || null,
          parts: parts.filter((p) => p.partNumber.trim() !== ""),
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setIsOpen(false);
        // Reset form
        setTitle("");
        setDescription("");
        setLaborCostMdl("");
        setPartsCostMdl("");
        setParts([]);
        setUploadedDocs([]);
        setSelectedExpenseId("");
        setUploadError("");
        router.refresh();
      } else {
        alert(data.error || "Eroare la salvarea fișei de service.");
      }
    } catch (err: any) {
      alert(err.message || "Eroare rețea.");
    } finally {
      setLoading(false);
    }
  }

  const selectedExpense = availableExpenses.find((x) => x.id === selectedExpenseId);

  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-idrive-cyan text-slate-950 font-bold text-xs shadow-glowCyan hover:bg-idrive-cyan/90 transition-all active:scale-95"
      >
        <PlusCircle className="w-4 h-4" />
        <span>Înregistrează Intervenție Service</span>
      </button>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-xl border border-idrive-border bg-idrive-surface p-6 shadow-2xl relative space-y-4 my-8">
            <div className="flex items-center justify-between border-b border-idrive-border pb-3">
              <h3 className="text-base font-bold text-white font-mono flex items-center gap-2">
                <Wrench className="w-4 h-4 text-idrive-cyan" />
                <span>Adaugă Lucrare de Service & Piese Înlocuite</span>
              </h3>
              <button
                onClick={() => setIsOpen(false)}
                className="p-1 rounded text-idrive-textMuted hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 font-mono text-xs">
              {/* Conectare cu Tranzacție ZenMoney */}
              <div className="p-3 rounded-lg bg-idrive-bg border border-idrive-border space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-slate-300 font-bold flex items-center gap-1.5 text-xs">
                    <CircleDollarSign className="w-4 h-4 text-emerald-400" />
                    <span>Leagă de o cheltuială existentă în ZenMoney:</span>
                  </label>
                  {selectedExpenseId && (
                    <span className="text-[10px] text-emerald-400 font-bold bg-emerald-950 px-2 py-0.5 rounded border border-emerald-800 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      Legat de ZenMoney
                    </span>
                  )}
                </div>

                <select
                  value={selectedExpenseId}
                  onChange={handleSelectExpense}
                  disabled={loadingExpenses}
                  className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-white text-xs focus:outline-none focus:border-idrive-cyan font-mono"
                >
                  <option value="">
                    {loadingExpenses
                      ? "Se încarcă lista cheltuielilor..."
                      : "-- Fără legătură ZenMoney (creează tranzacție nouă) --"}
                  </option>
                  {availableExpenses.map((exp) => {
                    const dStr =
                      typeof exp.date === "string"
                        ? exp.date.split("T")[0]
                        : new Date(exp.date).toISOString().split("T")[0];
                    return (
                      <option key={exp.id} value={exp.id}>
                        {dStr} • {exp.amountOriginal} {exp.currencyOriginal} (€{exp.amountEur}) — {exp.description} {exp.vendor ? `[${exp.vendor}]` : ""} {exp.zenmoneyId ? "(ZenMoney)" : ""}
                      </option>
                    );
                  })}
                </select>

                {selectedExpense && (
                  <div className="p-2.5 rounded bg-slate-900/90 border border-emerald-900/40 text-[11px] text-slate-300 space-y-1">
                    <div className="flex items-center justify-between font-mono">
                      <span className="text-emerald-400 font-bold flex items-center gap-1">
                        <Link2 className="w-3.5 h-3.5" />
                        Tranzacție selectată din registru:
                      </span>
                      <span className="text-slate-400 text-[10px]">
                        {selectedExpense.zenmoneyId
                          ? `ZenMoney ID: ${selectedExpense.zenmoneyId.slice(0, 8)}...`
                          : `ID intern: ${selectedExpense.id.slice(0, 8)}...`}
                      </span>
                    </div>
                    <div className="text-white font-medium">{selectedExpense.description}</div>
                    <div className="flex flex-wrap items-center gap-3 text-slate-400 font-mono text-[10px] pt-0.5">
                      <span>Sumă: <strong className="text-white">{selectedExpense.amountOriginal} {selectedExpense.currencyOriginal}</strong></span>
                      <span>Echivalent: <strong className="text-emerald-400">€{selectedExpense.amountEur}</strong></span>
                      <span>Cont: <strong className="text-slate-200">{selectedExpense.vendor || "ZenMoney"}</strong></span>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-slate-300 block mb-1">Dată Intervenție:</label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full rounded-lg bg-idrive-bg border border-idrive-border px-3 py-2 text-white focus:outline-none focus:border-idrive-cyan"
                  />
                </div>
                <div>
                  <label className="text-slate-300 block mb-1">Kilometraj (km):</label>
                  <input
                    type="number"
                    required
                    value={odometer}
                    onChange={(e) => setOdometer(e.target.value)}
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
                    <option value="SERVICE">Revizie Periodică</option>
                    <option value="DRIVETRAIN">Transmisie / Cardan / VTG</option>
                    <option value="HIGH_VOLTAGE">Baterie HV / Safety Box</option>
                    <option value="ENGINE">Motor B58 / Răcire</option>
                    <option value="BRAKES">Frâne / Suspensie</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-300 block mb-1">Titlu Lucrare:</label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: Schimb ulei cutie transfer ATC 13 & bujii"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full rounded-lg bg-idrive-bg border border-idrive-border px-3 py-2 text-white focus:outline-none focus:border-idrive-cyan"
                  />
                </div>
                <div>
                  <label className="text-slate-300 block mb-1">Furnizor / Service Auto:</label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: BMW Service, Independent, DIY"
                    value={provider}
                    onChange={(e) => setProvider(e.target.value)}
                    className="w-full rounded-lg bg-idrive-bg border border-idrive-border px-3 py-2 text-white focus:outline-none focus:border-idrive-cyan"
                  />
                </div>
              </div>

              <div>
                <label className="text-slate-300 block mb-1">Descriere Tehnică Intervenție:</label>
                <textarea
                  rows={2}
                  required
                  placeholder="Detalii despre diagnosticare, proceduri efectuate, simptome remediate..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-lg bg-idrive-bg border border-idrive-border px-3 py-2 text-white focus:outline-none focus:border-idrive-cyan"
                />
              </div>

              {/* Parts Sub-Form */}
              <div className="space-y-2 p-3 rounded-lg bg-idrive-bg border border-idrive-border">
                <div className="flex items-center justify-between">
                  <span className="text-slate-300 font-bold flex items-center gap-1.5">
                    <Package className="w-4 h-4 text-idrive-cyan" />
                    <span>Piese Înlocuite (PartRegistry):</span>
                  </span>
                  <button
                    type="button"
                    onClick={addPartRow}
                    className="px-2.5 py-1 rounded bg-slate-800 text-idrive-cyan border border-idrive-cyan/30 text-[11px] hover:bg-slate-700"
                  >
                    + Adaugă Piesă
                  </button>
                </div>

                {parts.length === 0 ? (
                  <p className="text-[11px] text-idrive-textMuted py-1">
                    Nicio piesă adăugată manual. Apasă "+ Adaugă Piesă" dacă s-au înlocuit repere.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {parts.map((p, idx) => (
                      <div key={idx} className="grid grid-cols-6 gap-2 items-center bg-slate-900/60 p-2 rounded">
                        <input
                          type="text"
                          placeholder="Cod OE (ex: 27107593440)"
                          value={p.partNumber}
                          onChange={(e) => updatePartRow(idx, "partNumber", e.target.value)}
                          className="col-span-2 bg-idrive-bg border border-slate-700 rounded px-2 py-1 text-white text-[11px]"
                        />
                        <input
                          type="text"
                          placeholder="Denumire (ex: Flanșă ieșire)"
                          value={p.nameRo}
                          onChange={(e) => updatePartRow(idx, "nameRo", e.target.value)}
                          className="col-span-2 bg-idrive-bg border border-slate-700 rounded px-2 py-1 text-white text-[11px]"
                        />
                        <input
                          type="number"
                          placeholder="Preț MDL"
                          value={p.unitPriceMdl}
                          onChange={(e) => updatePartRow(idx, "unitPriceMdl", e.target.value)}
                          className="bg-idrive-bg border border-slate-700 rounded px-2 py-1 text-white text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={() => removePartRow(idx)}
                          className="text-red-400 hover:text-red-300 p-1 flex justify-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Upload Poze / Facturi cu Salvare pe Server */}
              <div className="p-3 rounded-lg bg-idrive-bg border border-idrive-border space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-slate-300 font-bold flex items-center gap-1.5">
                    <Paperclip className="w-4 h-4 text-idrive-cyan" />
                    <span>Atașamente Factură & Poze Service (Salvare pe server):</span>
                  </span>
                  <span className="text-[10px] text-idrive-textMuted">
                    {uploadedDocs.length} fișier(e) salvat(e)
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <label
                    className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-idrive-cyan/50 bg-slate-900/80 hover:bg-slate-900 text-idrive-cyan text-xs font-semibold cursor-pointer transition-all ${
                      isUploading ? "opacity-50 cursor-not-allowed" : "hover:border-idrive-cyan"
                    }`}
                  >
                    {isUploading ? (
                      <Loader2 className="w-4 h-4 animate-spin text-idrive-cyan" />
                    ) : (
                      <Upload className="w-4 h-4" />
                    )}
                    <span>
                      {isUploading ? "Se încarcă pe server..." : "+ Încarcă Poză / Factură"}
                    </span>
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept="image/*,application/pdf"
                      onChange={handleFileUpload}
                      disabled={isUploading}
                      className="hidden"
                    />
                  </label>
                  <span className="text-[11px] text-slate-400">
                    Formate: PDF, JPG, PNG, WEBP (salvate persistent pe server)
                  </span>
                </div>

                {uploadError && (
                  <p className="text-[11px] text-red-400 font-medium">{uploadError}</p>
                )}

                {uploadedDocs.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {uploadedDocs.map((doc, idx) => {
                      const isImg =
                        doc.url.match(/\.(jpg|jpeg|png|webp|gif|heic)$/i) ||
                        doc.name.match(/\.(jpg|jpeg|png|webp|gif|heic)$/i);
                      return (
                        <div
                          key={idx}
                          className="flex items-center justify-between bg-slate-900/90 border border-slate-700/80 rounded-lg px-3 py-2"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {isImg ? (
                              <ImageIcon className="w-4 h-4 text-emerald-400 shrink-0" />
                            ) : (
                              <FileText className="w-4 h-4 text-idrive-cyan shrink-0" />
                            )}
                            <span className="text-white text-xs truncate max-w-xs">
                              {doc.name}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 font-bold bg-emerald-950/80 px-1.5 py-0.5 rounded border border-emerald-800">
                              <CheckCircle2 className="w-3 h-3" />
                              Pe server
                            </span>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <a
                              href={doc.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[11px] text-idrive-cyan hover:underline flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800"
                            >
                              <span>Vezi</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                            <button
                              type="button"
                              onClick={() => removeUploadedDoc(idx)}
                              className="text-red-400 hover:text-red-300 p-1"
                              title="Șterge fișierul"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Labor and Cost */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-slate-300 block mb-1">Cost Total Piese (MDL):</label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="0"
                    value={partsCostMdl}
                    onChange={(e) => setPartsCostMdl(e.target.value)}
                    className="w-full rounded-lg bg-idrive-bg border border-idrive-border px-3 py-2 text-white focus:outline-none focus:border-idrive-cyan"
                  />
                </div>
                <div>
                  <label className="text-slate-300 block mb-1">Manoperă (AW / MDL):</label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="0"
                    value={laborCostMdl}
                    onChange={(e) => setLaborCostMdl(e.target.value)}
                    className="w-full rounded-lg bg-idrive-bg border border-idrive-border px-3 py-2 text-white focus:outline-none focus:border-idrive-cyan"
                  />
                </div>
                <div>
                  <label className="text-slate-300 block mb-1">Stare Plată Factură:</label>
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
                  className="px-4 py-2 rounded-lg bg-idrive-cyan text-slate-950 font-bold hover:bg-idrive-cyan/90 disabled:opacity-50"
                >
                  {loading ? "Se înregistrează..." : "Salvează în Dosar"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
