"use client";

import React, { useState } from "react";
import { Upload, FileText, CheckCircle2, AlertTriangle, ShieldCheck, Cpu, HardDrive, Wifi, RefreshCw } from "lucide-react";

export function RealBimmerLinkDiagnostics() {
  const [logText, setLogText] = useState("");
  const [parsedData, setParsedData] = useState<{
    readDate?: string;
    errorsFound?: number;
    errorList: string[];
    batterySoc?: string;
    cellDelta?: string;
    rawLinesCount: number;
  } | null>(null);

  function handleParse(content: string) {
    if (!content.trim()) return;

    const lines = content.split("\n").map((l) => l.trim()).filter(Boolean);
    const errorList: string[] = [];
    let batterySoc: string | undefined = undefined;
    let cellDelta: string | undefined = undefined;
    let readDate: string | undefined = undefined;

    for (const line of lines) {
      if (line.includes("Error") || line.includes("Fehler") || line.includes("DTC") || /^[0-9A-Fa-f]{6}/.test(line)) {
        errorList.push(line);
      }
      if (line.toLowerCase().includes("soc") || line.toLowerCase().includes("state of charge")) {
        batterySoc = line;
      }
      if (line.toLowerCase().includes("delta") || line.toLowerCase().includes("cell voltage")) {
        cellDelta = line;
      }
      if (line.includes("2026") || line.includes("2025") || line.includes("2024")) {
        if (!readDate) readDate = line;
      }
    }

    setParsedData({
      readDate,
      errorsFound: errorList.length,
      errorList,
      batterySoc,
      cellDelta,
      rawLinesCount: lines.length,
    });
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      setLogText(content);
      handleParse(content);
    };
    reader.readAsText(file);
  }

  return (
    <div className="space-y-6">
      {/* 1. Status Conectivitate Hardware */}
      <div className="rounded-xl border border-idrive-border bg-idrive-surface p-5 shadow-idrive space-y-4 font-mono text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-idrive-border pb-3">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-slate-500" />
            <h2 className="text-sm font-bold text-white uppercase tracking-wider">
              Stare Interfață Diagnoză: Deconectat (Offline)
            </h2>
          </div>
          <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-idrive-border">
            Fără Sesiune OBD Activă în Timp Real
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-[11px] text-slate-300 leading-relaxed">
          <div className="p-3 rounded-lg bg-idrive-bg border border-idrive-border space-y-1">
            <span className="text-slate-500 flex items-center gap-1.5 font-bold uppercase text-[10px]">
              <Wifi className="w-3.5 h-3.5 text-idrive-cyan" />
              Scaner Compatibil
            </span>
            <strong className="text-white block">vLinker BM+ WiFi / ENET</strong>
            <p className="text-slate-400 text-[10px]">
              Se introduce în mufa OBD-II de sub bord (la picioarele șoferului).
            </p>
          </div>

          <div className="p-3 rounded-lg bg-idrive-bg border border-idrive-border space-y-1">
            <span className="text-slate-500 flex items-center gap-1.5 font-bold uppercase text-[10px]">
              <Cpu className="w-3.5 h-3.5 text-emerald-400" />
              Aplicație Mobilă Recomandată
            </span>
            <strong className="text-white block">BimmerLink</strong>
            <p className="text-slate-400 text-[10px]">
              Permite citirea valorilor reale ale celulelor HV, temperaturilor și ștergerea erorilor.
            </p>
          </div>

          <div className="p-3 rounded-lg bg-idrive-bg border border-idrive-border space-y-1">
            <span className="text-slate-500 flex items-center gap-1.5 font-bold uppercase text-[10px]">
              <HardDrive className="w-3.5 h-3.5 text-amber-400" />
              Politica de Date Portal
            </span>
            <strong className="text-white block">100% Date Reale</strong>
            <p className="text-slate-400 text-[10px]">
              Portalul nu generează valori simulate de tensiune sau erori fictive.
            </p>
          </div>
        </div>
      </div>

      {/* 2. Modul Import Raport Diagnoză BimmerLink / BimmerCode */}
      <div className="rounded-xl border border-idrive-border bg-idrive-surface p-5 shadow-idrive space-y-4 font-mono text-xs">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-idrive-cyan" />
            <h3 className="text-sm font-bold text-white uppercase tracking-wider">
              Import & Analiză Raport Diagnoză Real (BimmerLink / Scaner OBD)
            </h3>
          </div>
          {parsedData && (
            <button
              onClick={() => {
                setLogText("");
                setParsedData(null);
              }}
              className="text-[11px] text-slate-400 hover:text-white underline flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              Resetează
            </button>
          )}
        </div>

        <p className="text-slate-400 text-[11px] leading-relaxed">
          Când citiți parametrii mașinii cu scanerul vLinker în BimmerLink, exportați fișierul de log sau raportul de erori (.txt sau .csv) și încărcați-l mai jos pentru vizualizare directă în portal.
        </p>

        {/* File Upload Zone */}
        <div className="flex flex-col sm:flex-row items-center gap-3">
          <label className="flex-1 w-full flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-idrive-bg border border-dashed border-idrive-border hover:border-idrive-cyan cursor-pointer transition-colors text-slate-300 text-xs">
            <Upload className="w-4 h-4 text-idrive-cyan shrink-0" />
            <span>Selectează fișier exportat din BimmerLink (.txt / .csv)</span>
            <input
              type="file"
              accept=".txt,.csv,.log"
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>
        </div>

        {/* Text Input Fallback */}
        <div className="space-y-1.5 pt-2">
          <span className="text-slate-500 text-[10px] uppercase font-bold block">
            Sau lipește direct textul raportului aici:
          </span>
          <textarea
            rows={4}
            value={logText}
            onChange={(e) => {
              setLogText(e.target.value);
              handleParse(e.target.value);
            }}
            placeholder="Lipește raportul de diagnoză BimmerLink (erori DTC, tensiuni celule sau senzori cititi direct din mașină)..."
            className="w-full rounded-lg bg-idrive-bg border border-idrive-border p-3 text-xs text-slate-200 font-mono placeholder-slate-600 focus:outline-none focus:border-idrive-cyan"
          />
        </div>

        {/* Parsed Results Display */}
        {parsedData && (
          <div className="mt-4 p-4 rounded-lg bg-slate-950 border border-idrive-border space-y-3 animate-in fade-in duration-200">
            <div className="flex items-center justify-between border-b border-idrive-border pb-2">
              <span className="font-bold text-white text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                Rezultat Analiză Log ({parsedData.rawLinesCount} linii citite)
              </span>
              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                parsedData.errorsFound === 0
                  ? "bg-emerald-950 text-emerald-300 border border-emerald-800"
                  : "bg-amber-950 text-amber-300 border border-amber-800"
              }`}>
                {parsedData.errorsFound === 0 ? "Fără erori identificate" : `${parsedData.errorsFound} coduri / avertizări`}
              </span>
            </div>

            {parsedData.errorList.length > 0 ? (
              <div className="space-y-1 text-[11px]">
                <span className="text-amber-400 font-bold block text-[10px] uppercase">
                  Linii eroare identificate în fișier:
                </span>
                <div className="max-h-48 overflow-y-auto space-y-1 pl-1">
                  {parsedData.errorList.map((err, idx) => (
                    <div key={idx} className="p-2 rounded bg-idrive-bg text-slate-200 border border-idrive-border/60">
                      {err}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-emerald-400 text-xs">
                Toate sistemele din log-ul încărcat sunt fără coduri de eroare active.
              </p>
            )}
          </div>
        )}
      </div>

      {/* 3. Specificații Reale Tehnice Pachet Baterie HV G05 PHEV */}
      <div className="rounded-xl border border-idrive-border bg-idrive-surface p-5 shadow-idrive space-y-4 font-mono text-xs">
        <div className="flex items-center gap-2 border-b border-idrive-border pb-3">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <h3 className="text-sm font-bold text-white uppercase tracking-wider">
            Specificații Tehnice Reale: Baterie HV BMW X5 xDrive45e (G05)
          </h3>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px]">
          <div className="p-3 rounded-lg bg-idrive-bg border border-idrive-border space-y-0.5">
            <span className="text-slate-500 text-[10px] uppercase block">Capacitate Brută</span>
            <strong className="text-white text-sm">24.0 kWh</strong>
            <span className="text-slate-400 text-[10px] block">34 module în serie</span>
          </div>

          <div className="p-3 rounded-lg bg-idrive-bg border border-idrive-border space-y-0.5">
            <span className="text-slate-500 text-[10px] uppercase block">Capacitate Utilizabilă</span>
            <strong className="text-idrive-cyan text-sm">21.6 kWh</strong>
            <span className="text-slate-400 text-[10px] block">Rezervă protecție 10%</span>
          </div>

          <div className="p-3 rounded-lg bg-idrive-bg border border-idrive-border space-y-0.5">
            <span className="text-slate-500 text-[10px] uppercase block">Tensiune Nominală</span>
            <strong className="text-white text-sm">355.2 V</strong>
            <span className="text-slate-400 text-[10px] block">Arhitectură PHEV gen 4</span>
          </div>

          <div className="p-3 rounded-lg bg-idrive-bg border border-idrive-border space-y-0.5">
            <span className="text-slate-500 text-[10px] uppercase block">Chimie & Furnizor</span>
            <strong className="text-white text-sm">Li-Ion NCM 622</strong>
            <span className="text-slate-400 text-[10px] block">Samsung SDI / BMW Group</span>
          </div>
        </div>
      </div>
    </div>
  );
}
