import fs from "fs";
import path from "path";
import { getDataDir } from "@/lib/services/anre-prices";

export type FaultSeverity = "critical" | "warning" | "benign";

export interface DiagnosticFault {
  code: string;
  ecuId: string;
  ecuName: string;
  description: string;
  severity: FaultSeverity;
}

export interface DiagnosticScan {
  id: string;
  label: string;
  date: string;
  isInfo: boolean;
  source: string;
  odometerKm: number | null;
  pdfUrl: string | null;
  faults: DiagnosticFault[];
}

const BENIGN_CODES = new Set([
  "E11598",
  "E114D0",
  "E11518",
  "B7F87B",
  "B7F500",
  "D1C604",
  "031798",
  "03179A",
  "031799",
  "031791",
  "031786",
  "03178A",
  "808607",
  "CA944E",
  "026172",
]);

const CRITICAL_PREFIXES = [
  "21F",
  "0317C",
  "0317D",
  "030EE",
  "030EC",
  "030E0",
  "030ED",
  "0316D",
  "34F200",
  "21A1",
  "235410",
  "21E",
  "804230",
  "CDC136",
  "CF1703",
  "030220",
  "480AFD",
];

export function classifyFaultSeverity(code: string, isInfo = false): FaultSeverity {
  const norm = code.toUpperCase().trim();
  if (BENIGN_CODES.has(norm)) return "benign";
  if (norm === "030ED1") return "warning"; // flap of charging socket open
  if (CRITICAL_PREFIXES.some((p) => norm.startsWith(p))) {
    return isInfo ? "warning" : "critical";
  }
  return isInfo ? "benign" : "warning";
}

export function readDiagnosticScans(): DiagnosticScan[] {
  const file = path.join(getDataDir(), "diagnostic-scans.json");
  try {
    const raw = JSON.parse(fs.readFileSync(file, "utf-8"));
    if (!Array.isArray(raw)) return [];
    return raw
      .map((s: any) => ({
        id: String(s.id || ""),
        label: String(s.label || s.date || ""),
        date: String(s.date || ""),
        isInfo: Boolean(s.isInfo),
        source: String(s.source || "BimmerLink"),
        odometerKm: typeof s.odometerKm === "number" ? s.odometerKm : null,
        pdfUrl: typeof s.pdfUrl === "string" ? s.pdfUrl : null,
        faults: Array.isArray(s.faults)
          ? s.faults.map((f: any) => ({
              code: String(f.code || ""),
              ecuId: String(f.ecuId || ""),
              ecuName: String(f.ecuName || ""),
              description: String(f.description || ""),
              severity: classifyFaultSeverity(String(f.code || ""), Boolean(s.isInfo)),
            }))
          : [],
      }))
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  } catch {
    return [];
  }
}
