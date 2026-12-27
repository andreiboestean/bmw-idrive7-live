"use client";

import React, { useState } from "react";
import { X, ShieldAlert, CheckCircle2, AlertOctagon, Fan, Lock } from "lucide-react";

interface RemotePreconditioningModalProps {
  isOpen: boolean;
  onClose: () => void;
  socPercent: number;
}

export function RemotePreconditioningModal({
  isOpen,
  onClose,
  socPercent,
}: RemotePreconditioningModalProps) {
  const [tokenInput, setTokenInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ success: boolean; message: string } | null>(null);

  if (!isOpen) return null;

  async function handleExecute(command: "START_CLIMATE" | "STOP_CLIMATE") {
    setLoading(true);
    setResult(null);

    try {
      const res = await fetch("/api/vehicle/remote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          command,
          confirmationToken: tokenInput.trim(),
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setResult({ success: true, message: data.message });
      } else {
        setResult({
          success: false,
          message: data.error || "Cererea a fost respinsă de perimetrul de securitate auto.",
        });
      }
    } catch (err: any) {
      setResult({
        success: false,
        message: err.message || "Eroare rețea la transmiterea comenzii.",
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="w-full max-w-lg rounded-xl border border-idrive-border bg-idrive-surface p-6 shadow-2xl relative space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-idrive-cyan/20 border border-idrive-cyan/40 flex items-center justify-center text-idrive-cyan">
              <Fan className="w-5 h-5 animate-spin" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white">
                Comandă la Distanță: Pre-climatizare HV
              </h3>
              <p className="text-xs text-idrive-textMuted font-mono">
                Compresor A/C Electric de Înaltă Tensiune (SME / IHKA)
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-idrive-textMuted hover:text-white hover:bg-idrive-surfaceHover transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Safety Boundary Verification Info */}
        <div className="p-3.5 rounded-lg bg-amber-950/30 border border-amber-700/50 text-xs text-amber-200 space-y-1.5">
          <div className="flex items-center gap-2 font-semibold text-amber-300">
            <ShieldAlert className="w-4 h-4 text-amber-400" />
            <span>Condiții de Siguranță & Conectivitate Telematică</span>
          </div>
          <ul className="list-disc list-inside space-y-1 text-slate-300 text-[11px] font-mono">
            <li>Viteza vehiculului trebuie să fie strict 0 km/h (în mod P).</li>
            <li>Nivel minim baterie de tracțiune: 15% (SOC curent: {socPercent}%).</li>
            <li>Capotă și uși complet închise.</li>
            <li>
              <strong className="text-amber-400">Notă Acoperire Moldova:</strong> ConnectedDrive GSM funcționează doar când mașina trece în UE (România). În MD, comanda fizică se poate da local prin <em>BMW Display Key</em> sau hardware OBD-II.
            </li>
          </ul>
        </div>

        {/* Token Input for explicit user consent */}
        <div className="space-y-2">
          <label className="text-xs font-mono font-medium text-slate-300 flex items-center justify-between">
            <span>Cod Confirmare Siguranță:</span>
            <span className="text-[10px] text-idrive-cyan font-mono cursor-pointer" onClick={() => setTokenInput("CONFIRM_HV_CLIMATE_RUN")}>
              (Inserează token test)
            </span>
          </label>
          <div className="relative">
            <input
              type="text"
              placeholder="Tastează: CONFIRM_HV_CLIMATE_RUN"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              className="w-full rounded-lg bg-idrive-bg border border-idrive-border px-3.5 py-2.5 text-sm font-mono text-white placeholder-slate-600 focus:outline-none focus:border-idrive-cyan focus:ring-1 focus:ring-idrive-cyan"
            />
            <Lock className="w-4 h-4 absolute right-3 top-3 text-idrive-textMuted" />
          </div>
        </div>

        {/* Response Feedback */}
        {result && (
          <div
            className={`p-3.5 rounded-lg text-xs font-mono flex items-start gap-2.5 ${
              result.success
                ? "bg-emerald-950/60 border border-emerald-700 text-emerald-300"
                : "bg-red-950/60 border border-red-700 text-red-300"
            }`}
          >
            {result.success ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertOctagon className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            )}
            <div>
              <span className="font-bold">{result.success ? "Succes:" : "Blocat de Siguranță:"}</span>{" "}
              {result.message}
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            onClick={() => handleExecute("STOP_CLIMATE")}
            disabled={loading}
            className="px-4 py-2 rounded-lg bg-idrive-bg border border-idrive-border text-xs font-medium text-slate-300 hover:text-white hover:bg-idrive-surfaceHover transition-colors disabled:opacity-50"
          >
            Oprește Climatizarea
          </button>
          <button
            onClick={() => handleExecute("START_CLIMATE")}
            disabled={loading || !tokenInput}
            className="px-4 py-2 rounded-lg bg-idrive-cyan text-slate-950 font-bold text-xs hover:bg-idrive-cyan/90 transition-all shadow-glowCyan disabled:opacity-50"
          >
            {loading ? "Se verifică..." : "Pornește Pre-climatizarea (30 min)"}
          </button>
        </div>
      </div>
    </div>
  );
}
