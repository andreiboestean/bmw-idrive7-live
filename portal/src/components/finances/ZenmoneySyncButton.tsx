"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, CheckCircle2, ShieldAlert, Key, X, ExternalLink } from "lucide-react";

export function ZenmoneySyncButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [isTokenModalOpen, setIsTokenModalOpen] = useState(false);
  const [tokenInput, setTokenInput] = useState("");
  const [syncStatus, setSyncStatus] = useState<{
    success: boolean;
    message: string;
    syncedCount?: number;
    ignoredCount?: number;
  } | null>(null);

  React.useEffect(() => {
    try {
      const savedToken = localStorage.getItem("zenmoney_access_token");
      if (savedToken) {
        setTokenInput(savedToken);
      }
    } catch {}
  }, []);

  async function handleSync(tokenToUse?: string) {
    setLoading(true);
    setSyncStatus(null);

    const token = tokenToUse || tokenInput || (typeof window !== "undefined" ? localStorage.getItem("zenmoney_access_token") || undefined : undefined);

    if (token) {
      try {
        localStorage.setItem("zenmoney_access_token", token);
      } catch {}
    }

    try {
      const res = await fetch("/api/zenmoney/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: token || undefined }),
      });
      const data = await res.json();

      if (res.ok && data.success) {
        setSyncStatus({
          success: true,
          message: data.data.message,
          syncedCount: data.data.syncedCount,
          ignoredCount: data.data.ignoredCount,
        });
        if (isTokenModalOpen) setIsTokenModalOpen(false);
        router.refresh();
      } else {
        setSyncStatus({
          success: false,
          message: data.error || "Eroare la sincronizarea tranzacțiilor financiare.",
        });
      }
    } catch (err: any) {
      setSyncStatus({
        success: false,
        message: err.message || "Eroare de rețea.",
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2">
        <button
          onClick={() => handleSync()}
          disabled={loading}
          className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-idrive-cyan text-slate-950 font-bold text-xs shadow-glowCyan hover:bg-idrive-cyan/90 active:scale-95 transition-all disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>{loading ? "Se sincronizează..." : "Sincronizare Zenmoney"}</span>
        </button>

        <button
          onClick={() => setIsTokenModalOpen(true)}
          className="p-2.5 rounded-lg bg-idrive-bg border border-idrive-border text-slate-400 hover:text-white hover:border-idrive-cyan transition-colors"
          title="Configurare Token Zenmoney API"
        >
          <Key className="w-3.5 h-3.5" />
        </button>

        {syncStatus && (
          <div
            className={`px-3 py-1.5 rounded-lg text-xs font-mono flex items-center gap-2 ${
              syncStatus.success
                ? "bg-emerald-950/70 border border-emerald-800 text-emerald-300"
                : "bg-red-950/70 border border-red-800 text-red-300"
            }`}
          >
            {syncStatus.success ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            ) : (
              <ShieldAlert className="w-3.5 h-3.5 text-red-400 shrink-0" />
            )}
            <span>{syncStatus.message}</span>
          </div>
        )}
      </div>

      {/* Modal Configurare Token Zenmoney */}
      {isTokenModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-xl border border-idrive-border bg-idrive-surface p-6 shadow-2xl relative space-y-4 font-mono text-xs text-slate-200">
            <div className="flex items-center justify-between border-b border-idrive-border pb-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Key className="w-4 h-4 text-idrive-cyan" />
                <span>Conectare Directă Zenmoney API v8</span>
              </h3>
              <button
                onClick={() => setIsTokenModalOpen(false)}
                className="p-1 rounded text-idrive-textMuted hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-slate-300 leading-relaxed text-[11px]">
              <p>
                Pentru a sincroniza automat tranzacțiile din categoria{" "}
                <strong className="text-idrive-cyan">Auto & Transport / BMW X5</strong>:
              </p>
              <ol className="list-decimal list-inside space-y-1 text-slate-400 pl-1">
                <li>
                  Deschide{" "}
                  <a
                    href="https://zenmoney.ru/apps/"
                    target="_blank"
                    rel="noreferrer"
                    className="text-idrive-cyan underline inline-flex items-center gap-0.5"
                  >
                    <span>zenmoney.ru/apps</span>
                    <ExternalLink className="w-3 h-3 inline" />
                  </a>
                </li>
                <li>Generează sau copiază un token de acces personal</li>
                <li>Lipește token-ul mai jos și apasă Sincronizează</li>
              </ol>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] text-slate-400 block">Token de acces Zenmoney</label>
              <input
                type="password"
                placeholder="ex: eyJhbGciOi..."
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                className="w-full rounded bg-idrive-bg border border-idrive-border p-2.5 text-white text-xs font-mono focus:outline-none focus:border-idrive-cyan"
              />
            </div>

            <div className="pt-2 flex items-center justify-end gap-2 border-t border-idrive-border">
              <button
                type="button"
                onClick={() => setIsTokenModalOpen(false)}
                className="px-3 py-1.5 rounded bg-idrive-bg border border-idrive-border text-slate-400 hover:text-white"
              >
                Închide
              </button>
              <button
                type="button"
                onClick={() => handleSync(tokenInput)}
                disabled={loading || !tokenInput.trim()}
                className="px-4 py-1.5 rounded bg-idrive-cyan text-slate-950 font-bold hover:shadow-glowCyan transition-all disabled:opacity-50"
              >
                {loading ? "Se conectează..." : "Sincronizează Live"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
