"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  CarFront,
  Check,
  Fuel,
  Moon,
  Navigation,
  RefreshCw,
  Sparkles,
  Sun,
  SunMoon,
  Tablet,
  Wrench,
  Zap,
} from "lucide-react";
import { LIVE_DICT, type LiveLang } from "../i18n";
import { EASE_OUT_EXPO, SPRING_NAV, type LiveTab } from "./NativeChrome";
import type { UiStyle } from "@/lib/ui-style";

/** Signature BMW M tricolor hairline bar (#00A0E3 / #1C69D4 / #E2231A). */
export function MTricolorBar({
  className = "",
  height = 2.5,
  shimmer = false,
}: {
  className?: string;
  height?: number;
  shimmer?: boolean;
}) {
  const reduced = useReducedMotion();
  return (
    <div
      aria-hidden
      className={`relative overflow-hidden rounded-full ${className}`}
      style={{ height, display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 0 }}
    >
      <span style={{ background: "#00A0E3" }} />
      <span style={{ background: "#1C69D4" }} />
      <span style={{ background: "#E2231A" }} />
      {shimmer && !reduced && (
        <motion.span
          initial={{ x: "-120%" }}
          animate={{ x: "220%" }}
          transition={{ duration: 3.4, repeat: Infinity, repeatDelay: 4.5, ease: "easeInOut" }}
          style={{
            position: "absolute",
            inset: 0,
            width: "40%",
            background: "linear-gradient(90deg, transparent, rgba(255,255,255,0.75), transparent)",
            pointerEvents: "none",
          }}
        />
      )}
    </div>
  );
}

/** Smoothly animates numeric telemetry values with expo-out settling (respects reduced motion). */
export function AnimatedNumber({
  value,
  decimals = 0,
  format,
  fallback = "–",
}: {
  value: number | null | undefined;
  decimals?: number;
  format?: (n: number) => string;
  fallback?: string;
}) {
  const reduced = useReducedMotion();
  const [display, setDisplay] = useState<number | null>(value ?? null);
  const prevRef = useRef<number | null>(value ?? null);

  useEffect(() => {
    if (value == null || !Number.isFinite(value)) {
      setDisplay(null);
      prevRef.current = null;
      return;
    }
    if (reduced || prevRef.current === null) {
      setDisplay(value);
      prevRef.current = value;
      return;
    }
    const from = prevRef.current;
    const to = value;
    if (Math.abs(to - from) < 0.001) {
      setDisplay(to);
      return;
    }
    let raf = 0;
    const dur = 520;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / dur);
      const eased = t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
      setDisplay(from + (to - from) * eased);
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        prevRef.current = to;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, reduced]);

  if (display == null) return <>{fallback}</>;
  if (format) return <>{format(display)}</>;
  return <>{display.toFixed(decimals)}</>;
}

/** Tab icon for charging + refuelling. */
function ZapFuelIcon({ className }: { className?: string }) {
  return (
    <span className={`inline-flex items-center justify-center ${className || ""}`} style={{ width: 26 }} aria-hidden>
      <Zap style={{ width: 14, height: 14 }} />
      <Fuel style={{ width: 14, height: 14, marginLeft: 1 }} />
    </span>
  );
}

/**
 * My BMW PAD (Neue Klasse / iPad) Floating Top Navigation Bar (>= 768px)
 * and sculptural mobile top header (< 768px).
 */
export function BmwPadTopBar({
  tab,
  onChange,
  hasAlert,
  lang,
  onSelectLang,
  onCycleLang,
  themePref,
  onCycleTheme,
  onRefresh,
  refreshing,
  syncDotColor,
  syncPulse,
  updatedText,
  statusLabel,
  statusColor,
  statusBg,
  statusPulse,
  soc,
  totalRangeKm,
}: {
  tab: LiveTab;
  onChange: (t: LiveTab) => void;
  hasAlert?: boolean;
  lang: LiveLang;
  onSelectLang: (l: LiveLang) => void;
  onCycleLang: () => void;
  themePref: "auto" | "light" | "dark";
  onCycleTheme: () => void;
  onRefresh: () => void;
  refreshing: boolean;
  syncDotColor: string;
  syncPulse: boolean;
  updatedText: string;
  statusLabel: string;
  statusColor: string;
  statusBg: string;
  statusPulse: boolean;
  soc: number | null;
  totalRangeKm: number | null;
}) {
  const dict = LIVE_DICT[lang];
  const items: { id: LiveTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: "stare", label: dict.tabs.stare, icon: CarFront },
    { id: "curse", label: dict.tabs.curse, icon: Navigation },
    { id: "incarcari", label: dict.tabs.incarcari, icon: ZapFuelIcon },
    { id: "service", label: dict.tabs.service, icon: Wrench },
  ];

  const themeTitle =
    themePref === "auto"
      ? dict.themeAuto
      : themePref === "light"
      ? dict.themeLight
      : dict.themeDark;

  return (
    <div
      role="banner"
      className="x5-pad-topbar sticky top-0 z-30 select-none"
      style={{ paddingTop: "max(6px, env(safe-area-inset-top))" }}
    >
      <div className="max-w-[1440px] mx-auto px-3.5 sm:px-5 lg:px-7 py-2.5 flex items-center justify-between gap-3">
        {/* Left: BMW M precision bar + Brand + Sync */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex flex-col justify-center shrink-0">
            <MTricolorBar className="w-8 mb-1" height={2.5} shimmer />
            <div className="flex items-center gap-2 leading-none">
              <span
                style={{
                  fontSize: 17,
                  fontWeight: 800,
                  letterSpacing: "0.04em",
                  textTransform: "uppercase",
                }}
              >
                X5 LIVE
              </span>
              <span
                className="x5-live-dot"
                data-pulse={syncPulse}
                style={{ background: syncDotColor, color: syncDotColor }}
              />
            </div>
          </div>

          <div
            className="hidden sm:flex flex-col justify-center pl-3 min-w-0"
            style={{ borderLeft: "1px solid var(--line)" }}
          >
            <span style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: "0.02em" }}>
              BMW X5 xDrive45e
            </span>
            <span className="muted truncate" style={{ fontSize: 11 }}>
              {updatedText}
            </span>
          </div>
        </div>

        {/* Center: iPad / Desktop Segmented Navigation Rail */}
        <nav
          aria-label={dict.navAria}
          className="hidden md:flex items-center gap-1 p-1 rounded-2xl x5-pad-navrail"
        >
          {items.map(({ id, label, icon: Icon }) => {
            const active = tab === id;
            return (
              <motion.button
                key={id}
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => onChange(id)}
                aria-current={active ? "page" : undefined}
                className="relative flex items-center gap-2 px-3.5 lg:px-4 h-9 rounded-xl cursor-pointer transition-colors"
                style={{
                  color: active ? "var(--padNavActiveText)" : "var(--muted)",
                  fontWeight: active ? 700 : 600,
                  fontSize: 13,
                  letterSpacing: "0.005em",
                }}
              >
                {active && (
                  <motion.span
                    layoutId="x5-pad-nav-pill"
                    transition={SPRING_NAV}
                    className="absolute inset-0 rounded-xl x5-pad-navpill"
                  />
                )}
                <span className="relative z-10 flex items-center justify-center">
                  <Icon className="w-[16px] h-[16px]" />
                  {id === "service" && hasAlert && (
                    <span
                      className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full"
                      style={{ background: "var(--amber)" }}
                    />
                  )}
                </span>
                <span className="relative z-10 whitespace-nowrap">{label}</span>
              </motion.button>
            );
          })}
        </nav>

        {/* Right: Live telemetry badge (xl+) + Utilities */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Live Telemetry Snapshot Capsule (xl+) */}
          <div
            className="hidden xl:flex items-center gap-2.5 px-3 h-9 rounded-xl"
            style={{ background: "var(--card2)", border: "1px solid var(--line)" }}
          >
            <span
              className="inline-flex items-center gap-1.5 text-[11.5px] font-bold"
              style={{ color: statusColor }}
            >
              <span
                className="x5-live-dot"
                data-pulse={statusPulse}
                style={{ background: statusColor, color: statusColor }}
              />
              {statusLabel}
            </span>
            {soc != null && (
              <>
                <span style={{ width: 1, height: 14, background: "var(--line)" }} />
                <span className="text-[12.5px] font-extrabold tabular-nums">
                  {Math.round(soc)}%
                </span>
              </>
            )}
            {totalRangeKm != null && (
              <span className="muted text-[11.5px] font-semibold tabular-nums">
                {totalRangeKm} {dict.km}
              </span>
            )}
          </div>

          {/* Language Switcher: full pills on lg+, compact button on mobile/tablet */}
          <div
            className="hidden lg:grid grid-cols-3 gap-0.5 p-0.5 rounded-xl"
            style={{ background: "var(--card2)", border: "1px solid var(--line)" }}
            role="group"
            aria-label={dict.switchLang}
          >
            {(["ro", "ru", "en"] as LiveLang[]).map((code) => {
              const on = lang === code;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => onSelectLang(code)}
                  className="h-7 px-2 rounded-lg text-[11px] font-bold uppercase cursor-pointer transition-colors"
                  style={{
                    background: on ? "var(--pbarThumb)" : "transparent",
                    color: on ? "var(--pbarActiveText, var(--text))" : "var(--muted)",
                  }}
                >
                  {code}
                </button>
              );
            })}
          </div>

          <span className="lg:hidden inline-flex">
            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={onCycleLang}
              className="icon-btn cursor-pointer"
              style={{ width: 36, height: 36, borderRadius: 11, fontSize: 11, fontWeight: 800 }}
              aria-label={dict.switchLang}
              title={`${dict.switchLang}: ${dict.langName}`}
            >
              {dict.langShort}
            </motion.button>
          </span>

          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            onClick={onCycleTheme}
            className="icon-btn cursor-pointer"
            style={{ width: 36, height: 36, borderRadius: 11 }}
            aria-label={dict.themeAria}
            title={themeTitle}
          >
            {themePref === "auto" ? (
              <SunMoon className="w-[16px] h-[16px]" />
            ) : themePref === "light" ? (
              <Sun className="w-[16px] h-[16px]" />
            ) : (
              <Moon className="w-[16px] h-[16px]" />
            )}
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            onClick={onRefresh}
            className="icon-btn cursor-pointer"
            style={{ width: 36, height: 36, borderRadius: 11 }}
            aria-label={dict.refreshAria}
            title={dict.refresh}
          >
            <RefreshCw className={`w-[16px] h-[16px] ${refreshing ? "animate-spin" : ""}`} />
          </motion.button>
        </div>
      </div>

      {/* Subtle status subtitle strip on very small screens */}
      <div className="sm:hidden px-4 pb-1.5 -mt-1 flex items-center justify-between text-[11px] muted">
        <span className="truncate">{updatedText}</span>
        <span
          className="inline-flex items-center gap-1.5 font-semibold shrink-0"
          style={{ color: statusColor }}
        >
          <span
            className="x5-live-dot"
            data-pulse={statusPulse}
            style={{ background: statusColor, color: statusColor }}
          />
          {statusLabel}
        </span>
      </div>
    </div>
  );
}

/**
 * My BMW PAD Mobile Bottom Dock (< 768px) — crisp architectural rail with animated BMW Blue top accent bar.
 */
export function BmwPadBottomBar({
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
      className="fixed left-0 right-0 bottom-0 z-40 pointer-events-none flex justify-center px-3 md:hidden"
      style={{ paddingBottom: "max(10px, env(safe-area-inset-bottom))" }}
    >
      <nav
        aria-label={dict.navAria}
        className="pointer-events-auto x5-pad-dock grid grid-cols-4 gap-1 p-1.5 w-full"
        style={{ maxWidth: 420 }}
      >
        {items.map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <motion.button
              key={id}
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => onChange(id)}
              aria-current={active ? "page" : undefined}
              className="relative flex flex-col items-center justify-center gap-0.5 py-2 rounded-[14px] cursor-pointer select-none"
              style={{
                minHeight: 50,
                color: active ? "var(--accentBright, var(--accent))" : "var(--muted)",
                WebkitTapHighlightColor: "transparent",
              }}
            >
              {active && (
                <>
                  <motion.span
                    layoutId="x5-pad-mobile-pill"
                    transition={SPRING_NAV}
                    className="absolute inset-0 rounded-[14px] x5-pad-navpill"
                  />
                  <motion.span
                    layoutId="x5-pad-mobile-bar"
                    transition={SPRING_NAV}
                    className="absolute top-0 left-1/2 -translate-x-1/2 rounded-full"
                    style={{ width: 22, height: 2.5, background: "var(--accentBright, var(--accent))" }}
                  />
                </>
              )}
              <span className="relative z-10 flex items-center justify-center">
                <Icon className="w-[19px] h-[19px]" />
                {id === "service" && hasAlert && (
                  <span
                    className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full"
                    style={{ background: "var(--amber)" }}
                  />
                )}
              </span>
              <span
                className="relative z-10"
                style={{ fontSize: 10.5, fontWeight: active ? 700 : 600, letterSpacing: "0.01em" }}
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

/**
 * BMW Neue Klasse 240° Open-Arc SoC Gauge with precision tick marks and animated arc fill.
 */
export function BmwPadSoCGauge({
  soc,
  charging,
  size = 112,
}: {
  soc: number | null;
  charging: boolean;
  size?: number;
}) {
  const reduced = useReducedMotion();
  const pct = soc != null ? Math.max(0, Math.min(100, soc)) : 0;
  const stroke = 7.5;
  const r = (size - stroke - 8) / 2;
  const cx = size / 2;
  const cy = size / 2;
  const arcSpan = 240; // degrees
  const startDeg = 150;
  const circ = 2 * Math.PI * r;
  const arcLen = circ * (arcSpan / 360);
  const filledLen = arcLen * (pct / 100);
  const gradId = charging ? "x5-pad-charge" : pct <= 18 ? "x5-pad-low" : "x5-pad-ok";

  // 5 major precision ticks along the 240° arc (0, 25, 50, 75, 100%)
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => {
    const rad = ((startDeg + arcSpan * f) * Math.PI) / 180;
    const inner = r - 7;
    const outer = r - 2.5;
    return {
      x1: cx + Math.cos(rad) * inner,
      y1: cy + Math.sin(rad) * inner,
      x2: cx + Math.cos(rad) * outer,
      y2: cy + Math.sin(rad) * outer,
    };
  });

  return (
    <div
      className="relative shrink-0 flex items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <defs>
          <linearGradient id="x5-pad-charge" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#1C69D4" />
            <stop offset="55%" stopColor="#00A0E3" />
            <stop offset="100%" stopColor="#22C55E" />
          </linearGradient>
          <linearGradient id="x5-pad-ok" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#1C69D4" />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>
          <linearGradient id="x5-pad-low" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#EF4444" />
          </linearGradient>
        </defs>

        {/* Precision tick marks */}
        {ticks.map((tk, i) => (
          <line
            key={i}
            x1={tk.x1}
            y1={tk.y1}
            x2={tk.x2}
            y2={tk.y2}
            stroke="var(--muted)"
            strokeOpacity={0.35}
            strokeWidth={1.3}
            strokeLinecap="round"
          />
        ))}

        {/* Track arc */}
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke="var(--ringTrack)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${arcLen} ${circ}`}
          transform={`rotate(${startDeg} ${cx} ${cy})`}
        />

        {/* Animated value arc */}
        <motion.circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${arcLen} ${circ}`}
          initial={{ strokeDashoffset: reduced ? arcLen - filledLen : arcLen }}
          animate={{ strokeDashoffset: arcLen - filledLen }}
          transition={{ duration: 0.9, ease: EASE_OUT_EXPO }}
          transform={`rotate(${startDeg} ${cx} ${cy})`}
          style={{
            filter: charging ? "drop-shadow(0 0 7px var(--accentGlow))" : "drop-shadow(0 0 4px var(--accentGlow))",
          }}
        />
      </svg>

      {/* Center readout */}
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none pt-1">
        <div
          className="flex items-baseline tabular-nums"
          style={{ fontSize: 27, fontWeight: 800, letterSpacing: "-0.04em" }}
        >
          <AnimatedNumber value={soc != null ? Math.round(soc) : null} />
          <span className="muted" style={{ fontSize: 12, fontWeight: 700, marginLeft: 1 }}>
            %
          </span>
        </div>
        <div className="mt-1 flex items-center gap-1">
          {charging ? (
            <motion.span
              animate={reduced ? undefined : { opacity: [0.55, 1, 0.55], scale: [0.95, 1.08, 0.95] }}
              transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
              className="inline-flex items-center gap-0.5 text-[10px] font-bold uppercase tracking-wider"
              style={{ color: "var(--green)" }}
            >
              <Zap className="w-3 h-3 fill-current" /> HV
            </motion.span>
          ) : (
            <span className="muted text-[10px] font-bold uppercase tracking-widest">HV</span>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Interactive Visual Style Picker Card in Settings (Service & Sistem).
 * Lets the user switch live between Liquid Glass (iOS) and My BMW PAD (iPad) with animated mini-previews.
 */
export function UiStyleSelectorCard({
  uiStyle,
  theme,
  onSelect,
  saving,
  savedMsg,
  lang,
}: {
  uiStyle: UiStyle;
  theme: "light" | "dark";
  onSelect: (next: UiStyle) => void;
  saving?: boolean;
  savedMsg?: string | null;
  lang: LiveLang;
}) {
  const dict = LIVE_DICT[lang];
  const us = dict.uiStyle;
  const reduced = useReducedMotion();
  const isDark = theme === "dark";

  const options: {
    id: UiStyle;
    title: string;
    subtitle: string;
    badge: string;
  }[] = [
    {
      id: "glass",
      title: us.glassTitle,
      subtitle: us.glassDesc,
      badge: "iOS",
    },
    {
      id: "bmw-pad",
      title: us.padTitle,
      subtitle: us.padDesc,
      badge: "iPad · PAD",
    },
  ];

  return (
    <div className="card p-4 lg:p-5 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold">
          <Tablet className="w-4 h-4 shrink-0" style={{ color: "var(--accent)" }} />
          <span>{us.title}</span>
        </div>
        <div className="flex items-center gap-2">
          {savedMsg && (
            <span className="text-xs font-semibold" style={{ color: "var(--green)" }}>
              {savedMsg}
            </span>
          )}
          <span
            className="chip"
            style={{
              padding: "3px 9px",
              fontSize: 11,
              background: "var(--accentSoft)",
              color: "var(--accent)",
              borderColor: "transparent",
            }}
          >
            <Sparkles className="w-3 h-3" />
            {uiStyle === "bmw-pad" ? us.padTitle : us.glassTitle}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {options.map((opt) => {
          const active = uiStyle === opt.id;
          const isPad = opt.id === "bmw-pad";
          return (
            <motion.button
              key={opt.id}
              type="button"
              disabled={saving}
              whileHover={reduced ? undefined : { y: -2 }}
              whileTap={{ scale: 0.985 }}
              onClick={() => onSelect(opt.id)}
              className="relative text-left rounded-2xl p-3.5 cursor-pointer transition-colors overflow-hidden"
              style={{
                background: active ? "var(--accentSoft)" : "var(--card2)",
                border: active ? "1.5px solid var(--accent)" : "1px solid var(--line)",
              }}
            >
              {/* Mini live wireframe preview */}
              <div
                className="relative rounded-xl overflow-hidden mb-3 p-2.5"
                style={{
                  height: 82,
                  background: isPad
                    ? isDark
                      ? "linear-gradient(155deg, #070A10 0%, #101725 100%)"
                      : "linear-gradient(155deg, #F4F6FA 0%, #E7ECF4 100%)"
                    : isDark
                    ? "radial-gradient(85% 90% at 50% 0%, rgba(43,132,255,0.28), #070A11 85%)"
                    : "radial-gradient(85% 90% at 50% 0%, rgba(0,102,214,0.16), #EEF2F7 85%)",
                  border: "1px solid var(--line)",
                }}
              >
                {isPad ? (
                  /* My BMW PAD mini mockup */
                  <div className="h-full flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <MTricolorBar className="w-5" height={2} shimmer={active} />
                        <span
                          className="rounded-sm"
                          style={{
                            width: 24,
                            height: 4,
                            background: isDark ? "rgba(255,255,255,0.6)" : "rgba(15,23,42,0.55)",
                          }}
                        />
                      </div>
                      <div className="flex items-center gap-1">
                        {[0, 1, 2, 3].map((i) => (
                          <span
                            key={i}
                            className="rounded-md"
                            style={{
                              width: i === 0 ? 18 : 12,
                              height: 6,
                              background:
                                i === 0
                                  ? "#1C69D4"
                                  : isDark
                                  ? "rgba(255,255,255,0.14)"
                                  : "rgba(15,23,42,0.12)",
                            }}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-12 gap-1.5 flex-1 mt-2">
                      {/* Panoramic showroom stage */}
                      <div
                        className="col-span-7 rounded-lg relative overflow-hidden flex items-end justify-center pb-1.5"
                        style={{
                          background: isDark ? "rgba(255,255,255,0.045)" : "rgba(255,255,255,0.88)",
                          border: "1px solid var(--line)",
                        }}
                      >
                        <motion.div
                          animate={reduced ? undefined : { opacity: [0.45, 0.9, 0.45], scaleX: [0.94, 1.03, 0.94] }}
                          transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
                          style={{
                            width: "76%",
                            height: 10,
                            borderRadius: 999,
                            border: "1.5px solid rgba(28,105,212,0.55)",
                            background: "radial-gradient(closest-side, rgba(0,160,227,0.28), transparent)",
                          }}
                        />
                      </div>
                      {/* Right telemetry modules */}
                      <div className="col-span-5 flex flex-col gap-1">
                        <div
                          className="flex-1 rounded-lg flex items-center px-1.5 gap-1.5"
                          style={{
                            background: isDark ? "rgba(255,255,255,0.05)" : "#FFFFFF",
                            border: "1px solid var(--line)",
                          }}
                        >
                          <span
                            className="rounded-full shrink-0"
                            style={{ width: 12, height: 12, border: "2px solid #00A0E3" }}
                          />
                          <span
                            className="rounded-full flex-1"
                            style={{ height: 4, background: "rgba(28,105,212,0.35)" }}
                          />
                        </div>
                        <div
                          className="flex-1 rounded-lg"
                          style={{
                            background: isDark ? "rgba(255,255,255,0.04)" : "#FFFFFF",
                            border: "1px solid var(--line)",
                          }}
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  /* Liquid Glass mini mockup */
                  <div className="h-full grid grid-cols-12 gap-1.5">
                    <div
                      className="col-span-3 rounded-lg p-1.5 flex flex-col gap-1"
                      style={{
                        background: isDark ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.8)",
                        border: "1px solid var(--line)",
                      }}
                    >
                      <span className="rounded-full h-1.5 w-full" style={{ background: "var(--accent)" }} />
                      <span className="rounded-full h-1.5 w-3/4 opacity-30" style={{ background: "var(--muted)" }} />
                      <span className="rounded-full h-1.5 w-2/3 opacity-25" style={{ background: "var(--muted)" }} />
                    </div>
                    <div className="col-span-9 flex flex-col gap-1.5">
                      <div
                        className="flex-1 rounded-xl"
                        style={{
                          background: isDark ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.82)",
                          border: "1px solid var(--line)",
                        }}
                      />
                      <div className="grid grid-cols-3 gap-1 h-4">
                        {[0, 1, 2].map((i) => (
                          <div
                            key={i}
                            className="rounded-lg"
                            style={{
                              background: isDark ? "rgba(255,255,255,0.06)" : "rgba(255,255,255,0.85)",
                              border: "1px solid var(--line)",
                            }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-[13.5px]">{opt.title}</span>
                    <span
                      className="text-[10px] font-bold px-1.5 py-0.5 rounded-md"
                      style={{
                        background: active ? "var(--accent)" : "var(--card)",
                        color: active ? "#fff" : "var(--muted)",
                        border: active ? "none" : "1px solid var(--line)",
                      }}
                    >
                      {opt.badge}
                    </span>
                  </div>
                  <div className="muted text-[11.5px] mt-0.5 leading-snug">{opt.subtitle}</div>
                </div>

                <span
                  className="w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5"
                  style={{
                    background: active ? "var(--accent)" : "transparent",
                    border: active ? "none" : "1.5px solid var(--line)",
                    color: "#fff",
                  }}
                >
                  {active && <Check className="w-3 h-3" />}
                </span>
              </div>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}
