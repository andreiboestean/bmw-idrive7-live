"use client";

import React, { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CarFront, Fuel, Navigation, Wrench, X, Zap } from "lucide-react";
import { LIVE_DICT, type LiveLang } from "../i18n";

export type LiveTab = "stare" | "curse" | "incarcari" | "service";
export type PeriodKey = "today" | "7d" | "30d" | "month" | "all";

export const SPRING_NAV = {
  type: "spring" as const,
  stiffness: 420,
  damping: 34,
  mass: 0.78,
};

export const SPRING_SHEET = {
  type: "spring" as const,
  stiffness: 360,
  damping: 34,
  mass: 0.9,
};

export const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

/**
 * Inel SVG animat pentru nivelul bateriei HV (stil Apple Watch / MyBMW native).
 */
export function SoCRing({
  soc,
  charging,
  size = 86,
}: {
  soc: number | null;
  charging: boolean;
  size?: number;
}) {
  const pct = soc != null ? Math.max(0, Math.min(100, soc)) : 0;
  const stroke = 7;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const targetOffset = circ * (1 - pct / 100);
  const gradId = charging ? "x5-soc-charge" : pct <= 18 ? "x5-soc-low" : "x5-soc-ok";

  return (
    <div
      className="relative shrink-0 flex items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        style={{ transform: "rotate(-90deg)" }}
        aria-hidden
      >
        <defs>
          <linearGradient id="x5-soc-charge" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--accent)" />
            <stop offset="100%" stopColor="var(--green)" />
          </linearGradient>
          <linearGradient id="x5-soc-ok" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--green)" />
            <stop offset="100%" stopColor="var(--accent)" />
          </linearGradient>
          <linearGradient id="x5-soc-low" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--amber)" />
            <stop offset="100%" stopColor="var(--red)" />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--ringTrack)"
          strokeWidth={stroke}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circ}
          initial={{ strokeDashoffset: circ }}
          animate={{ strokeDashoffset: targetOffset }}
          transition={{ duration: 0.75, ease: EASE_OUT_EXPO }}
          style={{
            filter: charging ? "drop-shadow(0 0 6px var(--accentGlow))" : undefined,
          }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <div
          className="flex items-baseline"
          style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-0.03em" }}
        >
          <span>{soc != null ? Math.round(soc) : "–"}</span>
          <span className="muted" style={{ fontSize: 12, fontWeight: 700, marginLeft: 1 }}>
            %
          </span>
        </div>
        {charging && (
          <motion.span
            initial={{ opacity: 0.6 }}
            animate={{ opacity: [0.55, 1, 0.55] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
            style={{ color: "var(--accent)", marginTop: 2 }}
          >
            <Zap className="w-3 h-3 fill-current" />
          </motion.span>
        )}
      </div>
    </div>
  );
}

/**
 * Bottom Sheet nativ stil iOS cu fundal blur, grab-handle și tranziție spring.
 */
export function NativeSheet({
  open,
  onClose,
  title,
  subtitle,
  closeLabel = "Închide",
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  closeLabel?: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0"
            style={{
              background: "var(--sheetScrim)",
              backdropFilter: "blur(8px)",
              WebkitBackdropFilter: "blur(8px)",
            }}
          />
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={SPRING_SHEET}
            className="relative z-10 w-full max-w-[680px] x5-sheet x5-sheet--center flex flex-col"
            style={{ maxHeight: "92dvh" }}
          >
            <div className="flex justify-center pt-2.5 pb-1">
              <div className="x5-grabber" />
            </div>
            <div className="px-5 pt-1 pb-3 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div
                  className="truncate"
                  style={{ fontSize: 18, fontWeight: 700, letterSpacing: "-0.02em" }}
                >
                  {title}
                </div>
                {subtitle && (
                  <div className="muted truncate mt-0.5" style={{ fontSize: 13 }}>
                    {subtitle}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={closeLabel}
                className="icon-btn shrink-0"
                style={{ width: 32, height: 32, borderRadius: 999 }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div
              className="px-5 overflow-y-auto"
              style={{
                flex: 1,
                minHeight: 0,
                paddingBottom: "max(20px, calc(env(safe-area-inset-bottom) + 14px))",
              }}
            >
              {children}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

/**
 * Floating Liquid Glass Bottom Tab Bar (stil iOS 26 / App Store).
 */
/** Tab icon for charging + refuelling: a bolt and a pump side by side, in the space of one icon. */
function ZapFuelIcon({ className }: { className?: string }) {
  return (
    <span className={`inline-flex items-center justify-center ${className || ""}`} style={{ width: 30 }} aria-hidden>
      <Zap style={{ width: 15, height: 15 }} />
      <Fuel style={{ width: 15, height: 15, marginLeft: 1 }} />
    </span>
  );
}

export function FloatingTabBar({
  tab,
  onChange,
  hasAlert,
  lang = "ro",
}: {
  tab: LiveTab;
  onChange: (t: LiveTab) => void;
  hasAlert?: boolean;
  lang?: LiveLang;
}) {
  const dict = LIVE_DICT[lang];
  const items: { id: LiveTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: "stare", label: dict.tabs.stare, icon: CarFront },
    { id: "curse", label: dict.tabs.curse, icon: Navigation },
    { id: "incarcari", label: dict.tabs.incarcari, icon: ZapFuelIcon },
    { id: "service", label: dict.tabs.service, icon: Wrench },
  ];

  return (
    <div
      className="fixed left-0 right-0 bottom-0 z-40 pointer-events-none flex justify-center px-4"
      style={{
        paddingBottom: "max(12px, env(safe-area-inset-bottom))",
      }}
    >
      <nav
        aria-label={dict.navAria}
        className="pointer-events-auto x5-dock grid grid-cols-4 gap-1 p-1.5 w-full"
        style={{ maxWidth: 400 }}
      >
        {items.map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <motion.button
              key={id}
              type="button"
              whileTap={{ scale: 0.93 }}
              onClick={() => onChange(id)}
              aria-current={active ? "page" : undefined}
              className="relative flex flex-col items-center justify-center gap-0.5 py-2 rounded-[20px] cursor-pointer select-none"
              style={{
                minHeight: 50,
                color: active ? "var(--accent)" : "var(--muted)",
                WebkitTapHighlightColor: "transparent",
              }}
            >
              {active && (
                <motion.span
                  layoutId="x5-dock-pill"
                  transition={SPRING_NAV}
                  className="absolute inset-0 rounded-[20px] x5-dock-pill"
                />
              )}
              <span className="relative z-10 flex items-center justify-center">
                <Icon className="w-[20px] h-[20px]" />
                {id === "service" && hasAlert && (
                  <span
                    className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full"
                    style={{ background: "var(--amber)" }}
                  />
                )}
              </span>
              <span
                className="relative z-10"
                style={{
                  fontSize: 10.5,
                  fontWeight: active ? 700 : 600,
                  letterSpacing: "-0.01em",
                }}
              >
                {label}
              </span>
            </motion.button>
          );
        })}
      </nav>
    </div>
  );
}

const PERIOD_KEYS: PeriodKey[] = ["today", "7d", "30d", "month", "all"];

/**
 * Selector de perioadă stil iOS Segmented Control cu indicator spring.
 */
export function SpringPeriodBar({
  value,
  onChange,
  groupId,
  lang = "ro",
}: {
  value: PeriodKey;
  onChange: (p: PeriodKey) => void;
  groupId: string;
  lang?: LiveLang;
}) {
  const dict = LIVE_DICT[lang];
  return (
    <div className="x5-pbar" role="tablist" aria-label={dict.periodAria}>
      {PERIOD_KEYS.map((k) => {
        const l = dict.periods[k];
        const active = value === k;
        return (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(k)}
            className="relative h-8 rounded-[10px] text-[12px] font-semibold cursor-pointer select-none"
            style={{
              color: active ? "var(--text)" : "var(--muted)",
              WebkitTapHighlightColor: "transparent",
            }}
          >
            {active && (
              <motion.span
                layoutId={`pbar-${groupId}`}
                transition={SPRING_NAV}
                className="absolute inset-0 rounded-[10px] x5-pbar-thumb"
              />
            )}
            <span className="relative z-10">{l}</span>
          </button>
        );
      })}
    </div>
  );
}
