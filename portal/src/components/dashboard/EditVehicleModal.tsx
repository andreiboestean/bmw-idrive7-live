"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Settings, X, Check, Car } from "lucide-react";

interface EditVehicleModalProps {
  currentOdometer: number;
  licensePlate: string;
}

export function EditVehicleModal({ currentOdometer, licensePlate }: EditVehicleModalProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const [odometer, setOdometer] = useState(String(currentOdometer));
  const [plate, setPlate] = useState(licensePlate);
  const [istep, setIstep] = useState("S18A-23-11-550");

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);

    try {
      const res = await fetch("/api/vehicle", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentOdometer: parseInt(odometer, 10),
          licensePlate: plate,
          lastIstepVersion: istep,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setIsOpen(false);
        router.refresh();
      } else {
        alert(data.error || "Eroare la actualizarea profilului.");
      }
    } catch (err: any) {
      alert(err.message || "Eroare rețea.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        className="p-1.5 rounded-lg bg-idrive-bg border border-idrive-border text-slate-300 hover:text-white hover:border-idrive-cyan transition-colors"
        title="Actualizează Kilometraj / Date Mașină"
      >
        <Settings className="w-4 h-4" />
      </button>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-xl border border-idrive-border bg-idrive-surface p-6 shadow-2xl relative space-y-4 font-mono text-xs">
            <div className="flex items-center justify-between border-b border-idrive-border pb-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Car className="w-4 h-4 text-idrive-cyan" />
                <span>Actualizare Profil BMW X5 G05</span>
              </h3>
              <button
                onClick={() => setIsOpen(false)}
                className="p-1 rounded text-idrive-textMuted hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3">
              <div>
                <label className="text-slate-300 block mb-1">Kilometraj Curent (km):</label>
                <input
                  type="number"
                  required
                  value={odometer}
                  onChange={(e) => setOdometer(e.target.value)}
                  className="w-full rounded-lg bg-idrive-bg border border-idrive-border px-3 py-2 text-white focus:outline-none focus:border-idrive-cyan font-bold text-sm"
                />
              </div>

              <div>
                <label className="text-slate-300 block mb-1">Număr Înmatriculare:</label>
                <input
                  type="text"
                  required
                  value={plate}
                  onChange={(e) => setPlate(e.target.value)}
                  className="w-full rounded-lg bg-idrive-bg border border-idrive-border px-3 py-2 text-white focus:outline-none focus:border-idrive-cyan font-bold"
                />
              </div>

              <div>
                <label className="text-slate-300 block mb-1">Versiune I-Step Software:</label>
                <input
                  type="text"
                  value={istep}
                  onChange={(e) => setIstep(e.target.value)}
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
                  {loading ? "Se actualizează..." : "Salvează"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
