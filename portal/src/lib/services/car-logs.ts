import fs from "fs";
import path from "path";
import crypto from "crypto";
import { getDataDir } from "./anre-prices";

export type LogTrigger =
  | "manual"
  | "auto_error"
  | "auto_daily"
  | "remote_request"
  | "unknown";

export interface CarLogMeta {
  id: string;
  at: string;
  receivedAt: string;
  app: string | null;
  trigger: LogTrigger;
  reason: string | null;
  lines: number;
  errors: number;
  warnings: number;
  bytes: number;
  truncated: boolean;
  stats?: {
    upMin?: number | null;
    rssMb?: number | null;
  } | null;
}

export interface CarCommands {
  wantLogs: boolean;
  wantLogsRequestedAt: string | null;
  wantLogsLines: number;
  lastLogReceivedAt: string | null;
}

const MAX_FILES = 30;
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000; // 14 zile
const MAX_TOTAL_BYTES = 20 * 1024 * 1024; // 20 MB total
export const MAX_SINGLE_LOG_BYTES = 2 * 1024 * 1024; // 2 MB necomprimat

const VALID_TRIGGERS = new Set<LogTrigger>([
  "manual",
  "auto_error",
  "auto_daily",
  "remote_request",
  "unknown",
]);

function getLogsDir(): string {
  const dir = path.join(getDataDir(), "car-logs");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function getIndexPath(): string {
  return path.join(getLogsDir(), "index.json");
}

function getCommandsPath(): string {
  return path.join(getDataDir(), "car-commands.json");
}

export function normalizeTrigger(raw: unknown): LogTrigger {
  const s = String(raw || "")
    .trim()
    .toLowerCase();
  if (VALID_TRIGGERS.has(s as LogTrigger)) return s as LogTrigger;
  if (s.includes("manual") || s.includes("button") || s.includes("user"))
    return "manual";
  if (s.includes("err") || s.includes("crash") || s.includes("fail"))
    return "auto_error";
  if (s.includes("daily") || s.includes("periodic") || s.includes("digest"))
    return "auto_daily";
  if (s.includes("remote") || s.includes("request") || s.includes("want"))
    return "remote_request";
  return "unknown";
}

export function sanitizeId(raw: unknown): string {
  const cleaned = String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "");
  if (cleaned.length >= 6 && cleaned.length <= 64) {
    return cleaned;
  }
  return crypto.randomUUID();
}

export function isValidStoredId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{6,64}$/.test(id);
}

export function sanitizeLogText(text: string): string {
  let out = text;
  const token = process.env.CAR_STATE_TOKEN;
  if (token && token.length >= 6) {
    out = out.split(token).join("[REDACTED_TOKEN]");
  }
  // Mascare preventivă antete Bearer sau chei token în loguri
  out = out.replace(/Bearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, "Bearer [REDACTED]");
  out = out.replace(
    /(CAR_STATE_TOKEN|authorization|token)\s*[:=]\s*["']?[A-Za-z0-9._~+/=-]{12,}["']?/gi,
    "$1=[REDACTED]"
  );
  return out;
}

export function readCarCommands(): CarCommands {
  const fallback: CarCommands = {
    wantLogs: false,
    wantLogsRequestedAt: null,
    wantLogsLines: 500,
    lastLogReceivedAt: null,
  };
  try {
    const fp = getCommandsPath();
    if (!fs.existsSync(fp)) return fallback;
    const raw = JSON.parse(fs.readFileSync(fp, "utf-8"));
    return {
      wantLogs: Boolean(raw.wantLogs),
      wantLogsRequestedAt:
        typeof raw.wantLogsRequestedAt === "string"
          ? raw.wantLogsRequestedAt
          : null,
      wantLogsLines:
        typeof raw.wantLogsLines === "number" &&
        raw.wantLogsLines >= 50 &&
        raw.wantLogsLines <= 5000
          ? Math.round(raw.wantLogsLines)
          : 500,
      lastLogReceivedAt:
        typeof raw.lastLogReceivedAt === "string"
          ? raw.lastLogReceivedAt
          : null,
    };
  } catch {
    return fallback;
  }
}

function writeCarCommands(cmds: CarCommands): void {
  try {
    fs.writeFileSync(
      getCommandsPath(),
      JSON.stringify(cmds, null, 2),
      "utf-8"
    );
  } catch (e) {
    console.error("Eroare la salvarea car-commands.json:", e);
  }
}

export function requestCarLogs(lines = 500): CarCommands {
  const cur = readCarCommands();
  const next: CarCommands = {
    ...cur,
    wantLogs: true,
    wantLogsRequestedAt: new Date().toISOString(),
    wantLogsLines: Math.max(50, Math.min(5000, Math.round(lines || 500))),
  };
  writeCarCommands(next);
  return next;
}

export function cancelCarLogsRequest(): CarCommands {
  const cur = readCarCommands();
  const next: CarCommands = {
    ...cur,
    wantLogs: false,
    wantLogsRequestedAt: null,
  };
  writeCarCommands(next);
  return next;
}

export function markCarLogsReceived(receivedAt: string): CarCommands {
  const cur = readCarCommands();
  const next: CarCommands = {
    ...cur,
    wantLogs: false,
    wantLogsRequestedAt: null,
    lastLogReceivedAt: receivedAt,
  };
  writeCarCommands(next);
  return next;
}

function readIndex(): CarLogMeta[] {
  try {
    const fp = getIndexPath();
    if (!fs.existsSync(fp)) return [];
    const raw = JSON.parse(fs.readFileSync(fp, "utf-8"));
    return Array.isArray(raw) ? (raw as CarLogMeta[]) : [];
  } catch {
    return [];
  }
}

function writeIndex(items: CarLogMeta[]): void {
  fs.writeFileSync(getIndexPath(), JSON.stringify(items, null, 2), "utf-8");
}

function logFilePath(id: string): string {
  return path.join(getLogsDir(), `${id}.log`);
}

function pruneLogs(items: CarLogMeta[]): CarLogMeta[] {
  const now = Date.now();
  const kept: CarLogMeta[] = [];
  const toRemove: CarLogMeta[] = [];
  let totalBytes = 0;

  for (const item of items) {
    const ts = new Date(item.receivedAt || item.at).getTime();
    const expired = !isNaN(ts) && now - ts > MAX_AGE_MS;
    const overCount = kept.length >= MAX_FILES;
    const overSize = totalBytes + (item.bytes || 0) > MAX_TOTAL_BYTES;

    if (expired || overCount || overSize) {
      toRemove.push(item);
    } else {
      kept.push(item);
      totalBytes += item.bytes || 0;
    }
  }

  for (const rem of toRemove) {
    try {
      const fp = logFilePath(rem.id);
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
    } catch {}
  }

  return kept;
}

export function listCarLogs(): CarLogMeta[] {
  return readIndex();
}

export interface SaveCarLogInput {
  id?: string;
  at?: string;
  app?: string | null;
  trigger?: unknown;
  reason?: string | null;
  text: string;
  truncated?: boolean;
  stats?: { upMin?: number | null; rssMb?: number | null } | null;
}

export function isTransientReconnectAutoError(
  trigger: LogTrigger,
  reason: string | null,
  errors: number,
  warnings: number
): boolean {
  if (trigger !== "auto_error") return false;
  if (errors > 0 || warnings > 0) return false;
  if (!reason) return false;
  const m = reason.trim().match(/^warns=0,\s*fails=(\d+)$/i);
  if (!m) return false;
  const fails = Number(m[1]);
  return Number.isFinite(fails) && fails > 0 && fails < 10;
}

export function saveCarLog(input: SaveCarLogInput): {
  duplicate: boolean;
  ignored?: boolean;
  meta: CarLogMeta;
} {
  const dir = getLogsDir();
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const id = sanitizeId(input.id);
  const existingIndex = readIndex();
  const existing = existingIndex.find((x) => x.id === id);
  if (existing) {
    return { duplicate: true, meta: existing };
  }

  let cleanText = sanitizeLogText(input.text || "");
  let truncated = Boolean(input.truncated);
  if (Buffer.byteLength(cleanText, "utf-8") > MAX_SINGLE_LOG_BYTES) {
    const buf = Buffer.from(cleanText, "utf-8").subarray(-MAX_SINGLE_LOG_BYTES);
    cleanText = buf.toString("utf-8");
    truncated = true;
  }

  const linesArr = cleanText ? cleanText.split(/\r?\n/) : [];
  // Elimină o eventuală ultimă linie goală la numărătoare
  const nonEmptyTail =
    linesArr.length > 0 && linesArr[linesArr.length - 1] === ""
      ? linesArr.length - 1
      : linesArr.length;

  let errors = 0;
  let warnings = 0;
  for (const line of linesArr) {
    if (/\b(error|err|fatal|exception|crash|uncaught)\b/i.test(line)) {
      errors++;
    } else if (/\b(warn|warning)\b/i.test(line)) {
      warnings++;
    }
  }

  const nowIso = new Date().toISOString();
  const atDate = input.at ? new Date(input.at) : new Date();
  const validAt = isNaN(atDate.getTime()) ? nowIso : atDate.toISOString();

  const bytes = Buffer.byteLength(cleanText, "utf-8");
  const normalizedTrigger = normalizeTrigger(input.trigger);
  const cleanReason = input.reason ? String(input.reason).slice(0, 140) : null;

  const meta: CarLogMeta = {
    id,
    at: validAt,
    receivedAt: nowIso,
    app: input.app ? String(input.app).slice(0, 32) : null,
    trigger: normalizedTrigger,
    reason: cleanReason,
    lines: nonEmptyTail,
    errors,
    warnings,
    bytes,
    truncated,
    stats: input.stats || null,
  };

  if (isTransientReconnectAutoError(normalizedTrigger, cleanReason, errors, warnings)) {
    return { duplicate: false, ignored: true, meta };
  }

  fs.writeFileSync(logFilePath(id), cleanText, "utf-8");

  const nextIndex = pruneLogs([meta, ...existingIndex]);
  writeIndex(nextIndex);
  markCarLogsReceived(nowIso);

  return { duplicate: false, ignored: false, meta };
}

export function readCarLogContent(
  id: string
): { meta: CarLogMeta; text: string } | null {
  if (!isValidStoredId(id)) return null;
  const items = readIndex();
  const meta = items.find((x) => x.id === id);
  if (!meta) return null;
  const fp = logFilePath(id);
  if (!fs.existsSync(fp)) return null;
  const text = fs.readFileSync(fp, "utf-8");
  return { meta, text };
}

export function deleteCarLog(id: string): boolean {
  if (!isValidStoredId(id)) return false;
  const items = readIndex();
  const next = items.filter((x) => x.id !== id);
  if (next.length === items.length) return false;
  try {
    const fp = logFilePath(id);
    if (fs.existsSync(fp)) fs.unlinkSync(fp);
  } catch {}
  writeIndex(next);
  return true;
}

/* ---- Activitate în mașină (BMW Live 0.4.19+): apăsări, butoane media, touchpad, aspect zi/noapte ---- */

export type CarActivityKind = "media" | "media_err" | "press" | "tap" | "touchpad" | "look";

export interface CarActivityItem {
  at: string;
  kind: CarActivityKind;
  text: string;
  app: string | null;
}

const ACTIVITY_RULES: { kind: CarActivityKind; re: RegExp }[] = [
  { kind: "media_err", re: /x5live media control err: (.+)$/ },
  { kind: "media", re: /x5live media (control: .+|\S+@\S+\.\S+ ok: .+|\S+@\S+\.\S+ \{.+)$/ },
  { kind: "press", re: /x5live press (.+)$/ },
  { kind: "tap", re: /x5live tap (.+)$/ },
  { kind: "touchpad", re: /x5live touchpad (swipe .+|gesture .+|\S+ shape #\d+: .+)$/ },
  { kind: "look", re: /x5live look: (.+)$/ },
];

/** Ultimele acțiuni din loguri (cele mai noi primele, fără dubluri între loguri care se suprapun). */
export function carActivity(limit = 60, maxLogs = 8): CarActivityItem[] {
  const seen = new Set<string>();
  const out: CarActivityItem[] = [];
  for (const meta of readIndex().slice(0, maxLogs)) {
    const fp = logFilePath(meta.id);
    if (!isValidStoredId(meta.id) || !fs.existsSync(fp)) continue;
    const lines = fs.readFileSync(fp, "utf-8").split(/\r?\n/);
    for (const line of lines) {
      const m = /^\[(\d{4}-\d{2}-\d{2}T[\d:.]+Z)\] \[\w+\] (.*)$/.exec(line);
      if (!m) continue;
      for (const rule of ACTIVITY_RULES) {
        const r = rule.re.exec(m[2]);
        if (!r) continue;
        const key = m[1] + "|" + r[1];
        if (!seen.has(key)) {
          seen.add(key);
          out.push({ at: m[1], kind: rule.kind, text: r[1].slice(0, 220), app: meta.app || null });
        }
        break;
      }
    }
  }
  out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return out.slice(0, Math.max(1, Math.min(200, limit)));
}
