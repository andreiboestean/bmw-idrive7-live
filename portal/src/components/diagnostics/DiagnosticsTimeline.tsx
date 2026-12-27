"use client";

import React, { useMemo, useState } from "react";
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileText,
  Filter,
  Search,
  ShieldCheck,
} from "lucide-react";
import type { DiagnosticScan, FaultSeverity } from "@/lib/services/diagnostic-timeline";

type FilterMode = "actionable" | "all" | "critical" | "latest";
type ViewMode = "matrix" | "timeline";

interface CodeTimelineRow {
  code: string;
  ecuId: string;
  ecuName: string;
  description: string;
  severity: FaultSeverity;
  presentInIds: Set<string>;
  count: number;
  firstSeenLabel: string;
  lastSeenLabel: string;
  status: "active" | "resolved";
}

const SEV_BADGE: Record<FaultSeverity, { label: string; cls: string }> = {
  critical: {
    label: "Critic",
    cls: "bg-red-950/70 text-red-300 border-red-700/50",
  },
  warning: {
    label: "Atenție",
    cls: "bg-amber-950/70 text-amber-300 border-amber-700/50",
  },
  benign: {
    label: "Codare / Info",
    cls: "bg-slate-800/80 text-slate-400 border-slate-700",
  },
};

export function DiagnosticsTimeline({ scans }: { scans: DiagnosticScan[] }) {
  const [filter, setFilter] = useState<FilterMode>("actionable");
  const [view, setView] = useState<ViewMode>("matrix");
  const [query, setQuery] = useState("");
  const [includeInfo, setIncludeInfo] = useState(false);
  const [expandedScanId, setExpandedScanId] = useState<string | null>(
    scans.length ? scans[scans.length - 1].id : null
  );

  const visibleScans = useMemo(
    () => (includeInfo ? scans : scans.filter((s) => !s.isInfo)),
    [scans, includeInfo]
  );

  const lastFaultScan = useMemo(() => {
    const nonInfo = visibleScans.filter((s) => !s.isInfo);
    return nonInfo.length ? nonInfo[nonInfo.length - 1] : visibleScans[visibleScans.length - 1] || null;
  }, [visibleScans]);

  const codeRows = useMemo<CodeTimelineRow[]>(() => {
    const map = new Map<string, CodeTimelineRow>();
    for (const s of visibleScans) {
      for (const f of s.faults) {
        const key = `${f.code}::${f.ecuId}`;
        let row = map.get(key);
        if (!row) {
          row = {
            code: f.code,
            ecuId: f.ecuId,
            ecuName: f.ecuName,
            description: f.description,
            severity: f.severity,
            presentInIds: new Set<string>(),
            count: 0,
            firstSeenLabel: s.label,
            lastSeenLabel: s.label,
            status: "resolved",
          };
          map.set(key, row);
        }
        if (f.severity === "critical") row.severity = "critical";
        else if (f.severity === "warning" && row.severity === "benign") row.severity = "warning";
        if (!row.presentInIds.has(s.id)) {
          row.presentInIds.add(s.id);
          row.count += 1;
        }
        row.lastSeenLabel = s.label;
      }
    }
    const lastId = lastFaultScan?.id;
    const rows = Array.from(map.values()).map((r) => ({
      ...r,
      status: lastId && r.presentInIds.has(lastId) ? ("active" as const) : ("resolved" as const),
    }));
    const sevRank: Record<FaultSeverity, number> = { critical: 0, warning: 1, benign: 2 };
    rows.sort((a, b) => {
      if (a.status !== b.status) return a.status === "active" ? -1 : 1;
      if (sevRank[a.severity] !== sevRank[b.severity]) return sevRank[a.severity] - sevRank[b.severity];
      return b.count - a.count;
    });
    return rows;
  }, [visibleScans, lastFaultScan]);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return codeRows.filter((r) => {
      if (filter === "actionable" && r.severity === "benign") return false;
      if (filter === "critical" && r.severity !== "critical") return false;
      if (filter === "latest" && r.status !== "active") return false;
      if (q) {
        const hay = `${r.code} ${r.ecuId} ${r.ecuName} ${r.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [codeRows, filter, query]);

  const stats = useMemo(() => {
    const actionable = codeRows.filter((r) => r.severity !== "benign");
    const activeActionable = actionable.filter((r) => r.status === "active");
    const resolvedActionable = actionable.filter((r) => r.status === "resolved");
    const hvClean = !lastFaultScan?.faults.some(
      (f) => f.ecuId === "07" && f.severity === "critical"
    );
    return {
      scansCount: visibleScans.length,
      totalUnique: codeRows.length,
      activeActionable: activeActionable.length,
      resolvedActionable: resolvedActionable.length,
      hvClean,
    };
  }, [codeRows, visibleScans, lastFaultScan]);

  if (!scans.length) {
    return (
      <div className="rounded-xl border border-idrive-border bg-idrive-surface p-6 text-xs font-mono text-idrive-textMuted">
        Nu există încă scanări importate în <code>/data/diagnostic-scans.json</code>.
      </div>
    );
  }

  return (
    <div className="space-y-5 font-mono text-xs">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-idrive-border bg-idrive-surface p-4">
          <div className="text-[10px] uppercase text-slate-400 flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-idrive-cyan" />
            Scanări în Istoric
          </div>
          <div className="text-xl font-extrabold text-white mt-1">{stats.scansCount}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">
            {visibleScans[0]?.label} → {visibleScans[visibleScans.length - 1]?.label}
          </div>
        </div>

        <div className="rounded-xl border border-idrive-border bg-idrive-surface p-4">
          <div className="text-[10px] uppercase text-slate-400 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
            Active Ultima Scanare
          </div>
          <div className="text-xl font-extrabold text-amber-300 mt-1">{stats.activeActionable}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">
            erori reale (fără codări benigne)
          </div>
        </div>

        <div className="rounded-xl border border-idrive-border bg-idrive-surface p-4">
          <div className="text-[10px] uppercase text-slate-400 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            Rezolvate în Timp
          </div>
          <div className="text-xl font-extrabold text-emerald-400 mt-1">{stats.resolvedActionable}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">
            dispărute față de scanările anterioare
          </div>
        </div>

        <div className="rounded-xl border border-idrive-border bg-idrive-surface p-4">
          <div className="text-[10px] uppercase text-slate-400 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            Stare Baterie HV (07 SME)
          </div>
          <div className={`text-xl font-extrabold mt-1 ${stats.hvClean ? "text-emerald-400" : "text-red-400"}`}>
            {stats.hvClean ? "CURAT" : "ERORI HV"}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">
            {stats.hvClean ? "0 erori SME din 26.10 16:07" : "Necesită verificare SME"}
          </div>
        </div>
      </div>

      {/* Evoluție grafică per scanare */}
      <div className="rounded-xl border border-idrive-border bg-idrive-surface p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-white uppercase tracking-wider">
            Evoluția Erorilor în Timp (pe scanare)
          </h2>
          <div className="flex items-center gap-3 text-[10px] text-slate-400">
            <span className="flex items-center gap-1"><i className="w-2.5 h-2.5 rounded-sm bg-red-500 inline-block" /> Critice</span>
            <span className="flex items-center gap-1"><i className="w-2.5 h-2.5 rounded-sm bg-amber-400 inline-block" /> Atenție</span>
            <span className="flex items-center gap-1"><i className="w-2.5 h-2.5 rounded-sm bg-slate-600 inline-block" /> Codare/Info</span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 pt-2">
          {visibleScans.map((s) => {
            const cCrit = s.faults.filter((f) => f.severity === "critical").length;
            const cWarn = s.faults.filter((f) => f.severity === "warning").length;
            const cBen = s.faults.filter((f) => f.severity === "benign").length;
            const tot = s.faults.length;
            const maxH = 72;
            const scale = Math.max(16, ...visibleScans.map((x) => x.faults.length));
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setView("timeline");
                  setExpandedScanId(s.id);
                }}
                className="p-2.5 rounded-lg bg-idrive-bg border border-idrive-border hover:border-idrive-cyan/60 transition text-left flex flex-col justify-end"
              >
                <div className="w-full flex flex-col justify-end gap-0.5 mb-2" style={{ height: maxH }}>
                  {cBen > 0 && (
                    <div
                      className="w-full rounded-t bg-slate-600/80"
                      style={{ height: Math.max(4, Math.round((cBen / scale) * maxH)) }}
                    />
                  )}
                  {cWarn > 0 && (
                    <div
                      className="w-full bg-amber-400/90"
                      style={{ height: Math.max(4, Math.round((cWarn / scale) * maxH)) }}
                    />
                  )}
                  {cCrit > 0 && (
                    <div
                      className="w-full rounded-b bg-red-500"
                      style={{ height: Math.max(4, Math.round((cCrit / scale) * maxH)) }}
                    />
                  )}
                </div>
                <div className="text-[11px] font-bold text-white">{tot} erori</div>
                <div className="text-[10px] text-slate-400 truncate" title={s.label}>
                  {s.label}
                </div>
                <div className="text-[9px] mt-0.5 text-slate-500">
                  {cCrit > 0 ? <span className="text-red-400">{cCrit} crit</span> : <span className="text-emerald-400">0 crit</span>}
                  {cWarn > 0 ? ` · ${cWarn} at.` : ""}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Controls */}
      <div className="rounded-xl border border-idrive-border bg-idrive-surface p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <Filter className="w-3.5 h-3.5 text-slate-400 mr-1" />
          {(
            [
              ["actionable", "Reale (fără codări)"],
              ["critical", "Doar Critice"],
              ["latest", "Active acum (16.12)"],
              ["all", "Toate (incl. codări)"],
            ] as [FilterMode, string][]
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilter(k)}
              className={`px-2.5 py-1 rounded border text-[11px] transition ${
                filter === k
                  ? "bg-idrive-cyan/20 border-idrive-cyan text-white font-bold"
                  : "bg-idrive-bg border-idrive-border text-slate-400 hover:text-white"
              }`}
            >
              {lbl}
            </button>
          ))}
          <label className="ml-2 flex items-center gap-1.5 text-[11px] text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={includeInfo}
              onChange={(e) => setIncludeInfo(e.target.checked)}
              className="accent-cyan-400"
            />
            Include Info Memory
          </label>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Caută cod (804230, 21F...) / ECU"
              className="bg-idrive-bg border border-idrive-border rounded pl-8 pr-3 py-1 text-[11px] text-white placeholder:text-slate-500 focus:outline-none focus:border-idrive-cyan w-56"
            />
          </div>
          <div className="flex rounded border border-idrive-border overflow-hidden">
            <button
              type="button"
              onClick={() => setView("matrix")}
              className={`px-2.5 py-1 text-[11px] ${
                view === "matrix" ? "bg-slate-700 text-white font-bold" : "bg-idrive-bg text-slate-400"
              }`}
            >
              Matrice
            </button>
            <button
              type="button"
              onClick={() => setView("timeline")}
              className={`px-2.5 py-1 text-[11px] ${
                view === "timeline" ? "bg-slate-700 text-white font-bold" : "bg-idrive-bg text-slate-400"
              }`}
            >
              Cronologie
            </button>
          </div>
        </div>
      </div>

      {/* View 1: Matrix Code x Date */}
      {view === "matrix" && (
        <div className="rounded-xl border border-idrive-border bg-idrive-surface overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-idrive-border bg-idrive-bg/70 text-[10px] uppercase text-slate-400">
                <th className="py-2.5 px-3">Cod / ECU</th>
                <th className="py-2.5 px-3">Descriere</th>
                <th className="py-2.5 px-2 text-center">Stare</th>
                {visibleScans.map((s) => (
                  <th key={s.id} className="py-2.5 px-2 text-center whitespace-nowrap">
                    <div>{s.label.replace(" (Post-SBOX)", "").replace(" (Fault)", "")}</div>
                    {s.pdfUrl && (
                      <a
                        href={s.pdfUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[9px] text-idrive-cyan hover:underline font-normal"
                      >
                        PDF
                      </a>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((r) => (
                <tr
                  key={`${r.code}-${r.ecuId}`}
                  className="border-b border-idrive-border/60 hover:bg-white/[0.02]"
                >
                  <td className="py-2 px-3 align-top whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-white">{r.code}</span>
                      <span className={`text-[9px] px-1.5 py-0.5 rounded border ${SEV_BADGE[r.severity].cls}`}>
                        {SEV_BADGE[r.severity].label}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {r.ecuId} · {r.ecuName}
                    </div>
                  </td>
                  <td className="py-2 px-3 align-top text-[11px] text-slate-300 max-w-sm">
                    {r.description}
                  </td>
                  <td className="py-2 px-2 align-top text-center whitespace-nowrap">
                    {r.status === "active" ? (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-950/60 text-amber-300 border border-amber-700/40 text-[10px]">
                        Activ
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-950/60 text-emerald-300 border border-emerald-700/40 text-[10px]">
                        Rezolvat
                      </span>
                    )}
                  </td>
                  {visibleScans.map((s) => {
                    const hit = r.presentInIds.has(s.id);
                    return (
                      <td key={s.id} className="py-2 px-2 text-center align-middle">
                        {hit ? (
                          <span
                            className={`inline-block w-3 h-3 rounded-full ${
                              r.severity === "critical"
                                ? "bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.6)]"
                                : r.severity === "warning"
                                ? "bg-amber-400"
                                : "bg-slate-500"
                            }`}
                            title={`${r.code} prezent la ${s.label}`}
                          />
                        ) : (
                          <span className="text-slate-700">·</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
              {filteredRows.length === 0 && (
                <tr>
                  <td colSpan={3 + visibleScans.length} className="py-6 text-center text-slate-500">
                    Nicio eroare nu corespunde filtrului selectat.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* View 2: Chronological Scan Timeline */}
      {view === "timeline" && (
        <div className="space-y-3">
          {visibleScans
            .slice()
            .reverse()
            .map((s, revIdx) => {
              const origIdx = visibleScans.length - 1 - revIdx;
              const prevScan = origIdx > 0 ? visibleScans[origIdx - 1] : null;
              const prevSet = new Set(prevScan ? prevScan.faults.map((f) => `${f.code}::${f.ecuId}`) : []);
              const curFiltered = s.faults.filter((f) => {
                if (filter === "actionable" && f.severity === "benign") return false;
                if (filter === "critical" && f.severity !== "critical") return false;
                if (query.trim()) {
                  const q = query.trim().toLowerCase();
                  if (!`${f.code} ${f.ecuId} ${f.ecuName} ${f.description}`.toLowerCase().includes(q)) return false;
                }
                return true;
              });
              const isOpen = expandedScanId === s.id;
              const critCount = s.faults.filter((f) => f.severity === "critical").length;

              return (
                <div
                  key={s.id}
                  className="rounded-xl border border-idrive-border bg-idrive-surface overflow-hidden"
                >
                  <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setExpandedScanId(isOpen ? null : s.id)}
                      className="flex items-center gap-2 text-left"
                    >
                      {isOpen ? (
                        <ChevronDown className="w-4 h-4 text-idrive-cyan" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      )}
                      <div>
                        <div className="font-bold text-white text-sm flex items-center gap-2">
                          {s.label}
                          <span className="text-[10px] font-normal px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-idrive-border">
                            {s.source}
                          </span>
                          {critCount > 0 ? (
                            <span className="text-[10px] px-2 py-0.5 rounded bg-red-950/70 text-red-300 border border-red-700/50 inline-flex items-center gap-1">
                              <AlertOctagon className="w-3 h-3" /> {critCount} critice
                            </span>
                          ) : (
                            <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-950/70 text-emerald-300 border border-emerald-700/50">
                              0 critice
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          Total {s.faults.length} erori ({curFiltered.length} afișate după filtru)
                          {s.odometerKm ? ` · ${s.odometerKm.toLocaleString()} km` : ""}
                        </div>
                      </div>
                    </button>

                    {s.pdfUrl && (
                      <a
                        href={s.pdfUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-idrive-bg border border-idrive-border hover:border-idrive-cyan text-idrive-cyan text-[11px]"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Deschide PDF Original
                      </a>
                    )}
                  </div>

                  {isOpen && (
                    <div className="border-t border-idrive-border p-4 bg-idrive-bg/50 space-y-2">
                      {curFiltered.length === 0 ? (
                        <div className="text-slate-500 text-xs">
                          Nicio eroare în această scanare pentru filtrul selectat.
                        </div>
                      ) : (
                        curFiltered.map((f, idx) => {
                          const isNew = prevScan && !prevSet.has(`${f.code}::${f.ecuId}`);
                          return (
                            <div
                              key={`${f.code}-${f.ecuId}-${idx}`}
                              className="p-2.5 rounded-lg bg-idrive-surface border border-idrive-border flex flex-wrap items-start justify-between gap-2"
                            >
                              <div className="space-y-0.5">
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-white">{f.code}</span>
                                  <span className="text-[10px] text-idrive-cyan">
                                    {f.ecuId} · {f.ecuName}
                                  </span>
                                  <span className={`text-[9px] px-1.5 py-0.5 rounded border ${SEV_BADGE[f.severity].cls}`}>
                                    {SEV_BADGE[f.severity].label}
                                  </span>
                                  {isNew && (
                                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-blue-950 text-blue-300 border border-blue-700/50">
                                      NOU față de anterior
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-300">{f.description}</div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      )}
    </div>
  );
}
