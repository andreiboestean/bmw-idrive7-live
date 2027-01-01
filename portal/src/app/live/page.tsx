"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import {
  RefreshCw,
  Sun,
  Moon,
  SunMoon,
  Lock,
  Unlock,
  DoorOpen,
  Thermometer,
  Gauge,
  Zap,
  Fuel,
  MapPin,
  Navigation,
  AlertTriangle,
  BatteryCharging,
  Wrench,
  ArrowRight,
  Plus,
  Trash2,
  TrendingDown,
  FileText,
  Download,
  Copy,
  Check,
  Send,
  X,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  ExternalLink,
  ShieldCheck,
  Clock,
  Radar,
  Hand,
  Palette,
} from "lucide-react";
import dynamic from "next/dynamic";
import {
  DesktopSidebar,
  EASE_OUT_EXPO,
  FloatingTabBar,
  NativeSheet,
  SoCRing,
  SpringPeriodBar,
} from "./components/NativeChrome";
import {
  AnimatedNumber,
  BmwPadBottomBar,
  BmwPadSoCGauge,
  BmwPadTopBar,
  MTricolorBar,
} from "./components/BmwPadChrome";
import {
  DEFAULT_UI_STYLE,
  normalizeUiStyle,
  type UiStyle,
} from "@/lib/ui-style";
import {
  ImportedPackMeta,
  RadarCameraItem,
  RadarPreviewSheet,
  RadarStats,
} from "./components/RadarPreviewSheet";
import { VehicleHero } from "./components/VehicleHero";
import {
  BMW_COLORS,
  BMW_WHEELS,
  DEFAULT_VEHICLE_LOOK,
  PLATE_COUNTRIES,
  getColorOption,
  getWheelOption,
  sanitizeVehicleLook,
  type VehicleLook,
} from "@/lib/vehicle-look";
import {
  LIVE_DICT,
  agoL,
  dayKeyTz,
  dayLabelL,
  durL,
  fmtCountL,
  fmtDateL,
  fmtDateTimeShortL,
  fmtNumL,
  fmtTimeL,
  translateCountry,
  useLiveLang,
  type LiveLang,
} from "./i18n";

const LiveLangCtx = createContext<LiveLang>("ro");
const useLang = () => useContext(LiveLangCtx);

const TripMap = dynamic(() => import("@/components/live/TripMap"), {
  ssr: false,
  loading: () => <div className="dtile" style={{ height: 190 }} />,
});

// ---------------------------------------------------------------------------
// Tipuri (vin din GET /api/car/state)
// ---------------------------------------------------------------------------
type Trip = {
  id: string;
  startAt: string;
  endAt: string;
  ongoing: boolean;
  km: number;
  minutes: number;
  electricKm: number | null;
  kwh: number | null;
  fuelL: number | null;
  avgKmh: number | null;
  maxKmh: number | null;
  socStartPct: number | null;
  socEndPct: number | null;
  from?: { lat: number; lon: number } | null;
  to?: { lat: number; lon: number } | null;
  fromName: string | null;
  toName: string | null;
  odometerKm?: number | null;
  outsideC?: number | null;
  mergedCount?: number;
  stops?: { startAt: string; endAt: string; minutes: number; socStartPct: number | null; socEndPct: number | null }[];
  stopMinutes?: number;
  segments?: { startAt: string; endAt: string; km: number; minutes: number }[];
  manualMergeId?: string | null;
  fuelPriceMdl?: number;
  fuelPriceSource?: {
    at: string;
    priceOriginal: number | null;
    currency: string | null;
    litres: number | null;
    vendor: string | null;
    priceMdl?: number;
    source?: string;
    note?: string;
    country?: string | null;
    countryLabel?: string | null;
  } | null;
  fuelPriceMethod?: string;
  engineChargedKwh?: number | null;
  chargedAtWork?: boolean;
  energySource?: "free" | "paid" | "engine" | "mixed" | "none";
  freeKwh?: number;
  paidKwh?: number;
  engineKwh?: number;
  freeElectricKm?: number | null;
  paidElectricKm?: number | null;
  effectiveKwhPrice?: number;
  electricCostMdl?: number | null;
  fuelCostMdl?: number | null;
  totalCostMdl?: number | null;
  costEstimated?: boolean;
  estimatedFuelL?: number | null;
};
type SavedPlace = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  radiusM: number;
  freeCharging: boolean;
  vatPct?: number;
};
type CostSummary = {
  periodLabel: string;
  freeKwh: number;
  freeSavedMdl: number;
  paidKwh: number;
  paidKwhCostMdl: number;
  fuelLitres: number;
  fuelCostMdl: number;
  totalTripCostMdl: number;
  totalKm: number;
  costPer100KmMdl: number | null;
  savedVsPetrolMdl: number;
};
type Charge = {
  id: string;
  startAt: string;
  endAt: string;
  ongoing: boolean;
  minutes: number;
  socStartPct: number | null;
  socEndPct: number | null;
  kwh: number | null;
  costMdl: number | null;
  savedVsAnreMdl?: number;
  priceKwh?: number;
  priceSource?: "manual" | "free" | "expense" | "home" | "away" | "anre";
  priceNote?: string;
  priceOriginal?: number | null;
  priceCurrency?: string | null;
  country?: string | null;
  freeAtWork?: boolean;
  maxKw: number | null;
  avgKw?: number | null;
  rangeStartKm?: number | null;
  rangeEndKm?: number | null;
  tempStartC?: number | null;
  tempEndC?: number | null;
  voltageEndV?: number | null;
  outsideC?: number | null;
  odometerKm?: number | null;
  pos?: { lat: number; lon: number } | null;
  place: string | null;
};
type ServicePlanComputed = {
  id: string;
  cbsId?: number | null;
  name: string;
  doneDate: string | null;
  doneKm: number | null;
  intervalKm: number | null;
  intervalMonths: number | null;
  notes?: string | null;
  drivenKm: number | null;
  remainingKm: number | null;
  elapsedDays: number | null;
  elapsedLabel: string | null;
  dueDateIso: string | null;
  dueDateShort: string | null;
  remainingDays: number | null;
  remainingTimeLabel: string | null;
  kmPct: number | null;
  timePct: number | null;
  progressPct: number;
  status: "ok" | "soon" | "due";
  cbsDue?: string | null;
  cbsDueDate?: string | null;
};
type Period = { km: number; electricKm: number; trips: number; costMdl?: number };
type LiveData = {
  updatedAt: string | null;
  status: "drive" | "charging" | "park";
  locked: boolean | null;
  doorsOpen: string[];
  windowsOpen: string[];
  alerts: string[];
  battery: {
    socPct: number | null;
    rangeKm: number | null;
    charging: boolean | null;
    voltageV: number | null;
    tempC: number | null;
    charge12Pct: number | null;
    v12: number | null;
    at: string | null;
    chargePowerKw?: number | null;
    chargeEta?: {
      source: "car" | "estimated";
      endAt: string;
      remainingMin: number;
      powerKw: number | null;
      estimatedNowSocPct: number | null;
    } | null;
    energyPool?: {
      freeKwh: number;
      paidKwh: number;
      engineKwh?: number;
      totalKwh: number;
      freePct: number;
      paidPct: number;
      enginePct?: number;
      topPriceKwh?: number;
      avgPriceKwh?: number;
      freeRangeKm: number | null;
      paidRangeKm: number | null;
      nextFreeKwh: number;
    } | null;
  };
  fuel: { litres: number | null; rangeKm: number | null };
  rangeTotalKm: number | null;
  odometerKm: number | null;
  outsideC: number | null;
  tyresBar: { fl: number; fr: number; rl: number; rr: number } | null;
  tyresAt: string | null;
  position: { latitude: number; longitude: number; headingDeg: number | null; at: string; address: string | null } | null;
  service: { id: number; name: string; due: string | null; dueDate: string | null; status: string }[];
  servicePlan?: ServicePlanComputed[];
  health: any;
  trips: Trip[];
  chargingSessions: Charge[];
  savedPlaces?: SavedPlace[];
  costSummary?: CostSummary;
  fuelTank?: {
    avgPriceMdl: number;
    litres: number | null;
    refuels: { id?: string; needsCheck?: boolean; at: string; addedL: number; beforeL: number; priceMdl: number; source: string; note: string; country: string | null; vendor: string | null }[];
  };
  tariffs?: {
    powerCostMdl: number;
    homePowerCostMdl?: number;
    homePowerVatPct?: number;
    workPowerCostMdl: number;
    fuelCostMdl: number;
    fuelTankAvgMdl?: number;
    batteryNextKwhMdl?: number;
    fuelPumpMdl?: number | null;
    awayKwhPrices?: Record<string, { price: number; currency: string }>;
    anreFuelDate: string | null;
    anrePowerDecision: string | null;
    anreFetchedAt?: string | null;
  };
  vehicleLook?: VehicleLook;
  uiStyle?: UiStyle;
  stats: { today: Period; week: Period; month: Period; avgKwhPer100Km: number | null; electricSharePct: number | null };
};

const TZ = "Europe/Chisinau";

const dayKey = dayKeyTz;

// ---------------------------------------------------------------------------
// Temă: auto (după telefon) / deschis / închis
// ---------------------------------------------------------------------------
type ThemePref = "auto" | "light" | "dark";

function useTheme() {
  const [pref, setPref] = useState<ThemePref>("auto");
  const [systemDark, setSystemDark] = useState(true);
  useEffect(() => {
    const readPref = () => {
      try {
        const p = localStorage.getItem("x5live-theme") as ThemePref | null;
        if (p === "light" || p === "dark" || p === "auto") setPref(p);
      } catch {}
    };
    readPref();
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    setSystemDark(mq.matches);
    const fn = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", fn);
    window.addEventListener("x5-theme-change", readPref);
    window.addEventListener("storage", readPref);
    return () => {
      mq.removeEventListener("change", fn);
      window.removeEventListener("x5-theme-change", readPref);
      window.removeEventListener("storage", readPref);
    };
  }, []);
  const theme: "light" | "dark" = pref === "auto" ? (systemDark ? "dark" : "light") : pref;
  const cycle = () => {
    const next: ThemePref = pref === "auto" ? "light" : pref === "light" ? "dark" : "auto";
    setPref(next);
    try {
      localStorage.setItem("x5live-theme", next);
      window.dispatchEvent(new Event("x5-theme-change"));
    } catch {}
  };
  return { pref, theme, cycle };
}

function useIsDesktop() {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    setDesktop(mq.matches);
    const fn = (e: MediaQueryListEvent) => setDesktop(e.matches);
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, []);
  return desktop;
}

const CSS = `
#x5-live-root{
  --bg:#05070B;
  --bgWash:radial-gradient(95% 420px at 50% -40px,rgba(43,132,255,.20),rgba(48,209,88,.05) 45%,transparent 75%);
  --card:rgba(19,24,34,.74);
  --cardSolid:#131822;
  --card2:rgba(255,255,255,.052);
  --cardHighlight:rgba(255,255,255,.09);
  --line:rgba(255,255,255,.085);
  --text:#F5F7FA;
  --muted:#8E99AD;
  --accent:#2B84FF;
  --accentSoft:rgba(43,132,255,.16);
  --accentGlow:rgba(43,132,255,.45);
  --green:#30D158;
  --greenSoft:rgba(48,209,88,.15);
  --amber:#FF9F0A;
  --amberSoft:rgba(255,159,10,.16);
  --red:#FF453A;
  --glow:rgba(43,132,255,.26);
  --chargeGlow:rgba(48,209,88,.26);
  --ringTrack:rgba(255,255,255,.09);
  --navBg:rgba(5,7,11,.74);
  --dockBg:rgba(18,23,33,.80);
  --dockPill:rgba(43,132,255,.16);
  --sheetBg:rgba(17,22,31,.94);
  --sheetScrim:rgba(0,0,0,.62);
  --pbarThumb:rgba(255,255,255,.11);
  --shadow:0 1px 0 var(--cardHighlight) inset,0 14px 36px rgba(0,0,0,.44);
  --dockShadow:0 1px 0 rgba(255,255,255,.13) inset,0 18px 44px rgba(0,0,0,.62);
}
#x5-live-root[data-theme=light]{
  --bg:#EEF2F7;
  --bgWash:radial-gradient(95% 400px at 50% -40px,rgba(0,102,214,.11),rgba(10,135,84,.04) 45%,transparent 75%);
  --card:rgba(255,255,255,.82);
  --cardSolid:#FFFFFF;
  --card2:rgba(15,23,42,.042);
  --cardHighlight:rgba(255,255,255,.96);
  --line:rgba(15,23,42,.08);
  --text:#0B1220;
  --muted:#566175;
  --accent:#0066D6;
  --accentSoft:rgba(0,102,214,.11);
  --accentGlow:rgba(0,102,214,.28);
  --green:#0A8754;
  --greenSoft:rgba(10,135,84,.11);
  --amber:#C26B00;
  --amberSoft:rgba(194,107,0,.11);
  --red:#D92D20;
  --glow:rgba(0,102,214,.16);
  --chargeGlow:rgba(10,135,84,.18);
  --ringTrack:rgba(15,23,42,.08);
  --navBg:rgba(238,242,247,.78);
  --dockBg:rgba(255,255,255,.82);
  --dockPill:rgba(0,102,214,.11);
  --sheetBg:rgba(250,252,255,.96);
  --sheetScrim:rgba(15,23,42,.38);
  --pbarThumb:#FFFFFF;
  --shadow:0 1px 0 var(--cardHighlight) inset,0 8px 28px rgba(15,23,42,.07);
  --dockShadow:0 1px 0 rgba(255,255,255,.95) inset,0 14px 36px rgba(15,23,42,.14);
}
body:has(#x5-live-root[data-theme=light]){background:#EEF2F7!important;color-scheme:light;overscroll-behavior-y:contain}
body:has(#x5-live-root[data-theme=dark]){background:#05070B!important;color-scheme:dark;overscroll-behavior-y:contain}
body:has(#x5-live-root),body:has(#x5-live-root) main{overflow-x:clip!important}
#x5-live-root{
  background-color:var(--bg);
  background-image:var(--bgWash);
  background-repeat:no-repeat;
  color:var(--text);
  min-height:100dvh;
  font-family:-apple-system,BlinkMacSystemFont,"SF Pro Display","SF Pro Text",system-ui,sans-serif;
  font-variant-numeric:tabular-nums;
  font-feature-settings:"tnum" 1;
  -webkit-font-smoothing:antialiased;
  -webkit-tap-highlight-color:transparent;
}
#x5-live-root button,#x5-live-root a{touch-action:manipulation}
#x5-live-root button:focus-visible,#x5-live-root a:focus-visible,#x5-live-root input:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
#x5-live-root .x5-topbar{
  position:sticky;top:0;z-index:30;
  background:var(--navBg);
  backdrop-filter:saturate(180%) blur(22px);
  -webkit-backdrop-filter:saturate(180%) blur(22px);
  border-bottom:1px solid var(--line);
}
#x5-live-root .card{
  background:var(--card);
  backdrop-filter:saturate(180%) blur(22px);
  -webkit-backdrop-filter:saturate(180%) blur(22px);
  border:1px solid var(--line);
  border-radius:24px;
  box-shadow:var(--shadow);
}
#x5-live-root .x5-dock{
  background:var(--dockBg);
  backdrop-filter:saturate(200%) blur(28px);
  -webkit-backdrop-filter:saturate(200%) blur(28px);
  border:1px solid var(--line);
  border-radius:28px;
  box-shadow:var(--dockShadow);
}
#x5-live-root .x5-dock-pill{
  background:var(--dockPill);
  border:1px solid var(--line);
}
#x5-live-root .x5-sheet{
  background:var(--sheetBg);
  backdrop-filter:saturate(180%) blur(28px);
  -webkit-backdrop-filter:saturate(180%) blur(28px);
  border-top:1px solid var(--line);
  border-left:1px solid var(--line);
  border-right:1px solid var(--line);
  border-radius:28px 28px 0 0;
  box-shadow:0 -12px 44px rgba(0,0,0,.35);
}
#x5-live-root .x5-sheet--center{
  border-radius:24px;
  border-bottom:1px solid var(--line);
  box-shadow:0 24px 70px rgba(0,0,0,.45);
}
#x5-live-root .x5-grabber{width:38px;height:4.5px;border-radius:99px;background:var(--muted);opacity:.38}
#x5-live-root .x5-pbar{
  display:grid;grid-template-columns:repeat(5,1fr);gap:3px;padding:4px;
  border-radius:14px;background:var(--card);border:1px solid var(--line);
  backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);
}
#x5-live-root .x5-pbar-thumb{
  background:var(--pbarThumb);
  box-shadow:0 1px 4px rgba(0,0,0,.14),0 1px 0 var(--cardHighlight) inset;
}
#x5-live-root .muted{color:var(--muted)}
#x5-live-root .row{border-top:1px solid var(--line)}
#x5-live-root .tap-row{transition:background .15s ease,transform .12s ease}
#x5-live-root .tap-row:active{background:var(--card2);transform:scale(.992)}
#x5-live-root .chip{
  display:inline-flex;align-items:center;gap:6px;padding:6px 11px;border-radius:999px;
  background:var(--card2);border:1px solid var(--line);font-size:12.5px;font-weight:600;
  color:var(--text);white-space:nowrap;
}
#x5-live-root .stat-pill{
  background:var(--card);
  backdrop-filter:saturate(160%) blur(18px);
  -webkit-backdrop-filter:saturate(160%) blur(18px);
  border:1px solid var(--line);
  border-radius:18px;
  padding:11px 12px;
  box-shadow:var(--shadow);
}
#x5-live-root .btn{
  display:inline-flex;align-items:center;justify-content:center;gap:6px;height:42px;
  border-radius:14px;font-weight:600;font-size:14px;border:1px solid var(--line);
  background:var(--card2);color:var(--text);transition:transform .12s ease,opacity .15s ease;
}
#x5-live-root .btn:active{transform:scale(.97)}
#x5-live-root .btn-primary{background:var(--accent);color:#fff;border-color:transparent;box-shadow:0 4px 16px var(--accentGlow)}
#x5-live-root .icon-btn{
  width:36px;height:36px;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;
  background:var(--card2);border:1px solid var(--line);color:var(--text);transition:transform .12s ease,background .15s ease;
}
#x5-live-root .icon-btn:active{transform:scale(.92)}
#x5-live-root .dtile{background:var(--card2);border:1px solid var(--line);border-radius:14px;padding:9px 8px}
#x5-live-root .bar{height:6px;border-radius:999px;background:var(--card2);overflow:hidden;position:relative}
#x5-live-root .bar>i{display:block;height:100%;border-radius:999px;transition:width .6s cubic-bezier(.22,1,.36,1)}
#x5-live-root .label{font-size:12px;font-weight:600;color:var(--muted)}
#x5-live-root .x5-live-dot{width:7px;height:7px;border-radius:99px;display:inline-block;position:relative}
#x5-live-root .x5-live-dot[data-pulse=true]::after{
  content:"";position:absolute;inset:-4px;border-radius:99px;background:currentColor;opacity:.35;
  animation:x5Pulse 2.2s ease-out infinite;
}
#x5-live-root .x5-charge-bar{position:relative;overflow:hidden}
#x5-live-root .x5-charge-bar::after{
  content:"";position:absolute;inset:0;
  background:linear-gradient(90deg,transparent 0%,rgba(255,255,255,.45) 50%,transparent 100%);
  transform:translateX(-100%);
  animation:x5Shimmer 2.2s ease-in-out infinite;
}
@keyframes x5Pulse{0%{transform:scale(.75);opacity:.55}75%{transform:scale(2.1);opacity:0}100%{transform:scale(2.1);opacity:0}}
@keyframes x5Shimmer{0%{transform:translateX(-100%)}100%{transform:translateX(150%)}}
#x5-live-root .x5-main-pad{padding-bottom:calc(96px + env(safe-area-inset-bottom))}
#x5-live-root .x5-sidebar{
  background:var(--dockBg);
  backdrop-filter:saturate(190%) blur(26px);
  -webkit-backdrop-filter:saturate(190%) blur(26px);
  border-right:1px solid var(--line);
}
#x5-live-root .x5-row-active{
  background:var(--accentSoft);
  box-shadow:inset 3px 0 0 var(--accent);
}
@media (hover:hover){
  #x5-live-root .tap-row:hover{background:var(--card2)}
  #x5-live-root .tap-row.x5-row-active:hover{background:var(--accentSoft)}
  #x5-live-root .x5-nav-item:hover{background:var(--card2);color:var(--text)}
  #x5-live-root .btn:hover{opacity:.92}
  #x5-live-root .icon-btn:hover{background:var(--cardHighlight)}
}
@media (min-width:1024px){
  #x5-live-root{
    --bgWash:radial-gradient(68% 520px at 56% -60px,rgba(43,132,255,.16),rgba(48,209,88,.04) 48%,transparent 78%);
  }
  #x5-live-root[data-theme=light]{
    --bgWash:radial-gradient(68% 520px at 56% -60px,rgba(0,102,214,.095),rgba(10,135,84,.035) 48%,transparent 78%);
  }
  #x5-live-root .x5-main-pad{padding-bottom:44px}
  #x5-live-root .x5-dtile-lg{background:var(--card2);border:1px solid var(--line);border-radius:14px;padding:10px 8px}
  #x5-live-root .x5-desktop-stage{
    background:var(--card);
    backdrop-filter:saturate(180%) blur(22px);
    -webkit-backdrop-filter:saturate(180%) blur(22px);
    border:1px solid var(--line);
    border-radius:26px;
    box-shadow:var(--shadow);
    padding:20px 24px 16px;
  }
  #x5-live-root .x5-stare-grid{
    display:grid;
    grid-template-columns:repeat(12,minmax(0,1fr));
    gap:18px;
    align-items:stretch;
  }
  #x5-live-root .x5-stare-alerts{grid-column:1 / -1;order:0}
  #x5-live-root .x5-stare-hero{grid-column:1 / span 7;grid-row:span 2;order:1}
  #x5-live-root .x5-stare-energy{grid-column:8 / span 5;order:2}
  #x5-live-root .x5-stare-battery{grid-column:8 / span 5;order:3}
  #x5-live-root .x5-stare-quick{grid-column:1 / -1;order:4}
  #x5-live-root .x5-stare-tyres{grid-column:1 / span 5;order:5}
  #x5-live-root .x5-stare-map{grid-column:6 / span 7;order:6}
}
@media (prefers-reduced-motion:reduce){
  #x5-live-root .x5-live-dot::after,#x5-live-root .x5-charge-bar::after{animation:none!important}
  #x5-live-root .bar>i{transition:none!important}
}

/* ================= MY BMW PAD (NEUE KLASSE / iPAD) FULL DESIGN SYSTEM ================= */
#x5-live-root[data-ui="bmw-pad"]{
  --bg:#06080E;
  --bgWash:
    radial-gradient(88% 520px at 50% -40px,rgba(28,105,212,.25),rgba(0,160,227,.07) 42%,transparent 72%),
    radial-gradient(rgba(255,255,255,.034) 1px,transparent 1px);
  --bgSize:100% 100%,28px 28px;
  --card:linear-gradient(180deg,rgba(20,26,39,.94) 0%,rgba(12,16,25,.96) 100%);
  --cardSolid:#101521;
  --card2:rgba(255,255,255,.044);
  --cardHighlight:rgba(255,255,255,.12);
  --line:rgba(255,255,255,.10);
  --text:#F4F7FC;
  --muted:#8B97AD;
  --accent:#1C69D4;
  --accentBright:#38BDF8;
  --accentSoft:rgba(28,105,212,.20);
  --accentGlow:rgba(0,160,227,.48);
  --green:#22C55E;
  --greenSoft:rgba(34,197,94,.16);
  --amber:#F59E0B;
  --amberSoft:rgba(245,158,11,.16);
  --red:#EF4444;
  --ringTrack:rgba(255,255,255,.09);
  --navBg:rgba(6,8,14,.86);
  --dockBg:rgba(13,17,27,.94);
  --padNavActiveText:#FFFFFF;
  --padNavPill:linear-gradient(135deg,#1C69D4 0%,#00A0E3 100%);
  --pbarThumb:linear-gradient(135deg,#1C69D4 0%,#00A0E3 100%);
  --pbarActiveText:#FFFFFF;
  --sheetBg:linear-gradient(180deg,#131926 0%,#0B0F18 100%);
  --shadow:0 1px 0 rgba(255,255,255,.10) inset,0 18px 42px rgba(0,0,0,.56);
  --dockShadow:0 1px 0 rgba(255,255,255,.13) inset,0 20px 50px rgba(0,0,0,.72);
}
#x5-live-root[data-ui="bmw-pad"][data-theme="light"]{
  --bg:#EEF1F7;
  --bgWash:
    radial-gradient(88% 440px at 50% -36px,rgba(28,105,212,.11),rgba(0,160,227,.04) 44%,transparent 74%),
    radial-gradient(rgba(15,23,42,.04) 1px,transparent 1px);
  --bgSize:100% 100%,28px 28px;
  --card:linear-gradient(180deg,#FFFFFF 0%,#F9FBFF 100%);
  --cardSolid:#FFFFFF;
  --card2:#F1F4FA;
  --cardHighlight:rgba(255,255,255,1);
  --line:rgba(15,23,42,.095);
  --text:#0C111B;
  --muted:#566276;
  --accent:#1C69D4;
  --accentBright:#1C69D4;
  --accentSoft:rgba(28,105,212,.11);
  --accentGlow:rgba(28,105,212,.28);
  --green:#15803D;
  --greenSoft:rgba(21,128,61,.11);
  --amber:#B45309;
  --amberSoft:rgba(180,83,9,.11);
  --red:#DC2626;
  --ringTrack:rgba(15,23,42,.085);
  --navBg:rgba(238,241,247,.88);
  --dockBg:rgba(255,255,255,.95);
  --padNavActiveText:#FFFFFF;
  --padNavPill:linear-gradient(135deg,#1C69D4 0%,#0B56BF 100%);
  --pbarThumb:linear-gradient(135deg,#1C69D4 0%,#0B56BF 100%);
  --pbarActiveText:#FFFFFF;
  --sheetBg:linear-gradient(180deg,#FFFFFF 0%,#F6F8FC 100%);
  --shadow:0 1px 0 #FFFFFF inset,0 2px 6px rgba(15,23,42,.04),0 14px 32px rgba(15,23,42,.07);
  --dockShadow:0 1px 0 rgba(255,255,255,.98) inset,0 16px 38px rgba(15,23,42,.14);
}
#x5-live-root[data-ui="bmw-pad"]{
  background-repeat:no-repeat,repeat;
  background-size:var(--bgSize);
}
body:has(#x5-live-root[data-ui="bmw-pad"][data-theme="dark"]){background:#06080E!important}
body:has(#x5-live-root[data-ui="bmw-pad"][data-theme="light"]){background:#EEF1F7!important}
#x5-live-root[data-ui="bmw-pad"] .x5-pad-topbar{
  background:var(--navBg);
  backdrop-filter:saturate(180%) blur(24px);
  -webkit-backdrop-filter:saturate(180%) blur(24px);
  border-bottom:1px solid var(--line);
}
#x5-live-root[data-ui="bmw-pad"] .x5-pad-navrail{
  background:var(--card2);
  border:1px solid var(--line);
  box-shadow:inset 0 1px 0 var(--cardHighlight);
}
#x5-live-root[data-ui="bmw-pad"] .x5-pad-navpill{
  background:var(--padNavPill);
  box-shadow:0 4px 16px var(--accentGlow);
}
#x5-live-root[data-ui="bmw-pad"] .x5-pad-dock{
  background:var(--dockBg);
  backdrop-filter:saturate(190%) blur(24px);
  -webkit-backdrop-filter:saturate(190%) blur(24px);
  border:1px solid var(--line);
  border-radius:18px;
  box-shadow:var(--dockShadow);
}
#x5-live-root[data-ui="bmw-pad"] .card{
  background:var(--card);
  border-radius:16px;
  backdrop-filter:none;
  -webkit-backdrop-filter:none;
  position:relative;
  transition:border-color .22s ease,box-shadow .22s ease,transform .22s cubic-bezier(.22,1,.36,1);
}
#x5-live-root[data-ui="bmw-pad"] .stat-pill{
  background:var(--card);
  border-radius:14px;
  backdrop-filter:none;
  -webkit-backdrop-filter:none;
  position:relative;
  overflow:hidden;
  padding:12px 14px 12px 16px;
  transition:border-color .2s ease,transform .2s cubic-bezier(.22,1,.36,1),box-shadow .2s ease;
}
#x5-live-root[data-ui="bmw-pad"] .stat-pill::before{
  content:"";
  position:absolute;
  left:0;top:10px;bottom:10px;width:3px;
  border-radius:0 4px 4px 0;
  background:var(--pillTone,var(--accent));
  opacity:.9;
}
#x5-live-root[data-ui="bmw-pad"] .dtile,
#x5-live-root[data-ui="bmw-pad"] .x5-dtile-lg{
  background:var(--card2);
  border:1px solid var(--line);
  border-radius:12px;
  box-shadow:inset 0 1px 0 var(--cardHighlight);
}
#x5-live-root[data-ui="bmw-pad"] .btn{
  border-radius:12px;
  letter-spacing:.005em;
  transition:transform .14s cubic-bezier(.22,1,.36,1),box-shadow .2s ease,border-color .2s ease;
}
#x5-live-root[data-ui="bmw-pad"] .btn-primary{
  background:var(--padNavPill);
  box-shadow:0 6px 20px var(--accentGlow);
}
#x5-live-root[data-ui="bmw-pad"] .chip{border-radius:10px}
#x5-live-root[data-ui="bmw-pad"] .x5-pbar{
  border-radius:12px;
  background:var(--card);
}
#x5-live-root[data-ui="bmw-pad"] .x5-pbar [aria-selected="true"]{color:var(--pbarActiveText)!important}
#x5-live-root[data-ui="bmw-pad"] .x5-sheet{
  background:var(--sheetBg);
  border-radius:20px;
  overflow:hidden;
}
#x5-live-root[data-ui="bmw-pad"] .x5-sheet::before{
  content:"";
  display:block;
  height:3px;
  width:100%;
  flex-shrink:0;
  background:linear-gradient(90deg,#00A0E3 0%,#00A0E3 33.3%,#1C69D4 33.3%,#1C69D4 66.6%,#E2231A 66.6%,#E2231A 100%);
}
#x5-live-root[data-ui="bmw-pad"] .x5-row-active{
  background:var(--accentSoft);
  box-shadow:none;
  position:relative;
}
#x5-live-root[data-ui="bmw-pad"] .x5-row-active::before{
  content:"";
  position:absolute;
  left:0;top:6px;bottom:6px;width:3.5px;
  border-radius:0 4px 4px 0;
  background:linear-gradient(180deg,#00A0E3 0%,#1C69D4 50%,#E2231A 100%);
}
#x5-live-root[data-ui="bmw-pad"] .bar{height:7px}
#x5-live-root[data-ui="bmw-pad"] .x5-desktop-stage{
  background:var(--card);
  border:1px solid var(--line);
  border-radius:18px;
  box-shadow:var(--shadow);
  padding:18px 20px 16px;
  position:relative;
  overflow:hidden;
}
#x5-live-root[data-ui="bmw-pad"] .x5-desktop-stage::before{
  content:"";
  position:absolute;
  top:0;left:0;right:0;height:2px;
  background:linear-gradient(90deg,transparent 0%,rgba(0,160,227,.55) 28%,rgba(28,105,212,.8) 50%,rgba(226,35,26,.45) 72%,transparent 100%);
  pointer-events:none;
}
#x5-live-root[data-ui="bmw-pad"] .x5-pad-stage-strip{
  background:var(--card2);
  border:1px solid var(--line);
  border-radius:12px;
  box-shadow:inset 0 1px 0 var(--cardHighlight);
}
#x5-live-root[data-ui="bmw-pad"] h1{
  letter-spacing:-0.035em;
  font-weight:800;
}
@media (hover:hover){
  #x5-live-root[data-ui="bmw-pad"] .stat-pill:hover{
    transform:translateY(-2px);
    border-color:rgba(0,160,227,.45);
    box-shadow:0 10px 26px rgba(28,105,212,.16);
  }
  #x5-live-root[data-ui="bmw-pad"] .card:hover{
    border-color:rgba(0,160,227,.30);
  }
  #x5-live-root[data-ui="bmw-pad"] .btn-primary:hover{
    transform:translateY(-1px);
    box-shadow:0 8px 24px var(--accentGlow);
  }
}
@media (min-width:768px){
  #x5-live-root[data-ui="bmw-pad"] .x5-main-pad{padding-bottom:44px}
  #x5-live-root[data-ui="bmw-pad"] .x5-stare-grid{
    display:grid;
    grid-template-columns:repeat(12,minmax(0,1fr));
    gap:16px;
    align-items:stretch;
  }
  #x5-live-root[data-ui="bmw-pad"] .x5-stare-alerts{grid-column:1 / -1;order:0}
  #x5-live-root[data-ui="bmw-pad"] .x5-stare-hero{grid-column:1 / span 7;grid-row:span 2;order:1}
  #x5-live-root[data-ui="bmw-pad"] .x5-stare-energy{grid-column:8 / span 5;order:2}
  #x5-live-root[data-ui="bmw-pad"] .x5-stare-battery{grid-column:8 / span 5;order:3}
  #x5-live-root[data-ui="bmw-pad"] .x5-stare-quick{grid-column:1 / -1;order:4}
  #x5-live-root[data-ui="bmw-pad"] .x5-stare-tyres{grid-column:1 / span 5;order:5}
  #x5-live-root[data-ui="bmw-pad"] .x5-stare-map{grid-column:6 / span 7;order:6}
}
@media (min-width:1024px){
  #x5-live-root[data-ui="bmw-pad"] .x5-stare-grid{gap:18px}
  #x5-live-root[data-ui="bmw-pad"] .x5-desktop-stage{padding:22px 26px 18px}
}
`;

// ---------------------------------------------------------------------------
// Presiune roți: compactă, văzută de sus
// ---------------------------------------------------------------------------
function TyreCard({ t, at }: { t: LiveData["tyresBar"]; at: string | null }) {
  const lang = useLang();
  const tr = LIVE_DICT[lang];
  if (!t) return null;
  const vals = [t.fl, t.fr, t.rl, t.rr];
  const min = Math.min(...vals);
  const low = min < 2.0;
  const uneven = Math.abs(t.fl - t.fr) > 0.3 || Math.abs(t.rl - t.rr) > 0.3;
  const ok = !low && !uneven;
  const Pill = ({ v, tag, side }: { v: number; tag: string; side: "left" | "right" }) => {
    const isLow = v < 2.0;
    return (
      <div
        className={`flex items-baseline gap-1.5 px-2.5 py-1.5 lg:px-3.5 lg:py-3 rounded-xl ${side === "left" ? "justify-end" : "justify-start"}`}
        style={{ background: "var(--card2)" }}
      >
        {side === "left" && <span className="muted" style={{ fontSize: 10.5, fontWeight: 600 }}>{tag}</span>}
        <span className="text-[16px] lg:text-[20px]" style={{ fontWeight: 800, color: isLow ? "var(--red)" : "var(--text)", lineHeight: 1 }}>
          {fmtNumL(lang, v, 1)}
        </span>
        <span className="muted" style={{ fontSize: 10.5 }}>{tr.bar}</span>
        {side === "right" && <span className="muted" style={{ fontSize: 10.5, fontWeight: 600 }}>{tag}</span>}
      </div>
    );
  };
  return (
    <div className="card px-3.5 py-3 lg:p-5 h-full flex flex-col justify-between">
      <div className="flex items-center justify-between gap-2 mb-2 lg:mb-4">
        <div className="flex items-center gap-1.5 text-sm font-semibold min-w-0">
          <Gauge className="w-4 h-4 shrink-0" style={{ color: "var(--accent)" }} />
          <span>{tr.tyrePressure}</span>
          {at && <span className="muted font-normal truncate" style={{ fontSize: 11.5 }}>· {agoL(lang, at)}</span>}
        </div>
        <span
          className="chip shrink-0"
          style={{
            padding: "3px 8px",
            fontSize: 11.5,
            background: ok ? "var(--greenSoft)" : "var(--amberSoft)",
            color: ok ? "var(--green)" : "var(--amber)",
            borderColor: "transparent",
          }}
        >
          {ok ? tr.tyreOk : low ? tr.tyreLow : tr.tyreUneven}
        </span>
      </div>
      <div className="grid items-center my-auto grid-cols-[1fr_44px_1fr] lg:grid-cols-[1fr_76px_1fr] gap-2.5 lg:gap-4">
        <div className="flex flex-col justify-between gap-1.5 lg:gap-4">
          <Pill v={t.fl} tag={tr.wheels.fl} side="left" />
          <Pill v={t.rl} tag={tr.wheels.rl} side="left" />
        </div>
        <svg viewBox="0 0 44 74" aria-hidden className="mx-auto w-[44px] h-[74px] lg:w-[70px] lg:h-[118px]">
          <rect x="7" y="3" width="30" height="68" rx="11" fill="var(--card2)" stroke="var(--muted)" strokeOpacity=".45" />
          <rect x="11" y="16" width="22" height="12" rx="3.5" fill="var(--muted)" fillOpacity=".24" />
          <rect x="11" y="48" width="22" height="10" rx="3.5" fill="var(--muted)" fillOpacity=".24" />
          {[
            [2, 11, t.fl], [36, 11, t.fr], [2, 50, t.rl], [36, 50, t.rr],
          ].map(([x, y, v], i) => (
            <rect key={i} x={x as number} y={y as number} width="6" height="13" rx="2.5" fill={(v as number) < 2.0 ? "var(--red)" : "var(--green)"} />
          ))}
        </svg>
        <div className="flex flex-col justify-between gap-1.5 lg:gap-4">
          <Pill v={t.fr} tag={tr.wheels.fr} side="right" />
          <Pill v={t.rr} tag={tr.wheels.rr} side="right" />
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Harta (Google Maps încorporat, fără cheie)
// ---------------------------------------------------------------------------
function MapCard({
  p,
  radarCount,
  onOpenRadar,
}: {
  p: LiveData["position"];
  radarCount?: number;
  onOpenRadar?: () => void;
}) {
  const lang = useLang();
  const tr = LIVE_DICT[lang];
  if (!p) {
    return (
      <div className="card p-4">
        <div className="flex items-center gap-2 font-semibold mb-1"><MapPin className="w-4 h-4" style={{ color: "var(--accent)" }} />{tr.whereIsCar}</div>
        <div className="muted text-sm">{tr.noPositionYet}</div>
      </div>
    );
  }
  const ll = `${p.latitude},${p.longitude}`;
  const src = `https://www.google.com/maps/embed?origin=mfe&pb=!1m3!2m1!1s${ll}!6i16!3m1!1s${lang}!5m1!1s${lang}`;
  return (
    <div className="card overflow-hidden h-full flex flex-col">
      <div className="relative h-[220px] lg:h-[268px] shrink-0">
        <iframe
          title={tr.mapTitle}
          src={src}
          referrerPolicy="no-referrer-when-downgrade"
          style={{ border: 0, width: "100%", height: "100%", display: "block" }}
        />
      </div>
      <div className="p-4 flex-1 flex flex-col justify-between">
        <div className="flex items-start gap-2">
          <MapPin className="w-4 h-4 mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />
          <div className="min-w-0">
            <div className="font-semibold leading-snug">{p.address || `${p.latitude.toFixed(5)}, ${p.longitude.toFixed(5)}`}</div>
            <div className="muted" style={{ fontSize: 12.5 }}>{tr.positionAt} {fmtTimeL(lang, p.at)} · {agoL(lang, p.at)}</div>
          </div>
        </div>
        <div className="mt-3 flex flex-col lg:flex-row gap-2">
          <div className="grid grid-cols-2 gap-2 lg:flex lg:gap-2">
            <a className="btn btn-primary lg:px-3.5" href={`https://maps.apple.com/?ll=${ll}&q=BMW%20X5`} target="_blank" rel="noreferrer">
              <Navigation className="w-4 h-4" />Apple Maps
            </a>
            <a className="btn lg:px-3.5" href={`https://www.google.com/maps/search/?api=1&query=${ll}`} target="_blank" rel="noreferrer">
              <MapPin className="w-4 h-4" />Google Maps
            </a>
          </div>
          {onOpenRadar && (
            <button
              type="button"
              onClick={onOpenRadar}
              className="btn w-full lg:w-auto lg:flex-1 lg:px-3.5 cursor-pointer"
              style={{ background: "var(--accentSoft)", color: "var(--accent)", borderColor: "transparent" }}
            >
              <Radar className="w-4 h-4 shrink-0" />
              <span className="truncate">{tr.radarMapBtn} {radarCount ? `(${radarCount} MD/RO/BG/GR)` : ""}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Service & Revizii (calcul dinamic după data efectuării, km parcurși și timp)
// ---------------------------------------------------------------------------
function ServicePlanCard({
  items,
  odometerKm,
  onSaved,
}: {
  items: ServicePlanComputed[];
  odometerKm: number | null;
  onSaved: () => Promise<void>;
}) {
  const lang = useLang();
  const tr = LIVE_DICT[lang];
  const [editId, setEditId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);

  const [fName, setFName] = useState("");
  const [fDate, setFDate] = useState("");
  const [fDoneKm, setFDoneKm] = useState("");
  const [fIntKm, setFIntKm] = useState("");
  const [fIntMonths, setFIntMonths] = useState("");

  const openEdit = (it: ServicePlanComputed) => {
    if (editId === it.id) {
      setEditId(null);
      return;
    }
    setAdding(false);
    setEditId(it.id);
    setFName(it.name);
    setFDate(it.doneDate || "");
    setFDoneKm(it.doneKm != null ? String(it.doneKm) : "");
    setFIntKm(it.intervalKm != null ? String(it.intervalKm) : "");
    setFIntMonths(it.intervalMonths != null ? String(it.intervalMonths) : "");
  };

  const openAdd = () => {
    setEditId(null);
    setAdding((v) => !v);
    setFName("");
    setFDate(new Date().toISOString().slice(0, 10));
    setFDoneKm(odometerKm != null ? String(odometerKm) : "");
    setFIntKm("10000");
    setFIntMonths("12");
  };

  const saveEdit = async (id?: string) => {
    setBusy(true);
    try {
      const payload: any = {
        name: fName.trim(),
        doneDate: fDate || null,
        doneKm: fDoneKm !== "" ? Number(fDoneKm) : null,
        intervalKm: fIntKm !== "" ? Number(fIntKm) : null,
        intervalMonths: fIntMonths !== "" ? Number(fIntMonths) : null,
      };
      if (id) payload.id = id;
      const r = await fetch("/api/service-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (r.ok) {
        setEditId(null);
        setAdding(false);
        await onSaved();
      }
    } catch {}
    setBusy(false);
  };

  const markDoneToday = async (it: ServicePlanComputed) => {
    setBusy(true);
    try {
      const todayIso = new Date().toLocaleDateString("en-CA", { timeZone: TZ });
      await fetch("/api/service-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: it.id,
          doneDate: todayIso,
          doneKm: it.intervalKm != null && odometerKm != null ? odometerKm : it.doneKm,
        }),
      });
      setEditId(null);
      await onSaved();
    } catch {}
    setBusy(false);
  };

  const removeItem = async (id: string) => {
    setBusy(true);
    try {
      await fetch(`/api/service-plan?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      setEditId(null);
      await onSaved();
    } catch {}
    setBusy(false);
  };

  const inputStyle: React.CSSProperties = {
    width: "100%",
    padding: "6px 9px",
    borderRadius: 9,
    border: "1px solid var(--line)",
    background: "var(--card)",
    color: "var(--text)",
    fontSize: 13,
  };

  return (
    <div className="card overflow-hidden h-full flex flex-col">
      <div className="px-4 py-3 flex items-center justify-between gap-2">
        <div className="font-semibold flex items-center gap-2">
          <Wrench className="w-4 h-4" style={{ color: "var(--accent)" }} />
          {tr.serviceAndChecks}
        </div>
        <button
          type="button"
          className="chip"
          onClick={openAdd}
          style={{
            background: "var(--accentSoft)",
            color: "var(--accent)",
            borderColor: "transparent",
            cursor: "pointer",
          }}
        >
          <Plus className="w-3.5 h-3.5" />
          {tr.add}
        </button>
      </div>

      {adding && (
        <div className="row px-4 py-3 space-y-2" style={{ background: "var(--card2)" }}>
          <input
            type="text"
            placeholder={tr.serviceNamePlaceholder}
            value={fName}
            onChange={(e) => setFName(e.target.value)}
            style={inputStyle}
          />
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[11px] muted">
              {tr.doneDate}
              <input type="date" value={fDate} onChange={(e) => setFDate(e.target.value)} style={inputStyle} />
            </label>
            <label className="text-[11px] muted">
              {tr.doneKm}
              <input type="number" placeholder="75500" value={fDoneKm} onChange={(e) => setFDoneKm(e.target.value)} style={inputStyle} />
            </label>
            <label className="text-[11px] muted">
              {tr.intervalKm}
              <input type="number" placeholder={tr.optional} value={fIntKm} onChange={(e) => setFIntKm(e.target.value)} style={inputStyle} />
            </label>
            <label className="text-[11px] muted">
              {tr.intervalMonths}
              <input type="number" placeholder="12" value={fIntMonths} onChange={(e) => setFIntMonths(e.target.value)} style={inputStyle} />
            </label>
          </div>
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              disabled={busy || !fName.trim()}
              onClick={() => saveEdit()}
              className="btn btn-primary flex-1"
              style={{ height: 36, fontSize: 13 }}
            >
              {tr.save}
            </button>
            <button
              type="button"
              onClick={() => setAdding(false)}
              className="btn px-4"
              style={{ height: 36, fontSize: 13 }}
            >
              {tr.cancel}
            </button>
          </div>
        </div>
      )}

      {items.length === 0 && (
        <div className="row px-4 py-3 muted text-sm">{tr.noServiceConfigured}</div>
      )}

      {items.map((s) => {
        const isOpen = editId === s.id;
        const barColor =
          s.status === "due"
            ? "var(--red)"
            : s.status === "soon"
            ? "var(--amber)"
            : "var(--green)";
        const chipBg =
          s.status === "due"
            ? "rgba(248,113,113,.15)"
            : s.status === "soon"
            ? "var(--amberSoft)"
            : "var(--greenSoft)";
        const chipLabel =
          s.status === "due" ? tr.statusDue : s.status === "soon" ? tr.statusSoon : tr.statusOk;

        const dueParts: string[] = [];
        if (s.dueDateShort && s.remainingDays != null && s.remainingTimeLabel) {
          dueParts.push(
            s.remainingDays <= 0
              ? `${tr.overdueBy} ${s.remainingTimeLabel} (${s.dueDateShort})`
              : `${tr.untilDate} ${s.dueDateShort} (${s.remainingTimeLabel})`
          );
        }
        if (s.remainingKm != null) {
          dueParts.push(
            s.remainingKm <= 0
              ? `${tr.overdueBy} ${fmtNumL(lang, Math.abs(s.remainingKm))} ${tr.km}`
              : `${tr.remainingKmPrefix} ${fmtNumL(lang, s.remainingKm)} ${tr.km}`
          );
        }

        const doneParts: string[] = [];
        if (s.doneDate) {
          doneParts.push(
            `${tr.doneOn} ${fmtDateL(s.doneDate)}${s.elapsedLabel ? ` (${s.elapsedDays === 0 ? tr.todayLower : s.elapsedLabel})` : ""}`
          );
        }
        if (s.drivenKm != null && s.doneKm != null) {
          doneParts.push(`${tr.drivenPrefix} ${fmtNumL(lang, s.drivenKm)} ${tr.km} ${tr.fromKm} ${fmtNumL(lang, s.doneKm)}`);
        }

        return (
          <div key={s.id} className="row">
            <button
              type="button"
              onClick={() => openEdit(s)}
              className="w-full text-left px-4 py-2.5 space-y-1"
              style={{ background: isOpen ? "var(--card2)" : "transparent" }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-semibold truncate">{s.name}</div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className="chip"
                    style={{
                      padding: "2px 8px",
                      fontSize: 11,
                      background: chipBg,
                      color: barColor,
                      borderColor: "transparent",
                    }}
                  >
                    {chipLabel}
                  </span>
                  {isOpen ? (
                    <ChevronUp className="w-3.5 h-3.5 muted" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 muted" />
                  )}
                </div>
              </div>

              {dueParts.length > 0 && (
                <div
                  style={{
                    fontSize: 12.5,
                    fontWeight: 500,
                    color: s.status === "due" ? "var(--red)" : "var(--text)",
                  }}
                >
                  {dueParts.join(" · ")}
                </div>
              )}

              {doneParts.length > 0 && (
                <div className="muted" style={{ fontSize: 11.5 }}>
                  {doneParts.join(" · ")}
                </div>
              )}

              <div className="bar mt-1" style={{ height: 4 }}>
                <i
                  style={{
                    width: `${Math.max(2, Math.min(100, s.progressPct))}%`,
                    background: barColor,
                  }}
                />
              </div>
            </button>

            {isOpen && (
              <div className="px-4 pb-3 pt-1.5 space-y-2" style={{ background: "var(--card2)" }}>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[11px] muted">
                    {tr.doneDate}
                    <input type="date" value={fDate} onChange={(e) => setFDate(e.target.value)} style={inputStyle} />
                  </label>
                  <label className="text-[11px] muted">
                    {tr.doneKm}
                    <input type="number" value={fDoneKm} onChange={(e) => setFDoneKm(e.target.value)} style={inputStyle} />
                  </label>
                  <label className="text-[11px] muted">
                    {tr.intervalKm}
                    <input type="number" placeholder={tr.noKmLimit} value={fIntKm} onChange={(e) => setFIntKm(e.target.value)} style={inputStyle} />
                  </label>
                  <label className="text-[11px] muted">
                    {tr.intervalMonths}
                    <input type="number" placeholder={tr.noMonthLimit} value={fIntMonths} onChange={(e) => setFIntMonths(e.target.value)} style={inputStyle} />
                  </label>
                </div>

                {(s.cbsDueDate || s.cbsDue) && (
                  <div className="muted" style={{ fontSize: 11 }}>
                    {tr.cbsRef}:{" "}
                    {[s.cbsDueDate ? `${tr.untilDate} ${s.cbsDueDate}` : null, s.cbsDue]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                )}

                <div className="flex items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => saveEdit(s.id)}
                    className="btn btn-primary flex-1"
                    style={{ height: 34, fontSize: 12.5 }}
                  >
                    {tr.save}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => markDoneToday(s)}
                    className="btn px-3"
                    style={{ height: 34, fontSize: 12.5 }}
                    title={tr.doneTodayTitle}
                  >
                    {tr.doneToday}
                  </button>
                  {s.cbsId == null && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => removeItem(s.id)}
                      className="icon-btn"
                      style={{ width: 34, height: 34 }}
                      title={tr.delete}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Loguri mașină (MGU) — vizualizare + cerere la următorul ping
// ---------------------------------------------------------------------------
type CarLogMeta = {
  id: string;
  at: string;
  receivedAt: string;
  app: string | null;
  trigger: "manual" | "auto_error" | "auto_daily" | "remote_request" | "unknown";
  reason: string | null;
  lines: number;
  errors: number;
  warnings: number;
  bytes: number;
  truncated: boolean;
};

type CarCommands = {
  wantLogs: boolean;
  wantLogsRequestedAt: string | null;
  wantLogsLines: number;
  lastLogReceivedAt: string | null;
};

const TRIGGER_LABELS: Record<CarLogMeta["trigger"], { label: string; bg: string; color: string }> = {
  manual: { label: "Manual", bg: "var(--accentSoft)", color: "var(--accent)" },
  auto_error: { label: "Auto eroare", bg: "var(--amberSoft)", color: "var(--amber)" },
  auto_daily: { label: "Zilnic", bg: "var(--card2)", color: "var(--muted)" },
  remote_request: { label: "Cerut", bg: "var(--greenSoft)", color: "var(--green)" },
  unknown: { label: "Log", bg: "var(--card2)", color: "var(--muted)" },
};

function fmtBytes(b: number) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

type CarActivityItem = { at: string; kind: "media" | "media_err" | "press" | "tap" | "touchpad" | "look"; text: string; app: string | null };

const ACTIVITY_LABEL: Record<CarActivityItem["kind"], { label: string; color: string }> = {
  media: { label: "Media", color: "var(--accent)" },
  media_err: { label: "Media · eroare", color: "var(--red, #e5484d)" },
  press: { label: "Knob / touch", color: "var(--muted)" },
  tap: { label: "Atingere", color: "var(--muted)" },
  touchpad: { label: "Touchpad", color: "var(--amber)" },
  look: { label: "Aspect", color: "var(--muted)" },
};

/** Apăsări, butoane media, touchpad și aspect zi/noapte, din logurile trimise de BMW Live (cele mai noi sus). */
function CarActivityCard() {
  const lang = useLang();
  const tr = LIVE_DICT[lang];
  const [items, setItems] = useState<CarActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/car/activity?limit=40&_=${Date.now()}`, { cache: "no-store" });
      const j = await r.json();
      if (j && j.ok && Array.isArray(j.items)) setItems(j.items);
    } catch {}
    setLoading(false);
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load]);
  return (
    <div className="card overflow-hidden h-full flex flex-col">
      <div className="px-4 py-3 flex items-center justify-between gap-2 shrink-0">
        <div className="font-semibold flex items-center gap-2">
          <Hand className="w-4 h-4" style={{ color: "var(--accent)" }} />
          {tr.carActivity}
        </div>
        <button type="button" onClick={load} title={tr.refreshShort} className="chip"
          style={{ background: "var(--card2)", color: "var(--muted)", borderColor: "transparent", cursor: "pointer", padding: "6px 8px" }}>
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="lg:max-h-[380px] lg:overflow-y-auto flex-1">
        {loading && <div className="row px-4 py-3 muted text-sm">{tr.loading}</div>}
        {!loading && items.length === 0 && (
          <div className="row px-4 py-3 muted text-sm">{tr.noActivityYet}</div>
        )}
        {items.map((it, i) => {
          const k = ACTIVITY_LABEL[it.kind];
          return (
            <div key={it.at + i} className="row px-4 py-2 text-sm flex items-start gap-3">
              <span className="muted tabular-nums shrink-0" style={{ minWidth: 118 }}>{fmtDateTimeShortL(lang, it.at)}</span>
              <span className="shrink-0 font-medium" style={{ color: k.color, minWidth: 96 }}>{tr.activities[it.kind] || k.label}</span>
              <span className="break-all" style={{ color: it.kind === "media_err" ? k.color : undefined }}>{it.text}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function CarLogsCard() {
  const lang = useLang();
  const tr = LIVE_DICT[lang];
  const [logs, setLogs] = useState<CarLogMeta[]>([]);
  const [cmds, setCmds] = useState<CarCommands>({
    wantLogs: false,
    wantLogsRequestedAt: null,
    wantLogsLines: 500,
    lastLogReceivedAt: null,
  });
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyCmd, setBusyCmd] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "warn" | "error">("all");
  const [content, setContent] = useState<string>("");
  const [loadingContent, setLoadingContent] = useState(false);
  const [copied, setCopied] = useState(false);

  const loadList = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const r = await fetch(`/api/car/logs?_=${Date.now()}`, { cache: "no-store" });
      const j = await r.json();
      if (j.ok) {
        setLogs(Array.isArray(j.logs) ? j.logs : []);
        if (j.commands) setCmds(j.commands);
      }
    } catch {}
    setLoadingLogs(false);
    if (manual) setRefreshing(false);
  }, []);

  useEffect(() => {
    loadList();
  }, [loadList]);

  useEffect(() => {
    const ms = cmds.wantLogs ? 5000 : 20000;
    const t = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        loadList();
      }
    }, ms);
    const onVis = () => {
      if (document.visibilityState === "visible") loadList();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [cmds.wantLogs, loadList]);

  const loadContent = useCallback(async (id: string, f: "all" | "warn" | "error") => {
    setLoadingContent(true);
    try {
      const r = await fetch(`/api/car/logs?id=${encodeURIComponent(id)}&filter=${f}`, { cache: "no-store" });
      const j = await r.json();
      if (j.ok) setContent(typeof j.text === "string" ? j.text : "");
    } catch {}
    setLoadingContent(false);
  }, []);

  const toggleOpen = (id: string) => {
    if (openId === id) {
      setOpenId(null);
      setContent("");
      return;
    }
    setOpenId(id);
    setFilter("all");
    loadContent(id, "all");
  };

  const changeFilter = (f: "all" | "warn" | "error") => {
    setFilter(f);
    if (openId) loadContent(openId, f);
  };

  const toggleRequest = async () => {
    setBusyCmd(true);
    try {
      const r = await fetch("/api/car/logs/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cmds.wantLogs ? { action: "cancel" } : { action: "request", lines: 500 }),
      });
      const j = await r.json();
      if (j.ok && j.commands) setCmds(j.commands);
      await loadList();
    } catch {}
    setBusyCmd(false);
  };

  const removeLog = async (id: string) => {
    try {
      const r = await fetch(`/api/car/logs?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      const j = await r.json();
      if (j.ok) {
        if (openId === id) {
          setOpenId(null);
          setContent("");
        }
        setLogs(Array.isArray(j.logs) ? j.logs : []);
      }
    } catch {}
  };

  const copyContent = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  return (
    <div className="card overflow-hidden h-full flex flex-col">
      <div className="px-4 py-3 flex items-center justify-between gap-2 shrink-0">
        <div className="font-semibold flex items-center gap-2">
          <FileText className="w-4 h-4" style={{ color: "var(--accent)" }} />
          {tr.carLogs}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => loadList(true)}
            title={tr.refreshLogs}
            className="chip"
            style={{
              background: "var(--card2)",
              color: "var(--muted)",
              borderColor: "transparent",
              cursor: "pointer",
              padding: "6px 8px",
            }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
          </button>
          <button
            type="button"
            disabled={busyCmd}
            onClick={toggleRequest}
            className="chip"
            style={{
              background: cmds.wantLogs ? "var(--amberSoft)" : "var(--accentSoft)",
              color: cmds.wantLogs ? "var(--amber)" : "var(--accent)",
              borderColor: "transparent",
              cursor: "pointer",
            }}
          >
            {cmds.wantLogs ? (
              <>
                <X className="w-3.5 h-3.5" />
                {tr.waitPingCancel}
              </>
            ) : (
              <>
                <Send className="w-3.5 h-3.5" />
                {tr.requestLogs}
              </>
            )}
          </button>
        </div>
      </div>

      <div className="lg:max-h-[380px] lg:overflow-y-auto flex-1">
      {cmds.wantLogs && (
        <div className="row px-4 py-2.5 text-xs" style={{ background: "var(--amberSoft)", color: "var(--amber)" }}>
          {tr.logReqActive1} ({cmds.wantLogsRequestedAt ? agoL(lang, cmds.wantLogsRequestedAt) : tr.now}). {tr.logReqActive2} {cmds.wantLogsLines} {tr.logReqActive3}
        </div>
      )}

      {loadingLogs && <div className="row px-4 py-3 muted text-sm">{tr.loadingLogs}</div>}

      {!loadingLogs && logs.length === 0 && (
        <div className="row px-4 py-3 muted text-sm">{tr.noLogsYet}</div>
      )}

      {logs.slice(0, 15).map((lg) => {
        const badge = TRIGGER_LABELS[lg.trigger] || TRIGGER_LABELS.unknown;
        const isOpen = openId === lg.id;
        return (
          <div key={lg.id} className="row">
            <button
              type="button"
              onClick={() => toggleOpen(lg.id)}
              className="w-full text-left px-4 py-3 flex items-center justify-between gap-2"
              style={{ background: isOpen ? "var(--card2)" : "transparent" }}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-sm font-semibold" style={{ textTransform: "capitalize" }}>
                    {dayLabelL(lang, lg.at)} · {fmtTimeL(lang, lg.at)}
                  </span>
                  <span
                    className="chip"
                    style={{
                      padding: "2px 7px",
                      fontSize: 11,
                      background: badge.bg,
                      color: badge.color,
                      borderColor: "transparent",
                    }}
                  >
                    {tr.triggers[lg.trigger] || badge.label}
                  </span>
                  {lg.app && (
                    <span className="muted" style={{ fontSize: 11.5 }}>v{lg.app}</span>
                  )}
                </div>
                <div className="muted truncate mt-0.5" style={{ fontSize: 12 }}>
                  {lg.lines} {tr.linesWord} · {fmtBytes(lg.bytes)}
                  {lg.reason ? ` · ${lg.reason}` : ""}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {lg.errors > 0 && (
                  <span
                    className="chip"
                    style={{
                      padding: "2px 7px",
                      fontSize: 11,
                      background: "rgba(248,113,113,.15)",
                      color: "var(--red)",
                      borderColor: "transparent",
                    }}
                  >
                    {lg.errors} err
                  </span>
                )}
                {lg.warnings > 0 && (
                  <span
                    className="chip"
                    style={{
                      padding: "2px 7px",
                      fontSize: 11,
                      background: "var(--amberSoft)",
                      color: "var(--amber)",
                      borderColor: "transparent",
                    }}
                  >
                    {lg.warnings} warn
                  </span>
                )}
              </div>
            </button>

            {isOpen && (
              <div className="px-4 pb-3 space-y-2" style={{ background: "var(--card2)" }}>
                <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                  <div className="flex items-center gap-1">
                    {([
                      ["all", tr.all],
                      ["warn", tr.warnErr],
                      ["error", tr.onlyErrors],
                    ] as ["all" | "warn" | "error", string][]).map(([k, l]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => changeFilter(k)}
                        className="chip"
                        style={{
                          padding: "3px 8px",
                          fontSize: 11.5,
                          background: filter === k ? "var(--accent)" : "var(--card)",
                          color: filter === k ? "#fff" : "var(--muted)",
                          borderColor: "transparent",
                          cursor: "pointer",
                        }}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={copyContent}
                      className="icon-btn"
                      style={{ width: 30, height: 30 }}
                      title={tr.copy}
                    >
                      {copied ? <Check className="w-3.5 h-3.5" style={{ color: "var(--green)" }} /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                    <a
                      href={`/api/car/logs?id=${encodeURIComponent(lg.id)}&filter=${filter}&download=1`}
                      className="icon-btn"
                      style={{ width: 30, height: 30 }}
                      title={tr.downloadLog}
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => removeLog(lg.id)}
                      className="icon-btn"
                      style={{ width: 30, height: 30 }}
                      title={tr.delete}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <pre
                  style={{
                    background: "var(--bg)",
                    border: "1px solid var(--line)",
                    borderRadius: 12,
                    padding: 10,
                    fontSize: 11.5,
                    lineHeight: 1.45,
                    maxHeight: 320,
                    overflow: "auto",
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                  }}
                >
                  {loadingContent ? tr.loading : content || tr.noLinesForFilter}
                </pre>
              </div>
            )}
          </div>
        );
      })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Selector perioadă + filtrare (Curse & Încărcări)
// ---------------------------------------------------------------------------
type PeriodKey = "today" | "7d" | "30d" | "month" | "all";

function isInPeriod(iso: string, period: PeriodKey): boolean {
  if (period === "all") return true;
  const ts = new Date(iso).getTime();
  if (isNaN(ts)) return false;
  const now = Date.now();
  if (period === "7d") return ts >= now - 7 * 86400000;
  if (period === "30d") return ts >= now - 30 * 86400000;
  if (period === "today") return dayKey(iso) === dayKey(new Date(now).toISOString());
  // Luna calendaristică curentă în Europe/Chisinau
  const fmtYM = (d: Date) =>
    d.toLocaleDateString("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit" });
  return fmtYM(new Date(iso)) === fmtYM(new Date(now));
}

// ---------------------------------------------------------------------------
// Pagina
// ---------------------------------------------------------------------------
type Tab = "stare" | "curse" | "incarcari" | "service";

/** Price of one charging session, typed by hand (public station, abroad); empty = back to the automatic price. */
function ChargePriceEditor({ charge, onSaved }: { charge: Charge; onSaved: () => void }) {
  const lang = useLang();
  const tr = LIVE_DICT[lang];
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState(
    charge.priceSource === "manual" && charge.priceOriginal != null ? String(charge.priceOriginal) : ""
  );
  const [currency, setCurrency] = useState(
    charge.priceSource === "manual" || charge.priceSource === "away" ? charge.priceCurrency || "MDL" : charge.country === "ro" ? "RON" : charge.country && charge.country !== "md" ? "EUR" : "MDL"
  );
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const save = async (value: string | null) => {
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch("/api/charge-price", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: charge.id, price: value === null || value.trim() === "" ? null : value, currency }),
      });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || tr.error);
      setOpen(false);
      onSaved();
    } catch (e: any) {
      setErr(e?.message || tr.error);
    }
    setBusy(false);
  };
  if (!open) {
    return (
      <button className="muted text-[12px] underline" style={{ textAlign: "left" }} onClick={() => setOpen(true)}>
        {charge.priceSource === "manual" ? tr.changeManualPrice : tr.enterKwhPricePrompt}
      </button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
      <input
        inputMode="decimal"
        placeholder={tr.pricePerKwhPlaceholder}
        value={price}
        onChange={(e) => setPrice(e.target.value)}
        style={{ width: 96, padding: "6px 8px", borderRadius: 8, border: "1px solid var(--line)", background: "var(--card2)", color: "var(--text)" }}
      />
      <select
        value={currency}
        onChange={(e) => setCurrency(e.target.value)}
        style={{ padding: "6px 8px", borderRadius: 8, border: "1px solid var(--line)", background: "var(--card2)", color: "var(--text)" }}
      >
        {["MDL", "RON", "EUR", "USD", "UAH"].map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
      <button disabled={busy} onClick={() => save(price)} style={{ padding: "6px 12px", borderRadius: 8, background: "var(--accent)", color: "#fff", fontWeight: 600 }}>
        {tr.save}
      </button>
      {charge.priceSource === "manual" && (
        <button disabled={busy} className="muted underline" onClick={() => save(null)}>
          {tr.auto}
        </button>
      )}
      <button disabled={busy} className="muted" onClick={() => setOpen(false)}>
        {tr.cancelShort}
      </button>
      {err && <span style={{ color: "var(--red)" }}>{err}</span>}
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  padding: "6px 8px",
  borderRadius: 8,
  border: "1px solid var(--line)",
  background: "var(--card2)",
  color: "var(--text)",
};

type Refuel = NonNullable<LiveData["fuelTank"]>["refuels"][number];

/** Prețul pe litru al unei alimentări, introdus de mână (POST /api/fuel-price); "Automat" îl scoate. */
function FuelPriceEditor({ refuel, onSaved, onClose }: { refuel: Refuel; onSaved: () => void; onClose: () => void }) {
  const lang = useLang();
  const tr = LIVE_DICT[lang];
  const [price, setPrice] = useState(refuel.source === "manual" ? String(refuel.priceMdl) : "");
  const [currency, setCurrency] = useState("MDL");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const save = async (value: string | null) => {
    if (!refuel.id) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch("/api/fuel-price", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: refuel.id, price: value === null || value.trim() === "" ? null : value, currency }),
      });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || tr.error);
      onClose();
      onSaved();
    } catch (e: any) {
      setErr(e?.message || tr.error);
    }
    setBusy(false);
  };
  return (
    <div className="flex flex-wrap items-center gap-2 text-[12.5px]" onClick={(e) => e.stopPropagation()}>
      <input inputMode="decimal" placeholder={tr.pricePerLPlaceholder} value={price} onChange={(e) => setPrice(e.target.value)} style={{ ...inputStyle, width: 96 }} />
      <select value={currency} onChange={(e) => setCurrency(e.target.value)} style={inputStyle}>
        {["MDL", "RON", "EUR", "USD", "UAH"].map((c) => (
          <option key={c} value={c}>{c}</option>
        ))}
      </select>
      <button disabled={busy} onClick={() => save(price)} style={{ padding: "6px 12px", borderRadius: 8, background: "var(--accent)", color: "#fff", fontWeight: 600 }}>
        {tr.save}
      </button>
      {refuel.source === "manual" && (
        <button disabled={busy} className="muted underline" onClick={() => save(null)}>{tr.auto}</button>
      )}
      <button disabled={busy} className="muted" onClick={onClose}>{tr.cancelShort}</button>
      {err && <span style={{ color: "var(--red)" }}>{err}</span>}
    </div>
  );
}

function NeedsCheck() {
  const lang = useLang();
  const tr = LIVE_DICT[lang];
  return (
    <span className="chip shrink-0" style={{ padding: "1px 8px", fontSize: 10.5, background: "var(--amberSoft, rgba(245,158,11,.15))", color: "var(--amber, #b45309)", borderColor: "transparent" }}>
      {tr.needsCheck}
    </span>
  );
}

/** Un rând de alimentare în lista comună din tab-ul Încărcări. */
function RefuelRow({ r, divider, onSaved }: { r: Refuel; divider: boolean; onSaved: () => void }) {
  const lang = useLang();
  const tr = LIVE_DICT[lang];
  const [edit, setEdit] = useState(false);
  const estimated = r.source === "anre" || r.source === "default" || r.source === "eu";
  return (
    <div className={`w-full px-4 py-3 space-y-2 ${divider ? "row" : ""}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-1.5">
          <Fuel className="w-4 h-4 shrink-0" style={{ color: "var(--amber, #f59e0b)" }} />
          <span className="font-semibold shrink-0" style={{ fontSize: 13.5, textTransform: "capitalize" }}>{dayLabelL(lang, r.at)}</span>
          <span className="muted shrink-0" style={{ fontSize: 12.5 }}>{fmtTimeL(lang, r.at)}</span>
          {r.country && r.country !== "md" && (
            <span className="muted shrink-0" style={{ fontSize: 12.5 }}>· {translateCountry(lang, r.country)}</span>
          )}
          {r.needsCheck && <NeedsCheck />}
        </div>
        <span style={{ fontWeight: 800, fontSize: 14.5 }}>{fmtNumL(lang, r.addedL * r.priceMdl, 0)} {tr.currency}</span>
      </div>
      <div className="flex items-center justify-between gap-2 muted" style={{ fontSize: 12 }}>
        <span>
          +{fmtNumL(lang, r.addedL, 0)} {tr.l} · {fmtNumL(lang, r.priceMdl, 2)} {tr.currency}/{tr.l} · {tr.fuelSources[r.source] || r.note}
          {r.vendor ? ` · ${r.vendor}` : ""}
        </span>
        {r.id && !edit && (
          <button className="underline shrink-0" onClick={() => setEdit(true)}>
            {estimated ? tr.enterPrice : tr.change}
          </button>
        )}
      </div>
      {edit && <FuelPriceEditor refuel={r} onSaved={onSaved} onClose={() => setEdit(false)} />}
    </div>
  );
}

/** Benzină: ultima alimentare cu prețul real (bon / introdus / pompă), ANRE doar ca referință. */
function FuelCard({ d, onSaved }: { d: LiveData; onSaved: () => void }) {
  const lang = useLang();
  const tr = LIVE_DICT[lang];
  const last = d.fuelTank?.refuels?.[0];
  const anre = d.tariffs?.fuelCostMdl ?? null;
  const [edit, setEdit] = useState(false);
  if (!last && anre == null) return null;
  const estimated = last && (last.source === "anre" || last.source === "default" || last.source === "eu");
  return (
    <div className="card p-4 h-full flex flex-col justify-between gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-sm font-semibold">
          <Fuel className="w-4 h-4 shrink-0" style={{ color: "var(--amber, #f59e0b)" }} /> {tr.petrol}
        </div>
        {d.fuelTank?.avgPriceMdl ? (
          <span className="muted" style={{ fontSize: 12 }}>
            {tr.tankAverage} <b>{fmtNumL(lang, d.fuelTank.avgPriceMdl, 2)} {tr.currency}/{tr.l}</b>
          </span>
        ) : null}
      </div>
      {last ? (
        <div className="flex items-end justify-between gap-3">
          <div>
            <div style={{ fontSize: 24, fontWeight: 800, letterSpacing: "-0.02em", lineHeight: 1.15 }}>
              {fmtNumL(lang, last.priceMdl, 2)} <span style={{ fontSize: 13.5, fontWeight: 600 }}>{tr.currency}/{tr.l}</span>
            </div>
            <div className="muted flex flex-wrap items-center gap-1.5 mt-1" style={{ fontSize: 12 }}>
              <span>
                {tr.lastRefuel} {dayLabelL(lang, last.at)} · +{fmtNumL(lang, last.addedL, 0)} {tr.l}
                {last.country && last.country !== "md" ? ` · ${translateCountry(lang, last.country)}` : ""} · {tr.fuelSources[last.source] || last.note}
              </span>
              {last.needsCheck && <NeedsCheck />}
            </div>
          </div>
          {last.id && !edit && (
            <button type="button" className="chip cursor-pointer shrink-0" style={{ padding: "5px 10px", fontSize: 12 }} onClick={() => setEdit(true)}>
              {estimated ? tr.enterPrice : tr.change}
            </button>
          )}
        </div>
      ) : (
        <div className="muted" style={{ fontSize: 12.5 }}>{tr.noRefuelSeen}</div>
      )}
      {edit && last && <FuelPriceEditor refuel={last} onSaved={onSaved} onClose={() => setEdit(false)} />}
      <div className="muted pt-2" style={{ fontSize: 11.5, borderTop: "1px solid var(--line)" }}>
        {tr.anreRef}: <b>{anre != null ? `${fmtNumL(lang, anre, 2)} ${tr.currency}/${tr.l}` : "—"}</b>
        {d.tariffs?.anreFuelDate ? ` (${d.tariffs.anreFuelDate})` : ""}
        {d.tariffs?.fuelPumpMdl ? ` · ${tr.atPumpSettings}: ${fmtNumL(lang, d.tariffs.fuelPumpMdl, 2)} ${tr.currency}/${tr.l}` : ""}
        {estimated ? tr.noReceiptHint : ""}
      </div>
    </div>
  );
}

/** Setări › Prețuri: toate prețurile folosite de portal și de mașină, într-un singur loc. */
function PricesCard({ d, onSaved }: { d: LiveData; onSaved: () => void }) {
  const lang = useLang();
  const tr = LIVE_DICT[lang];
  const t = d.tariffs;
  const away = t?.awayKwhPrices || {};
  const [pump, setPump] = useState(t?.fuelPumpMdl ? String(t.fuelPumpMdl) : "");
  const [aw, setAw] = useState<Record<string, { price: string; currency: string }>>(() => {
    const o: Record<string, { price: string; currency: string }> = {};
    for (const k of ["ro", "bg", "gr", "default"]) o[k] = { price: away[k] ? String(away[k].price) : "", currency: away[k]?.currency || "EUR" };
    return o;
  });
  const [busy, setBusy] = useState(false);
  const [syncingAnre, setSyncingAnre] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const free = (d.savedPlaces || []).filter((p: any) => p.freeCharging).map((p: any) => p.name);
  const refreshAnre = async () => {
    setSyncingAnre(true);
    setMsg(null);
    try {
      const r = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "refresh_anre" }),
      });
      const j = await r.json();
      if (!j.success) throw new Error(j.error || tr.error);
      setMsg(tr.anreCheckedLive);
      onSaved();
    } catch (e: any) {
      setMsg(e?.message || "ANRE " + tr.error);
    }
    setSyncingAnre(false);
  };
  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const awayKwhPrices: Record<string, { price: string; currency: string }> = {};
      for (const k of Object.keys(aw)) if (aw[k].price.trim()) awayKwhPrices[k] = aw[k];
      const r = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fuelPumpMdl: pump.trim() === "" ? null : pump, awayKwhPrices }),
      });
      const j = await r.json();
      if (!j.success) throw new Error(j.error || tr.error);
      setMsg(tr.pricesSaved);
      onSaved();
    } catch (e: any) {
      setMsg(e?.message || tr.error);
    }
    setBusy(false);
  };
  const LBL: Record<string, string> = { ro: tr.countries.ro, bg: tr.countries.bg, gr: tr.countries.gr, default: tr.otherCountries };
  return (
    <div className="card p-4 h-full flex flex-col justify-between gap-3">
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-sm font-semibold">
            <Zap className="w-4 h-4 shrink-0" style={{ color: "var(--accent)" }} /> {tr.settingsPrices}
          </div>
          <button
            type="button"
            disabled={syncingAnre}
            onClick={refreshAnre}
            className="chip cursor-pointer shrink-0"
            style={{ padding: "3px 9px", fontSize: 11, background: "var(--accentSoft)", color: "var(--accent)", borderColor: "transparent" }}
          >
            <RefreshCw className={`w-3 h-3 ${syncingAnre ? "animate-spin" : ""}`} />
            {tr.refreshAnre}
          </button>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>{tr.pumpFuelMd}</span>
            <span className="muted" style={{ fontSize: 11 }}>
              {tr.anreRef}: {t?.fuelCostMdl != null ? `${fmtNumL(lang, t.fuelCostMdl, 2)} ${tr.currency}/${tr.l}` : "—"}
              {t?.anreFuelDate ? ` (${t.anreFuelDate})` : ""}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            <input
              inputMode="decimal"
              placeholder={t?.fuelCostMdl ? fmtNumL(lang, t.fuelCostMdl, 2) : `${tr.currency}/${tr.l}`}
              value={pump}
              onChange={(e) => setPump(e.target.value)}
              style={{ ...inputStyle, width: 92, padding: "5px 9px", borderRadius: 9 }}
            />
            <span className="muted">{tr.emptyAnreHint}</span>
          </div>
        </div>

        <div className="space-y-1 pt-2" style={{ borderTop: "1px solid var(--line)" }}>
          <div style={{ fontSize: 12.5, fontWeight: 600 }}>{tr.electricity}</div>
          <div className="muted" style={{ fontSize: 12 }}>
            {tr.garageLabel}:{" "}
            <b>
              {t?.homePowerCostMdl != null
                ? `${fmtNumL(lang, t.homePowerCostMdl, 2)} ${tr.currency}/${tr.kwh}`
                : t?.powerCostMdl != null
                ? `${fmtNumL(lang, t.powerCostMdl, 2)} ${tr.currency}/${tr.kwh}`
                : "—"}
            </b>{" "}
            (ANRE {t?.powerCostMdl != null ? fmtNumL(lang, t.powerCostMdl, 2) : "—"}
            {t?.homePowerVatPct ? ` + ${t.homePowerVatPct}% ${tr.vatShort}` : ""}
            {t?.anrePowerDecision ? `, ${t.anrePowerDecision}` : ""})
            {free.length ? ` · ${tr.free}: ${free.join(", ")}` : ""}
          </div>
          {t?.anreFetchedAt && (
            <div className="muted" style={{ fontSize: 11 }}>
              {tr.anreCheckedAt} {agoL(lang, t.anreFetchedAt)} {tr.autoEvery6h}
            </div>
          )}
        </div>

        <div className="space-y-1.5 pt-2" style={{ borderTop: "1px solid var(--line)" }}>
          <div style={{ fontSize: 12.5, fontWeight: 600 }}>{tr.publicChargeAbroad}</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {Object.keys(aw).map((k) => (
              <div key={k} className="flex items-center gap-1.5 text-[12px]">
                <span className="muted truncate" style={{ width: 72 }}>{LBL[k]}</span>
                <input
                  inputMode="decimal"
                  placeholder="—"
                  value={aw[k].price}
                  onChange={(e) => setAw({ ...aw, [k]: { ...aw[k], price: e.target.value } })}
                  style={{ ...inputStyle, width: 64, padding: "4px 7px", borderRadius: 8, fontSize: 12 }}
                />
                <select
                  value={aw[k].currency}
                  onChange={(e) => setAw({ ...aw, [k]: { ...aw[k], currency: e.target.value } })}
                  style={{ ...inputStyle, padding: "4px 6px", borderRadius: 8, fontSize: 12 }}
                >
                  {["EUR", "RON", "MDL", "USD", "UAH"].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 pt-2" style={{ borderTop: "1px solid var(--line)" }}>
        <button
          type="button"
          disabled={busy}
          onClick={save}
          className="btn btn-primary cursor-pointer"
          style={{ height: 32, padding: "0 14px", fontSize: 12 }}
        >
          {tr.savePrices}
        </button>
        {msg && <span className="muted truncate" style={{ fontSize: 11.5 }}>{msg}</span>}
      </div>
    </div>
  );
}

/** Dropdown compact reutilizabil (listă) cu preview vizual (swatch / jantă / cod) pentru configuratorul mașinii. */
function AppearanceDropdown<T extends string>({
  label,
  value,
  options,
  open,
  onToggle,
  onSelect,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; sub?: string; leading?: React.ReactNode }[];
  open: boolean;
  onToggle: () => void;
  onSelect: (v: T) => void;
}) {
  const active = options.find((o) => o.value === value) || options[0];
  return (
    <div className="relative">
      <div className="muted text-[11px] font-semibold mb-1 truncate">{label}</div>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={onToggle}
        className="w-full h-9 px-2.5 rounded-[10px] flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
        style={{
          background: "var(--card2)",
          border: open ? "1px solid var(--accent)" : "1px solid var(--line)",
          color: "var(--text)",
          boxShadow: open ? "0 0 0 2px var(--accentSoft)" : undefined,
        }}
      >
        <span className="flex items-center gap-2 min-w-0">
          {active?.leading}
          <span className="text-[12.5px] font-semibold truncate">{active?.label}</span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 muted shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={label}
          className="absolute left-0 right-0 mt-1 rounded-xl p-1 max-h-60 overflow-y-auto z-50"
          style={{
            background: "var(--cardSolid)",
            border: "1px solid var(--line)",
            boxShadow: "0 14px 36px rgba(0,0,0,0.28)",
          }}
        >
          {options.map((opt) => {
            const on = opt.value === value;
            return (
              <button
                key={opt.value || "__none__"}
                type="button"
                role="option"
                aria-selected={on}
                onClick={() => onSelect(opt.value)}
                className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left cursor-pointer transition-colors"
                style={{
                  background: on ? "var(--accentSoft)" : "transparent",
                  color: on ? "var(--accent)" : "var(--text)",
                }}
              >
                <span className="flex items-center gap-2 min-w-0">
                  {opt.leading}
                  <span className="text-[12.5px] font-medium truncate">{opt.label}</span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0">
                  {opt.sub && <span className="muted text-[10.5px]">{opt.sub}</span>}
                  {on && <Check className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Panou minimalist unificat: design aplicație (Liquid Glass / My BMW PAD), număr, bandă țară, culoare și jante în liste compacte. */
function VehicleAppearanceCard({
  look,
  theme,
  uiStyle,
  uiStyleBusy,
  uiStyleMsg,
  onSelectUiStyle,
  onChange,
  onSaved,
}: {
  look: VehicleLook;
  theme: "light" | "dark";
  uiStyle: UiStyle;
  uiStyleBusy?: boolean;
  uiStyleMsg?: string | null;
  onSelectUiStyle: (next: UiStyle) => void;
  onChange: (next: VehicleLook) => void;
  onSaved: () => void;
}) {
  const lang = useLang();
  const tr = LIVE_DICT[lang];
  const vl = tr.vehicleLook;
  const us = tr.uiStyle;
  const [draft, setDraft] = useState<VehicleLook>(look);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [openMenu, setOpenMenu] = useState<"country" | "color" | "wheels" | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDraft(look);
  }, [look.plate, look.plateCountry, look.color, look.wheels]);

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenu(null);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenu]);

  const updateDraft = (patch: Partial<VehicleLook>) => {
    const next = sanitizeVehicleLook({ ...draft, ...patch }, draft);
    if (typeof patch.plate === "string") {
      next.plate = patch.plate
        .toUpperCase()
        .replace(/[^A-Z0-9\u0410-\u042F\u0401 \-\.]/g, "")
        .slice(0, 14);
    }
    setDraft(next);
    onChange(next);
    setMsg(null);
  };

  const saveLook = async () => {
    setBusy(true);
    setMsg(null);
    const clean = sanitizeVehicleLook(draft, DEFAULT_VEHICLE_LOOK);
    try {
      const r = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vehicleLook: clean }),
      });
      const j = await r.json();
      if (!j.success) throw new Error(j.error || tr.error);
      try {
        localStorage.setItem("x5live-vehicle-look", JSON.stringify(clean));
      } catch {}
      setDraft(clean);
      onChange(clean);
      setMsg(vl.savedMsg);
      onSaved();
    } catch (e: any) {
      setMsg(e?.message || tr.error);
    }
    setBusy(false);
  };

  const resetLook = () => {
    const def = { ...DEFAULT_VEHICLE_LOOK };
    setDraft(def);
    onChange(def);
    setMsg(null);
    setOpenMenu(null);
  };

  const activeColor = getColorOption(draft.color);
  const activeWheel = getWheelOption(draft.wheels);

  const countryOptions = useMemo(
    () =>
      PLATE_COUNTRIES.map((code) => ({
        value: code,
        label: code || vl.none,
      })),
    [vl.none]
  );

  const colorOptions = useMemo(
    () =>
      BMW_COLORS.map((c) => ({
        value: c.id,
        label: c.name[lang],
        sub: c.code,
        leading: (
          <span
            className="w-4 h-4 rounded-full shrink-0"
            style={{
              background: `linear-gradient(145deg, ${c.swatch}, ${c.swatch2})`,
              border: "1px solid rgba(128,128,128,0.38)",
            }}
          />
        ),
      })),
    [lang]
  );

  const wheelOptions = useMemo(
    () =>
      BMW_WHEELS.map((w) => ({
        value: w.id,
        label: w.name[lang],
        sub: w.size,
        leading: (
          <img
            src={w.thumbUrl}
            alt={w.style}
            width={20}
            height={20}
            draggable={false}
            className="w-5 h-5 rounded-full shrink-0 object-cover"
            style={{ boxShadow: "0 1px 3px rgba(0,0,0,0.35)" }}
          />
        ),
      })),
    [lang]
  );

  return (
    <div ref={panelRef} className={`card p-4 space-y-3 relative ${openMenu ? "z-30" : "z-10"}`}>
      {/* Compact Header: Title + Inline Small Design Switcher + Reset */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-sm">
          <Palette className="w-4 h-4 shrink-0" style={{ color: "var(--accent)" }} />
          <span>{vl.title}</span>
        </div>

        <div className="flex items-center gap-2">
          <div
            className="inline-flex items-center p-0.5 rounded-lg"
            style={{ background: "var(--card2)", border: "1px solid var(--line)" }}
            role="group"
            aria-label={us.title}
          >
            {([
              ["glass", us.glassTitle],
              ["bmw-pad", us.padTitle],
            ] as [UiStyle, string][]).map(([id, label]) => {
              const active = uiStyle === id;
              return (
                <button
                  key={id}
                  type="button"
                  disabled={uiStyleBusy}
                  onClick={() => onSelectUiStyle(id)}
                  className="inline-flex items-center gap-1.5 px-2.5 h-6 rounded-md text-[11px] font-bold cursor-pointer transition-all"
                  style={{
                    background: active ? "var(--accent)" : "transparent",
                    color: active ? "#fff" : "var(--muted)",
                  }}
                >
                  {id === "bmw-pad" && (
                    <span
                      aria-hidden
                      className="inline-grid grid-cols-3 rounded-full overflow-hidden shrink-0"
                      style={{ width: 9, height: 4 }}
                    >
                      <span style={{ background: "#00A0E3" }} />
                      <span style={{ background: active ? "#93C5FD" : "#1C69D4" }} />
                      <span style={{ background: "#E2231A" }} />
                    </span>
                  )}
                  <span className="whitespace-nowrap">{label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={resetLook}
            className="muted text-[11.5px] underline cursor-pointer"
            style={{ background: "none", border: "none" }}
          >
            {vl.resetBtn}
          </button>
        </div>
      </div>

      <div className="space-y-3 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-4 lg:items-center">
        {/* Live compact preview */}
        <div
          className="rounded-xl py-2 px-3 flex flex-col items-center justify-center lg:col-span-4 lg:h-full"
          style={{ background: "var(--card2)", border: "1px solid var(--line)" }}
        >
          <VehicleHero look={draft} theme={theme} variant={uiStyle} compact />
          <div className="muted text-[11px] mt-1 text-center font-medium truncate max-w-full">
            {activeColor.name[lang]} · {activeWheel.style} {activeWheel.size}
          </div>
        </div>

        {/* Compact 2x2 list-based configurator controls */}
        <div className="space-y-2.5 lg:col-span-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {/* License plate input */}
            <div>
              <div className="muted text-[11px] font-semibold mb-1 truncate">{vl.plateLabel}</div>
              <input
                type="text"
                maxLength={14}
                placeholder={vl.platePlaceholder}
                aria-label={vl.plateLabel}
                value={draft.plate}
                onChange={(e) => updateDraft({ plate: e.target.value })}
                className="w-full h-9 px-2.5 rounded-[10px]"
                style={{
                  background: "var(--card2)",
                  border: "1px solid var(--line)",
                  color: "var(--text)",
                  fontSize: 12.5,
                  fontWeight: 700,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                }}
              />
            </div>

            {/* Plate country dropdown */}
            <AppearanceDropdown
              label={vl.countryLabel}
              value={draft.plateCountry}
              options={countryOptions}
              open={openMenu === "country"}
              onToggle={() => setOpenMenu((m) => (m === "country" ? null : "country"))}
              onSelect={(code) => {
                updateDraft({ plateCountry: code });
                setOpenMenu(null);
              }}
            />

            {/* Exterior paint dropdown */}
            <AppearanceDropdown
              label={vl.colorLabel}
              value={draft.color}
              options={colorOptions}
              open={openMenu === "color"}
              onToggle={() => setOpenMenu((m) => (m === "color" ? null : "color"))}
              onSelect={(color) => {
                updateDraft({ color });
                setOpenMenu(null);
              }}
            />

            {/* BMW OEM wheels dropdown */}
            <AppearanceDropdown
              label={vl.wheelsLabel}
              value={draft.wheels}
              options={wheelOptions}
              open={openMenu === "wheels"}
              onToggle={() => setOpenMenu((m) => (m === "wheels" ? null : "wheels"))}
              onSelect={(wheels) => {
                updateDraft({ wheels });
                setOpenMenu(null);
              }}
            />
          </div>

          <div className="flex items-center justify-between gap-2.5 pt-0.5">
            <button
              type="button"
              disabled={busy}
              onClick={saveLook}
              className="btn btn-primary cursor-pointer"
              style={{ height: 32, padding: "0 14px", fontSize: 12 }}
            >
              {vl.saveBtn}
            </button>
            {(msg || uiStyleMsg) && (
              <span className="text-[11.5px] font-semibold truncate" style={{ color: "var(--green)" }}>
                {msg || uiStyleMsg}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LivePage() {
  const { pref, theme, cycle } = useTheme();
  const isDesktop = useIsDesktop();
  const { lang, setLang, cycleLang, t: tr } = useLiveLang();
  const fmtNum = (n: number | null | undefined, dec = 0) => fmtNumL(lang, n, dec);
  const fmtTime = (s: string) => fmtTimeL(lang, s);
  const dayLabel = (s: string) => dayLabelL(lang, s);
  const ago = (s: string | null) => agoL(lang, s);
  const dur = (min: number) => durL(lang, min);
  const [data, setData] = useState<LiveData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<Tab>("stare");
  const [tripPeriod, setTripPeriod] = useState<PeriodKey>("7d");
  const [chargePeriod, setChargePeriod] = useState<PeriodKey>("30d");
  const [openTripId, setOpenTripId] = useState<string | null>(null);
  const [openChargeId, setOpenChargeId] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedTrips, setSelectedTrips] = useState<string[]>([]);
  const [, setTick] = useState(0);
  const [addingPlace, setAddingPlace] = useState(false);
  const [placeNameInput, setPlaceNameInput] = useState("");
  const [placeFreeInput, setPlaceFreeInput] = useState(false);
  const [placeVatInput, setPlaceVatInput] = useState(false);
  const [placeBusy, setPlaceBusy] = useState(false);
  const [radarOpen, setRadarOpen] = useState(false);
  const [radarCameras, setRadarCameras] = useState<RadarCameraItem[]>([]);
  const [radarStats, setRadarStats] = useState<RadarStats | null>(null);
  const [radarPacks, setRadarPacks] = useState<ImportedPackMeta[]>([]);
  const [radarUpdatedAt, setRadarUpdatedAt] = useState<string | null>(null);
  const [vehicleLook, setVehicleLook] = useState<VehicleLook>(DEFAULT_VEHICLE_LOOK);
  const [uiStyle, setUiStyle] = useState<UiStyle>(DEFAULT_UI_STYLE);
  const [uiStyleBusy, setUiStyleBusy] = useState(false);
  const [uiStyleMsg, setUiStyleMsg] = useState<string | null>(null);
  const isPad = uiStyle === "bmw-pad";

  useEffect(() => {
    try {
      const saved = localStorage.getItem("x5live-vehicle-look");
      if (saved) setVehicleLook(sanitizeVehicleLook(JSON.parse(saved), DEFAULT_VEHICLE_LOOK));
    } catch {}
    try {
      const sp = new URLSearchParams(window.location.search);
      const qStyle = sp.get("style");
      if (qStyle === "bmw-pad" || qStyle === "glass") {
        setUiStyle(qStyle);
      } else {
        const savedStyle = localStorage.getItem("x5live-ui-style");
        if (savedStyle) setUiStyle(normalizeUiStyle(savedStyle));
      }
    } catch {}
  }, []);

  const handleSelectUiStyle = useCallback(async (next: UiStyle) => {
    setUiStyle(next);
    setUiStyleBusy(true);
    setUiStyleMsg(null);
    try {
      localStorage.setItem("x5live-ui-style", next);
    } catch {}
    try {
      const r = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uiStyle: next }),
      });
      const j = await r.json();
      if (j.success) {
        setUiStyleMsg(LIVE_DICT[lang].uiStyle.savedMsg);
        setTimeout(() => setUiStyleMsg(null), 2600);
      }
    } catch {}
    setUiStyleBusy(false);
  }, [lang]);

  useEffect(() => {
    fetch("/api/radar", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (j.ok) {
          setRadarCameras(Array.isArray(j.cameras) ? j.cameras : []);
          setRadarStats(j.stats || null);
          setRadarPacks(Array.isArray(j.packs) ? j.packs : []);
          setRadarUpdatedAt(j.updatedAt || null);
        }
      })
      .catch(() => {});
  }, []);

  const saveCurrentLocation = async () => {
    if (!data?.position || !placeNameInput.trim()) return;
    setPlaceBusy(true);
    try {
      const r = await fetch("/api/places", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: placeNameInput.trim(),
          lat: data.position.latitude,
          lon: data.position.longitude,
          radiusM: 220,
          freeCharging: placeFreeInput,
          vatPct: placeFreeInput ? 0 : placeVatInput ? 20 : 0,
        }),
      });
      if (r.ok) {
        setPlaceNameInput("");
        setPlaceFreeInput(false);
        setPlaceVatInput(false);
        setAddingPlace(false);
        await load(false);
      }
    } catch {}
    setPlaceBusy(false);
  };

  const togglePlaceFree = async (pl: SavedPlace) => {
    setPlaceBusy(true);
    try {
      await fetch("/api/places", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: pl.id, freeCharging: !pl.freeCharging }),
      });
      await load(false);
    } catch {}
    setPlaceBusy(false);
  };

  const togglePlaceVat = async (pl: SavedPlace) => {
    setPlaceBusy(true);
    try {
      await fetch("/api/places", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: pl.id, vatPct: (pl.vatPct || 0) > 0 ? 0 : 20 }),
      });
      await load(false);
    } catch {}
    setPlaceBusy(false);
  };

  const deletePlace = async (id: string) => {
    setPlaceBusy(true);
    try {
      await fetch(`/api/places?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      await load(false);
    } catch {}
    setPlaceBusy(false);
  };

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t === "curse" || t === "incarcari" || t === "service" || t === "stare") setTab(t);
  }, []);

  const load = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const r = await fetch("/api/car/state", { cache: "no-store" });
      const j = await r.json();
      if (j.ok) {
        setData(j);
        if (j.vehicleLook) {
          const cleanLook = sanitizeVehicleLook(j.vehicleLook, DEFAULT_VEHICLE_LOOK);
          setVehicleLook(cleanLook);
          try {
            localStorage.setItem("x5live-vehicle-look", JSON.stringify(cleanLook));
          } catch {}
        }
        if (j.uiStyle) {
          const sp = new URLSearchParams(window.location.search);
          if (!sp.get("style")) {
            const cleanStyle = normalizeUiStyle(j.uiStyle);
            setUiStyle(cleanStyle);
            try {
              localStorage.setItem("x5live-ui-style", cleanStyle);
            } catch {}
          }
        }
      }
    } catch {}
    setLoading(false);
    if (manual) setRefreshing(false);
  }, []);

  useEffect(() => {
    load();
    const i = setInterval(() => load(), 30000);
    const k = setInterval(() => setTick((x) => x + 1), 30000);
    return () => {
      clearInterval(i);
      clearInterval(k);
    };
  }, [load]);

  const filteredTrips = useMemo(
    () => (data?.trips || []).filter((t) => isInPeriod(t.startAt, tripPeriod)),
    [data, tripPeriod]
  );

  const tripTotals = useMemo(() => {
    let km = 0, elKm = 0, minutes = 0, kwh = 0, fuelL = 0, costMdl = 0;
    for (const t of filteredTrips) {
      km += t.km || 0;
      elKm += t.electricKm || 0;
      minutes += t.minutes || 0;
      kwh += t.kwh || 0;
      fuelL += t.fuelL ?? t.estimatedFuelL ?? 0;
      costMdl += t.totalCostMdl || 0;
    }
    const elPct = km > 0 ? Math.min(100, Math.round((elKm / km) * 100)) : 0;
    const costPer100 = km > 0 ? (costMdl / km) * 100 : null;
    return { count: filteredTrips.length, km, elKm, elPct, minutes, kwh, fuelL, costMdl, costPer100 };
  }, [filteredTrips]);

  const tripsByDay = useMemo(() => {
    const g: { key: string; label: string; items: Trip[]; km: number; costMdl: number }[] = [];
    for (const t of filteredTrips) {
      const k = dayKey(t.startAt);
      let grp = g.find((x) => x.key === k);
      if (!grp) {
        grp = { key: k, label: dayLabelL(lang, t.startAt), items: [], km: 0, costMdl: 0 };
        g.push(grp);
      }
      grp.items.push(t);
      grp.km += t.km;
      grp.costMdl += t.totalCostMdl || 0;
    }
    return g;
  }, [filteredTrips, lang]);

  const [energyKind, setEnergyKind] = useState<"toate" | "electric" | "benzina">("toate");
  const filteredRefuels = useMemo(
    () => (data?.fuelTank?.refuels || []).filter((r) => isInPeriod(r.at, chargePeriod)),
    [data, chargePeriod]
  );
  const fuelTotals = useMemo(() => {
    let litres = 0, costMdl = 0;
    for (const r of filteredRefuels) { litres += r.addedL; costMdl += r.addedL * r.priceMdl; }
    return { count: filteredRefuels.length, litres, costMdl, avg: litres > 0 ? costMdl / litres : null };
  }, [filteredRefuels]);
  const filteredCharges = useMemo(
    () => (data?.chargingSessions || []).filter((c) => isInPeriod(c.startAt, chargePeriod)),
    [data, chargePeriod]
  );

  // Încărcări + alimentări într-o listă comună, cea mai nouă sus; filtrul Toate / Electric / Benzină
  const energyRows = useMemo(() => {
    const rows: ({ kind: "c"; at: number; c: (typeof filteredCharges)[number] } | { kind: "f"; at: number; r: Refuel })[] = [];
    if (energyKind !== "benzina") filteredCharges.forEach((c) => rows.push({ kind: "c", at: new Date(c.startAt).getTime(), c }));
    if (energyKind !== "electric") filteredRefuels.forEach((r) => rows.push({ kind: "f", at: new Date(r.at).getTime(), r }));
    return rows.sort((a, b) => b.at - a.at);
  }, [filteredCharges, filteredRefuels, energyKind]);

  const chargeTotals = useMemo(() => {
    const powerPrice = data?.tariffs?.homePowerCostMdl ?? data?.tariffs?.powerCostMdl ?? 4.58;
    const fuelPrice = data?.tariffs?.fuelCostMdl ?? 27.66;
    let freeKwh = 0, paidKwh = 0, paidCostMdl = 0, minutes = 0;
    for (const c of filteredCharges) {
      minutes += c.minutes || 0;
      if (!c.kwh) continue;
      if (c.freeAtWork) {
        freeKwh += c.kwh;
      } else {
        paidKwh += c.kwh;
        paidCostMdl += c.costMdl || 0;
      }
    }
    // Statistici curse pe aceeași perioadă pentru Cost/100 km și economie vs benzină
    let pKm = 0, pElKm = 0, pCost = 0, pFuelL = 0, pFuelCost = 0;
    for (const tr of (data?.trips || []).filter((t) => isInPeriod(t.startAt, chargePeriod))) {
      pKm += tr.km || 0;
      pElKm += tr.electricKm || 0;
      pCost += tr.totalCostMdl || 0;
      pFuelL += tr.fuelL ?? tr.estimatedFuelL ?? 0;
      pFuelCost += tr.fuelCostMdl || 0;
    }
    const totalKwh = freeKwh + paidKwh;
    const freeSavedMdl = freeKwh * powerPrice;
    const petrolEquivForElMdl = (pElKm / 100) * 14.5 * fuelPrice;
    const savedVsPetrolMdl = Math.max(0, petrolEquivForElMdl - paidCostMdl);
    const costPer100 = pKm > 0 ? (pCost / pKm) * 100 : null;
    return {
      count: filteredCharges.length,
      minutes,
      totalKwh,
      freeKwh,
      freeSavedMdl,
      paidKwh,
      paidCostMdl,
      pKm,
      pFuelL,
      pFuelCost,
      costPer100,
      savedVsPetrolMdl,
    };
  }, [filteredCharges, data, chargePeriod]);

  const d = data;
  const isCharging = d?.status === "charging";
  const isDriving = d?.status === "drive";
  const estSoc = isCharging ? (d?.battery.chargeEta?.estimatedNowSocPct ?? null) : null;
  const soc =
    estSoc != null && (d?.battery.socPct == null || estSoc > d.battery.socPct)
      ? estSoc
      : (d?.battery.socPct ?? null);
  const statusInfo = isDriving
    ? { label: tr.statusDriving, color: "var(--green)", bg: "var(--greenSoft)", pulse: true }
    : isCharging
    ? {
        label: `${tr.statusCharging}${soc != null ? ` · ${fmtNum(soc)}%` : ""}`,
        color: "var(--accent)",
        bg: "var(--accentSoft)",
        pulse: true,
      }
    : { label: tr.statusParked, color: "var(--text)", bg: "var(--card2)", pulse: false };
  const alerts = (d?.alerts || []).filter((a) => tr.alerts[a]);
  const rawTotalKm = d?.rangeTotalKm ?? null;
  const elecKm = d?.battery.rangeKm ?? null;
  const rawFuelKm = d?.fuel.rangeKm ?? null;
  const fuelOnlyKm =
    rawFuelKm != null && rawTotalKm != null && rawFuelKm === rawTotalKm && elecKm != null
      ? Math.max(0, rawTotalKm - elecKm)
      : rawFuelKm;
  const totalRangeKm =
    rawTotalKm != null
      ? rawTotalKm
      : elecKm != null || fuelOnlyKm != null
      ? (elecKm || 0) + (fuelOnlyKm || 0)
      : null;

  const hasServiceAlert = (d?.servicePlan || []).some((it) => {
    const remKm = it.intervalKm != null && it.doneKm != null && d?.odometerKm != null
      ? it.intervalKm - Math.max(0, d.odometerKm - it.doneKm)
      : null;
    return remKm != null && remKm <= 1500;
  });

  const isRecentSync = d?.updatedAt ? Date.now() - new Date(d.updatedAt).getTime() < 20 * 60000 : false;
  const syncDotColor = isCharging ? "var(--accent)" : isDriving || isRecentSync ? "var(--green)" : "var(--muted)";

  const selectedTrip = useMemo(
    () => (openTripId ? (data?.trips || []).find((t) => t.id === openTripId) || null : null),
    [openTripId, data]
  );

  const selectedCharge = useMemo(
    () => (openChargeId ? (data?.chargingSessions || []).find((c) => c.id === openChargeId) || null : null),
    [openChargeId, data]
  );

  // ---- Unire manuală de curse (km, litri, kWh și costuri se însumează automat) ----
  const toggleTripSelect = useCallback((id: string) => {
    setSelectedTrips((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);

  const mergeSelectedTrips = useCallback(async () => {
    const all = data?.trips || [];
    const chosen = all.filter((t) => selectedTrips.includes(t.id));
    if (chosen.length < 2) return;
    const startAt = new Date(
      Math.min(...chosen.map((t) => new Date(t.startAt).getTime()))
    ).toISOString();
    const endAt = new Date(
      Math.max(...chosen.map((t) => new Date(t.endAt).getTime()))
    ).toISOString();
    try {
      await fetch("/api/trips/merge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ startAt, endAt }),
      });
      setSelectMode(false);
      setSelectedTrips([]);
      await load(true);
    } catch {}
  }, [data, selectedTrips, load]);

  const unmergeTrip = useCallback(
    async (t: Trip) => {
      if (!t.manualMergeId) return;
      try {
        await fetch(`/api/trips/merge?id=${encodeURIComponent(t.manualMergeId)}`, { method: "DELETE" });
        setOpenTripId(null);
        await load(true);
      } catch {}
    },
    [load]
  );

  const switchTab = (next: Tab) => {
    setTab(next);
    setOpenTripId(null);
    setOpenChargeId(null);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    }
  };

  const activeDesktopTrip = useMemo(() => {
    if (selectedTrip && filteredTrips.some((t) => t.id === selectedTrip.id)) return selectedTrip;
    return filteredTrips[0] || null;
  }, [selectedTrip, filteredTrips]);

  const activeDesktopCharge = useMemo(() => {
    if (selectedCharge && filteredCharges.some((c) => c.id === selectedCharge.id)) return selectedCharge;
    return filteredCharges[0] || null;
  }, [selectedCharge, filteredCharges]);

  const updatedText = loading
    ? tr.connecting
    : d?.updatedAt
    ? `${tr.updated} ${ago(d.updatedAt)}`
    : tr.noStateYet;

  const renderTripDetail = (t: Trip, mapHeight: number) => {
    if (!d) return null;
    const elKm = t.electricKm ?? 0;
    const elShare = t.km > 0 ? Math.min(100, Math.round((elKm / t.km) * 100)) : 0;
    const petrolKm = Math.max(0, t.km - elKm);
    const effFuelL = t.fuelL ?? t.estimatedFuelL ?? 0;
    const kwhPer100 = elKm >= 0.5 && t.kwh != null && t.kwh > 0 ? (t.kwh / elKm) * 100 : null;
    const fuelPer100 = petrolKm >= 0.5 && effFuelL > 0 ? (effFuelL / petrolKm) * 100 : null;
    const tripCostPer100 = t.km >= 0.3 && t.totalCostMdl != null ? (t.totalCostMdl / t.km) * 100 : null;
    const socDelta =
      t.socStartPct != null && t.socEndPct != null
        ? Math.round(t.socEndPct - t.socStartPct)
        : null;
    const fuelPrice = d.tariffs?.fuelCostMdl ?? 27.66;
    const savedVsPetrol =
      elKm > 0
        ? Math.max(0, (elKm / 100) * 14.5 * fuelPrice - (t.electricCostMdl || 0))
        : 0;

    return (
      <div className="space-y-3">
        <TripMap
          key={t.id}
          startAt={t.startAt}
          endAt={t.endAt}
          from={t.from ? { lat: t.from.lat, lon: t.from.lon } : null}
          to={t.to ? { lat: t.to.lat, lon: t.to.lon } : null}
          km={t.km}
          height={mapHeight}
          lang={lang}
        />

        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 leading-snug">
            <div className="font-semibold truncate" style={{ fontSize: 13 }}>
              {t.fromName || tr.departPoint}
            </div>
            <div className="muted flex items-center gap-1 truncate mt-0.5" style={{ fontSize: 11.5 }}>
              <ArrowRight className="w-3 h-3 shrink-0" />
              <span className="truncate">{t.toName || (t.ongoing ? tr.drivingEllipsis : tr.destination)}</span>
            </div>
          </div>
          {t.to && (
            <a
              href={`https://maps.apple.com/?ll=${t.to.lat},${t.to.lon}&q=${encodeURIComponent(t.toName || tr.destination)}`}
              target="_blank"
              rel="noreferrer"
              className="muted shrink-0"
              style={{ paddingTop: 2 }}
              title={tr.openAppleMaps}
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>

        {(t.segments?.length ?? 0) > 1 && (
          <div className="dtile" style={{ padding: "7px 10px" }}>
            <div className="muted" style={{ fontSize: 10.5, marginBottom: 3 }}>
              {t.segments!.length} {tr.mergedSegments}
            </div>
            {t.segments!.map((s, idx) => (
              <div
                key={`${s.startAt}-${idx}`}
                className="flex items-baseline justify-between gap-2"
                style={{ fontSize: 11.5 }}
              >
                <span className="truncate">
                  {fmtTime(s.startAt)}–{fmtTime(s.endAt)}
                </span>
                <span className="muted shrink-0">{fmtNum(s.km, 1)} {tr.km}</span>
              </div>
            ))}
          </div>
        )}

        {t.manualMergeId && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => unmergeTrip(t)}
              className="muted underline cursor-pointer"
              style={{ fontSize: 11, background: "none", border: "none" }}
            >
              {tr.unmergeTrips}
            </button>
          </div>
        )}

        <div>
          <div className="flex justify-between text-xs mb-1.5">
            <span style={{ color: "var(--green)", fontWeight: 600 }}>
              {tr.electric} {elShare}% ({fmtNum(elKm, 1)} {tr.km})
            </span>
            <span style={{ color: "var(--amber)", fontWeight: 600 }}>
              {tr.petrol} {100 - elShare}% ({fmtNum(petrolKm, 1)} {tr.km})
            </span>
          </div>
          <div className="bar" style={{ height: 7, display: "flex" }}>
            <i style={{ width: `${elShare}%`, background: "var(--green)", borderRadius: 0 }} />
            <i style={{ width: `${100 - elShare}%`, background: "var(--amber)", borderRadius: 0 }} />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5 lg:gap-2 text-center">
          <div className="dtile" style={{ padding: "6px 5px" }}>
            <div className="muted" style={{ fontSize: 10 }}>{tr.avgMaxSpeed}</div>
            <div style={{ fontWeight: 700, fontSize: 12.5 }}>
              {t.avgKmh != null ? `${t.avgKmh}` : "–"} / {t.maxKmh != null ? `${t.maxKmh}` : "–"}
            </div>
            <div className="muted" style={{ fontSize: 9.5 }}>{tr.kmh}</div>
          </div>
          <div className="dtile" style={{ padding: "6px 5px" }}>
            <div className="muted" style={{ fontSize: 10 }}>{tr.hvBattery}</div>
            <div style={{ fontWeight: 700, fontSize: 12.5 }}>
              {t.socStartPct != null && t.socEndPct != null
                ? `${fmtNum(t.socStartPct)}→${fmtNum(t.socEndPct)}%`
                : "–"}
            </div>
            <div className="muted" style={{ fontSize: 9.5 }}>
              {t.kwh != null
                ? `${fmtNum(t.kwh, 1)} ${tr.kwh}`
                : socDelta != null
                ? `${socDelta > 0 ? "+" : ""}${socDelta}%`
                : "–"}
            </div>
          </div>
          <div className="dtile" style={{ padding: "6px 5px" }}>
            <div className="muted" style={{ fontSize: 10 }}>{tr.consumption}</div>
            <div style={{ fontWeight: 700, fontSize: 12.5 }}>
              {kwhPer100 != null
                ? `${fmtNum(kwhPer100, 1)} ${tr.kwh}`
                : fuelPer100 != null
                ? `${fmtNum(fuelPer100, 1)} ${tr.l}`
                : "–"}
            </div>
            <div className="muted" style={{ fontSize: 9.5 }}>
              {kwhPer100 != null || fuelPer100 != null ? `/ 100 ${tr.km}` : tr.shortTrip}
            </div>
          </div>
          <div className="dtile" style={{ padding: "6px 5px" }}>
            <div className="muted" style={{ fontSize: 10 }}>{tr.electricCost}</div>
            <div style={{ fontWeight: 700, fontSize: 13.5, color: t.energySource === "free" ? "var(--green)" : "var(--text)" }}>
              {t.electricCostMdl != null ? `${fmtNum(t.electricCostMdl, 1)} ${tr.currency}` : `0 ${tr.currency}`}
            </div>
            <div className="muted" style={{ fontSize: 9.5 }}>
              {t.engineChargedKwh
                ? `+${fmtNum(t.engineChargedKwh, 1)} ${tr.kwh} ${tr.fromPetrolShort}`
                : t.energySource === "free"
                ? tr.freeOffice
                : t.energySource === "engine"
                ? tr.freeEngine
                : t.energySource === "mixed" && (t.engineKwh ?? 0) >= 0.05
                ? `${fmtNum(t.engineKwh ?? 0, 1)} ${tr.kwh} ${tr.fromPetrolShort}`
                : t.energySource === "mixed" && t.freeElectricKm != null && t.paidElectricKm != null
                ? `${fmtNum(t.freeElectricKm, 1)} ${tr.freeShort} + ${fmtNum(t.paidElectricKm, 1)} ${tr.paidShort}`
                : `${fmtNum(t.effectiveKwhPrice ?? d.tariffs?.homePowerCostMdl ?? d.tariffs?.powerCostMdl ?? 4.58, 2)} ${tr.currency}/${tr.kwh}`}
            </div>
          </div>
          <div className="dtile" style={{ padding: "6px 5px" }}>
            <div className="muted" style={{ fontSize: 10 }}>{tr.petrolCost}</div>
            <div style={{ fontWeight: 700, fontSize: 12.5 }}>
              {t.fuelCostMdl != null ? `~${fmtNum(t.fuelCostMdl, 1)} ${tr.currency}` : `0 ${tr.currency}`}
            </div>
            <div className="muted" style={{ fontSize: 9.5 }}>
              {effFuelL > 0 ? `${t.costEstimated ? `${tr.estShort} ` : ""}${fmtNum(effFuelL, 2)} ${tr.l}` : `0 ${tr.l}`}
            </div>
          </div>
          <div className="dtile" style={{ padding: "6px 5px" }}>
            <div className="muted" style={{ fontSize: 10 }}>{tr.costPer100}</div>
            <div style={{ fontWeight: 700, fontSize: 12.5 }}>
              {tripCostPer100 != null ? `${fmtNum(tripCostPer100, 0)} ${tr.currency}` : "–"}
            </div>
            <div className="muted" style={{ fontSize: 9.5, color: savedVsPetrol >= 1 ? "var(--green)" : undefined }}>
              {savedVsPetrol >= 1 ? `−${fmtNum(savedVsPetrol, 0)} ${tr.currency} ${tr.vsB58}` : "–"}
            </div>
          </div>
        </div>

        {t.totalCostMdl != null && (
          <div className="flex items-baseline justify-between gap-2" style={{ fontSize: 12 }}>
            <span className="muted">{tr.tripTotal}</span>
            <span style={{ fontWeight: 700 }}>
              ~{fmtNum(t.totalCostMdl, 1)} {tr.currency}
              <span className="muted" style={{ fontWeight: 400 }}>
                {" "}
                · {tr.petrolLower} {fmtNum(t.fuelCostMdl ?? 0, 1)} + {tr.electricLower} {fmtNum(t.electricCostMdl ?? 0, 1)}
              </span>
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 muted" style={{ fontSize: 11.5 }}>
          <span>
            {t.odometerKm != null ? `${tr.odometer}: ${fmtNum(t.odometerKm)} ${tr.km}` : ""}
            {t.outsideC != null ? `${t.odometerKm != null ? " · " : ""}${tr.extShort}: ${fmtNum(t.outsideC, 1)}°C` : ""}
          </span>
        </div>

        {(t.stops?.length ?? 0) > 0 && (
          <div className="dtile" style={{ padding: "7px 10px" }}>
            <div className="muted" style={{ fontSize: 10.5, marginBottom: 3 }}>
              {tr.stopsDuringTrip}
            </div>
            {t.stops!.map((s, idx) => (
              <div key={`${s.startAt}-${idx}`} className="flex justify-between" style={{ fontSize: 11.5 }}>
                <span>
                  {fmtTime(s.startAt)}–{fmtTime(s.endAt)}
                </span>
                <span className="muted">
                  {dur(s.minutes)}
                  {s.socStartPct != null && s.socEndPct != null && s.socEndPct !== s.socStartPct
                    ? ` · ${fmtNum(s.socStartPct)}→${fmtNum(s.socEndPct)}%`
                    : ""}
                </span>
              </div>
            ))}
          </div>
        )}

        {t.fuelPriceMdl != null && effFuelL > 0 && (
          <div className="muted flex flex-wrap items-center justify-between gap-2" style={{ fontSize: 11.5 }}>
            <span>
              {tr.petrol}: {fmtNum(t.fuelPriceMdl, 2)} {tr.currency}/{tr.l}
              {t.fuelPriceMethod === "tank-average" ? ` ${tr.tankAvgParen}` : ""}
            </span>
            {t.fuelPriceSource?.at ? (
              <span>
                {tr.lastRefuel} {dayLabel(t.fuelPriceSource.at)}
                {t.fuelPriceSource.litres ? ` · +${fmtNum(t.fuelPriceSource.litres, 0)} ${tr.l}` : ""}
                {t.fuelPriceSource.priceMdl != null ? ` ${tr.atPrice} ${fmtNum(t.fuelPriceSource.priceMdl, 2)} ${tr.currency}/${tr.l}` : ""}
                {t.fuelPriceSource.currency && t.fuelPriceSource.currency !== "MDL" && t.fuelPriceSource.priceOriginal != null
                  ? ` (${fmtNum(t.fuelPriceSource.priceOriginal, 2)} ${t.fuelPriceSource.currency})`
                  : ""}
                {t.fuelPriceSource.note ? ` · ${t.fuelPriceSource.note}` : ""}
              </span>
            ) : (
              <span>{tr.anreNoRefuel}</span>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderChargeDetail = (c: Charge) => {
    if (!d) return null;
    const socStart = c.socStartPct ?? 0;
    const socEnd = c.socEndPct ?? socStart;
    const socAdded = Math.max(0, Math.round(socEnd - socStart));
    const estRangeAdded =
      c.rangeStartKm != null && c.rangeEndKm != null && c.rangeEndKm > c.rangeStartKm
        ? c.rangeEndKm - c.rangeStartKm
        : c.kwh != null
        ? Math.round((c.kwh / 21.6) * 75)
        : null;
    const fuelPrice = d.tariffs?.fuelCostMdl ?? 27.66;
    const equivPetrolSaved =
      estRangeAdded != null && estRangeAdded > 0
        ? Math.max(0, (estRangeAdded / 100) * 14.5 * fuelPrice - (c.costMdl || 0))
        : 0;

    return (
      <div className="space-y-3.5">
        <div>
          <div className="flex justify-between text-xs mb-1.5">
            <span className="muted">{tr.startLabel} {fmtNum(socStart)}%</span>
            <span style={{ color: "var(--green)", fontWeight: 600 }}>
              +{socAdded}% {tr.addedWord} ({fmtNum(socEnd)}%)
            </span>
          </div>
          <div className="bar" style={{ height: 7, display: "flex" }}>
            <i style={{ width: `${Math.min(100, socStart)}%`, background: "var(--muted)", opacity: 0.35, borderRadius: 0 }} />
            <i
              className={c.ongoing ? "x5-charge-bar" : undefined}
              style={{
                width: `${Math.min(100 - socStart, socAdded)}%`,
                background: c.ongoing ? "var(--accent)" : "var(--green)",
                borderRadius: 0,
              }}
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="dtile flex flex-col justify-center min-h-[64px]" style={{ padding: "8px 6px" }}>
            <div className="muted truncate" style={{ fontSize: 10.5 }}>{tr.energyWord}</div>
            <div className="whitespace-nowrap mt-0.5" style={{ fontWeight: 800, fontSize: 14, color: "var(--green)" }}>
              {c.kwh != null ? `+${fmtNum(c.kwh, 1)} ${tr.kwh}` : "–"}
            </div>
            <div className="muted truncate mt-0.5" style={{ fontSize: 10 }}>{tr.ofNet216}</div>
          </div>
          <div className="dtile flex flex-col justify-center min-h-[64px]" style={{ padding: "8px 6px" }}>
            <div className="muted truncate" style={{ fontSize: 10.5 }}>{tr.avgPower}</div>
            <div className="whitespace-nowrap mt-0.5" style={{ fontWeight: 800, fontSize: 14 }}>
              {c.avgKw != null ? `${fmtNum(c.avgKw, 1)} ${tr.kw}` : c.maxKw != null ? `${fmtNum(c.maxKw, 1)} ${tr.kw}` : "–"}
            </div>
            <div className="muted truncate mt-0.5" style={{ fontSize: 10 }}>
              {c.maxKw != null ? `${tr.maxWord} ${fmtNum(c.maxKw, 1)} ${tr.kw}` : `AC 3.7 ${tr.kw} ${tr.maxWord}`}
            </div>
          </div>
          <div className="dtile flex flex-col justify-center min-h-[64px]" style={{ padding: "8px 6px" }}>
            <div className="muted truncate" style={{ fontSize: 10.5 }}>{tr.rangeWord}</div>
            <div className="whitespace-nowrap mt-0.5" style={{ fontWeight: 800, fontSize: 14 }}>
              {estRangeAdded != null ? `+${estRangeAdded} ${tr.km}` : "–"}
            </div>
            <div className="muted truncate mt-0.5" style={{ fontSize: 10 }}>
              {c.rangeStartKm != null && c.rangeEndKm != null
                ? `${c.rangeStartKm}→${c.rangeEndKm} ${tr.km}`
                : tr.estElectric}
            </div>
          </div>
          <div className="dtile flex flex-col justify-center min-h-[64px]" style={{ padding: "8px 6px" }}>
            <div className="muted truncate" style={{ fontSize: 10.5 }}>{tr.hvTemp}</div>
            <div className="whitespace-nowrap mt-0.5" style={{ fontWeight: 800, fontSize: 14 }}>
              {c.tempStartC != null && c.tempEndC != null
                ? `${fmtNum(c.tempStartC)}→${fmtNum(c.tempEndC)}°C`
                : c.tempEndC != null
                ? `${fmtNum(c.tempEndC)}°C`
                : "–"}
            </div>
            <div className="muted truncate mt-0.5" style={{ fontSize: 10 }}>
              {c.voltageEndV != null ? `${fmtNum(c.voltageEndV)} V` : tr.batteryWord}
            </div>
          </div>
          <div className="dtile flex flex-col justify-center min-h-[64px]" style={{ padding: "8px 6px" }}>
            <div className="muted truncate" style={{ fontSize: 10.5 }}>{tr.appliedTariff}</div>
            <div className="whitespace-nowrap mt-0.5" style={{ fontWeight: 800, fontSize: 14, color: c.freeAtWork ? "var(--green)" : "var(--text)" }}>
              {c.freeAtWork ? `0 ${tr.currency}/${tr.kwh}` : `${fmtNum(c.priceKwh ?? d.tariffs?.homePowerCostMdl ?? d.tariffs?.powerCostMdl ?? 4.58, 2)} ${tr.currency}`}
            </div>
            <div className="muted truncate mt-0.5" style={{ fontSize: 10 }}>
              {c.freeAtWork && c.savedVsAnreMdl
                ? `−${fmtNum(c.savedVsAnreMdl, 1)} ${tr.currency} ANRE`
                : c.priceSource === "manual" || c.priceSource === "away" || c.priceSource === "expense"
                ? `${c.priceOriginal != null ? `${fmtNum(c.priceOriginal, 2)} ${c.priceCurrency || ""} · ` : ""}${c.priceSource === "manual" ? tr.manualShort : c.priceSource === "expense" ? tr.fromPayment : tr.estimateWord}`
                : c.priceNote || tr.anreTariff}
            </div>
          </div>
          <div className="dtile flex flex-col justify-center min-h-[64px]" style={{ padding: "8px 6px" }}>
            <div className="muted truncate" style={{ fontSize: 10.5 }}>{tr.vsPetrol}</div>
            <div className="whitespace-nowrap mt-0.5" style={{ fontWeight: 800, fontSize: 14, color: equivPetrolSaved > 0 ? "var(--green)" : "var(--text)" }}>
              {equivPetrolSaved > 0 ? `−${fmtNum(equivPetrolSaved, 0)} ${tr.currency}` : "–"}
            </div>
            <div className="muted truncate mt-0.5" style={{ fontSize: 10 }}>{tr.estSavings}</div>
          </div>
        </div>

        {!c.freeAtWork && <ChargePriceEditor key={c.id} charge={c} onSaved={() => load(true)} />}

        <div className="flex items-center justify-between gap-2 muted" style={{ fontSize: 12 }}>
          <span className="truncate">
            {c.place || tr.unknownLocation}
            {c.odometerKm != null ? ` · ${fmtNum(c.odometerKm)} ${tr.km}` : ""}
            {c.outsideC != null ? ` · ${fmtNum(c.outsideC, 1)}°C` : ""}
          </span>
          {c.pos && (
            <a
              href={`https://maps.apple.com/?ll=${c.pos.lat},${c.pos.lon}&q=${encodeURIComponent(c.place || tr.statusCharging)}`}
              target="_blank"
              rel="noreferrer"
              className="chip shrink-0"
              style={{
                padding: "6px 11px",
                fontSize: 12,
                background: "var(--accentSoft)",
                color: "var(--accent)",
                borderColor: "transparent",
              }}
            >
              <ExternalLink className="w-3.5 h-3.5" />
              {tr.mapWord}
            </a>
          )}
        </div>
      </div>
    );
  };

  return (
    <LiveLangCtx.Provider value={lang}>
    <MotionConfig reducedMotion="user">
      <div id="x5-live-root" data-theme={theme} data-ui={uiStyle}>
        <style dangerouslySetInnerHTML={{ __html: CSS }} />

        {isPad ? (
          <BmwPadTopBar
            tab={tab}
            onChange={switchTab}
            hasAlert={hasServiceAlert}
            lang={lang}
            onSelectLang={setLang}
            onCycleLang={cycleLang}
            themePref={pref}
            onCycleTheme={cycle}
            onRefresh={() => load(true)}
            refreshing={refreshing}
            syncDotColor={syncDotColor}
            syncPulse={isCharging || isDriving || isRecentSync}
            updatedText={updatedText}
            statusLabel={statusInfo.label}
            statusColor={statusInfo.color}
            statusBg={statusInfo.bg}
            statusPulse={statusInfo.pulse}
            soc={soc}
            totalRangeKm={totalRangeKm}
          />
        ) : (
          /* Sticky Translucent iOS Top Bar (Mobile only < 1024px) */
          <div
            className="x5-topbar lg:hidden"
            style={{ paddingTop: "max(8px, env(safe-area-inset-top))" }}
          >
            <div className="max-w-xl mx-auto px-4 py-2 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span style={{ fontSize: 19, fontWeight: 800, letterSpacing: "-0.025em" }}>
                    X5 Live
                  </span>
                  <span
                    className="x5-live-dot"
                    data-pulse={isCharging || isDriving || isRecentSync}
                    style={{ background: syncDotColor, color: syncDotColor }}
                  />
                </div>
                <div className="muted truncate" style={{ fontSize: 12 }}>
                  {updatedText}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.9 }}
                  className="icon-btn cursor-pointer"
                  style={{ width: 38, fontSize: 11.5, fontWeight: 800, letterSpacing: "0.02em" }}
                  onClick={cycleLang}
                  aria-label={tr.switchLang}
                  title={`${tr.switchLang}: ${tr.langName}`}
                >
                  {tr.langShort}
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.9 }}
                  className="icon-btn"
                  onClick={cycle}
                  aria-label={tr.themeAria}
                  title={
                    pref === "auto"
                      ? tr.themeAuto
                      : pref === "light"
                      ? tr.themeLight
                      : tr.themeDark
                  }
                >
                  {pref === "auto" ? (
                    <SunMoon className="w-[17px] h-[17px]" />
                  ) : pref === "light" ? (
                    <Sun className="w-[17px] h-[17px]" />
                  ) : (
                    <Moon className="w-[17px] h-[17px]" />
                  )}
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.9 }}
                  className="icon-btn"
                  onClick={() => load(true)}
                  aria-label={tr.refreshAria}
                  title={tr.refresh}
                >
                  <RefreshCw className={`w-[17px] h-[17px] ${refreshing ? "animate-spin" : ""}`} />
                </motion.button>
              </div>
            </div>
          </div>
        )}

        {/* Responsive Shell (Liquid Glass: left sidebar >= 1024px; My BMW PAD: panoramic top rail) */}
        <div className={isPad ? "min-h-dvh" : "lg:flex lg:min-h-dvh"}>
          {!isPad && (
            <DesktopSidebar
              tab={tab}
              onChange={switchTab}
              hasAlert={hasServiceAlert}
              lang={lang}
              onSelectLang={setLang}
              themePref={pref}
              onCycleTheme={cycle}
              onRefresh={() => load(true)}
              refreshing={refreshing}
              syncDotColor={syncDotColor}
              syncPulse={isCharging || isDriving || isRecentSync}
              updatedText={updatedText}
              statusLabel={statusInfo.label}
              statusColor={statusInfo.color}
              statusBg={statusInfo.bg}
              statusPulse={statusInfo.pulse}
              soc={soc}
              totalRangeKm={totalRangeKm}
            />
          )}

          {/* Conținut principal cu tranziții fluide între tab-uri */}
          <div className="flex-1 min-w-0">
            <div
              className={
                isPad
                  ? "max-w-xl md:max-w-[1440px] mx-auto px-3.5 sm:px-5 lg:px-7 pt-3 md:pt-5 lg:pt-6 x5-main-pad"
                  : "max-w-xl lg:max-w-[1380px] mx-auto px-3.5 sm:px-4 lg:px-7 xl:px-9 pt-3 lg:pt-6 x5-main-pad"
              }
            >
          <AnimatePresence mode="wait" initial={false}>
            {/* ================= TAB 1: STARE (STUDIO GARAGE HERO) ================= */}
            {tab === "stare" && (
              <motion.div
                key={`tab-stare-${uiStyle}`}
                initial={{ opacity: 0, y: isPad ? 12 : 8, scale: isPad ? 0.992 : 1 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: isPad ? 0.34 : 0.2, ease: EASE_OUT_EXPO }}
                className={isPad ? "space-y-3 md:space-y-0 x5-stare-grid" : "space-y-3 lg:space-y-0 x5-stare-grid"}
              >
                {/* Studio Hero Stage */}
                <motion.section
                  initial={isPad ? { opacity: 0, y: 12 } : false}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.42, ease: EASE_OUT_EXPO }}
                  className="relative pt-1 pb-1 x5-desktop-stage x5-stare-hero md:flex md:flex-col md:justify-between"
                >
                  <div className="flex items-center justify-between px-1 gap-2">
                    <span
                      className="chip"
                      style={{
                        background: statusInfo.bg,
                        color: statusInfo.color,
                        borderColor: "transparent",
                        padding: "5px 11px",
                      }}
                    >
                      <span
                        className="x5-live-dot"
                        data-pulse={statusInfo.pulse}
                        style={{ background: statusInfo.color, color: statusInfo.color }}
                      />
                      {statusInfo.label}
                    </span>
                    <div className="flex items-center gap-2">
                      {isPad && <MTricolorBar className="w-6 hidden sm:grid" height={2.5} />}
                      <span
                        className="muted"
                        style={{
                          fontSize: 12.5,
                          fontWeight: 700,
                          letterSpacing: isPad ? "0.04em" : undefined,
                        }}
                      >
                        BMW X5 xDrive45e
                      </span>
                    </div>
                  </div>

                  {/* Mașina X5 pe halo studio / scenă panoramică My BMW PAD */}
                  <div className="relative my-2 md:my-auto md:py-3 flex items-center justify-center">
                    <VehicleHero
                      look={vehicleLook}
                      theme={theme}
                      charging={isCharging}
                      desktopStage
                      variant={uiStyle}
                    />
                  </div>

                  {/* My BMW PAD bottom showroom telemetry strip */}
                  {isPad && (
                    <motion.div
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.45, delay: 0.14, ease: EASE_OUT_EXPO }}
                      className="x5-pad-stage-strip mt-2 px-3.5 py-2.5 grid grid-cols-3 gap-2 text-center sm:text-left"
                    >
                      <div className="min-w-0">
                        <div className="muted text-[10.5px] font-semibold uppercase tracking-wider">{tr.electric}</div>
                        <div className="font-extrabold text-[15px] sm:text-[16px] tabular-nums leading-tight mt-0.5">
                          <AnimatedNumber value={d?.battery.rangeKm} format={(n) => `${Math.round(n)} ${tr.km}`} />
                        </div>
                      </div>
                      <div
                        className="min-w-0 sm:pl-3"
                        style={{ borderLeft: "1px solid var(--line)" }}
                      >
                        <div className="muted text-[10.5px] font-semibold uppercase tracking-wider">{tr.rangeWord}</div>
                        <div className="font-extrabold text-[15px] sm:text-[16px] tabular-nums leading-tight mt-0.5" style={{ color: "var(--accentBright, var(--accent))" }}>
                          <AnimatedNumber value={totalRangeKm} format={(n) => `${Math.round(n)} ${tr.km}`} />
                        </div>
                      </div>
                      <div
                        className="min-w-0 sm:pl-3"
                        style={{ borderLeft: "1px solid var(--line)" }}
                      >
                        <div className="muted text-[10.5px] font-semibold uppercase tracking-wider">{tr.petrol}</div>
                        <div className="font-extrabold text-[15px] sm:text-[16px] tabular-nums leading-tight mt-0.5">
                          <AnimatedNumber value={d?.fuel.litres} format={(n) => `${Math.round(n)} ${tr.l}`} />
                        </div>
                      </div>
                    </motion.div>
                  )}
                </motion.section>

                {/* Avertizări reale */}
                {alerts.length > 0 && (
                  <div
                    className="card p-3.5 flex items-start gap-2.5 x5-stare-alerts"
                    style={{ background: "var(--amberSoft)", borderColor: "transparent" }}
                  >
                    <AlertTriangle className="w-5 h-5 shrink-0" style={{ color: "var(--amber)" }} />
                    <div className="text-sm font-semibold" style={{ color: "var(--amber)" }}>
                      {alerts.map((a) => tr.alerts[a]).join(" · ")}
                    </div>
                  </div>
                )}

                {/* Dual Energy Card (Inel SoC / Arc BMW PAD + Benzină + Autonomie totală) */}
                <motion.div
                  initial={isPad ? { opacity: 0, y: 14 } : false}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.44, delay: isPad ? 0.06 : 0, ease: EASE_OUT_EXPO }}
                  className="card p-4 lg:p-5 x5-stare-energy flex flex-col justify-center"
                >
                  <div className="flex items-center gap-4">
                    {isPad ? (
                      <BmwPadSoCGauge soc={soc} charging={isCharging} size={108} />
                    ) : (
                      <SoCRing soc={soc} charging={isCharging} size={88} />
                    )}

                    <div className="flex-1 min-w-0 space-y-2.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <div>
                          <div className="label flex items-center gap-1">
                            <Zap className="w-3.5 h-3.5" style={{ color: isCharging ? "var(--accent)" : "var(--green)" }} />
                            {tr.electric}
                          </div>
                          <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-0.025em", lineHeight: 1.15 }}>
                            {isPad ? (
                              <AnimatedNumber
                                value={d?.battery.rangeKm}
                                format={(n) => `${Math.round(n)} ${tr.km}`}
                              />
                            ) : d?.battery.rangeKm != null ? (
                              `${d.battery.rangeKm} ${tr.km}`
                            ) : (
                              "–"
                            )}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="label flex items-center justify-end gap-1">
                            <Fuel className="w-3.5 h-3.5" style={{ color: "var(--amber)" }} />
                            {tr.petrol}
                          </div>
                          <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-0.025em", lineHeight: 1.15 }}>
                            {isPad ? (
                              <AnimatedNumber value={d?.fuel.litres} format={(n) => fmtNum(Math.round(n))} />
                            ) : (
                              fmtNum(d?.fuel.litres)
                            )}
                            <span className="muted" style={{ fontSize: 13, fontWeight: 600 }}> {tr.l}</span>
                          </div>
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-[11.5px] muted mb-1">
                          <span>{tr.tank} {fuelOnlyKm != null ? `· ${fuelOnlyKm} ${tr.km}` : ""}</span>
                          {totalRangeKm != null && (
                            <span style={{ color: "var(--text)", fontWeight: 700 }}>
                              {isPad ? (
                                <AnimatedNumber value={totalRangeKm} format={(n) => `${Math.round(n)}`} />
                              ) : (
                                totalRangeKm
                              )}{" "}
                              {tr.km} {tr.total}
                            </span>
                          )}
                        </div>
                        <div className="bar" style={{ height: 6 }}>
                          <i
                            style={{
                              width: `${Math.min(100, ((d?.fuel.litres || 0) / 69) * 100)}%`,
                              background: "var(--amber)",
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Timp rămas & oră finalizare încărcare */}
                  {isCharging && d?.battery.chargeEta && (() => {
                    const eta = d.battery.chargeEta;
                    const tilde = eta.source === "car" ? "" : "~";
                    const liveRemMin = Math.max(
                      0,
                      Math.round((new Date(eta.endAt).getTime() - Date.now()) / 60000)
                    );
                    const endClock = fmtTime(eta.endAt);
                    return (
                      <div
                        className="mt-3.5 pt-3 flex items-center justify-between gap-2 text-xs"
                        style={{ borderTop: "1px solid var(--line)" }}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-7 h-7 rounded-full flex items-center justify-center shrink-0"
                            style={{ background: "var(--accentSoft)", color: "var(--accent)" }}
                          >
                            <Clock className="w-3.5 h-3.5" />
                          </span>
                          <div className="min-w-0 leading-tight">
                            <div className="font-bold whitespace-nowrap" style={{ color: "var(--text)", fontSize: 13 }}>
                              {liveRemMin > 0 ? `${tr.until} ${tilde}${endClock}` : tr.almostFull}
                            </div>
                            {eta.powerKw != null && (
                              <div className="muted" style={{ fontSize: 11, marginTop: 1 }}>
                                {tr.power} {fmtNum(eta.powerKw, 1)} {tr.kw}
                              </div>
                            )}
                          </div>
                        </div>
                        <span
                          className="chip shrink-0"
                          style={{
                            padding: "3px 9px",
                            fontSize: 11.5,
                            background: "var(--accentSoft)",
                            color: "var(--accent)",
                            borderColor: "transparent",
                          }}
                        >
                          {liveRemMin > 0
                            ? (lang === "en" ? `${tilde}${dur(liveRemMin)} ${tr.remainingPrefix}` : `${tr.remainingPrefix} ${tilde}${dur(liveRemMin)}`)
                            : tr.finishing}
                        </span>
                      </div>
                    );
                  })()}
                </motion.div>

                {/* 4-Tile Quick Status Dock (2x2 pe mobil, 4x1 pe tablet/desktop) */}
                <motion.div
                  initial={isPad ? { opacity: 0, y: 12 } : false}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.44, delay: isPad ? 0.14 : 0, ease: EASE_OUT_EXPO }}
                  className={
                    isPad
                      ? "grid grid-cols-2 md:grid-cols-4 gap-2.5 md:gap-3.5 lg:gap-4 x5-stare-quick"
                      : "grid grid-cols-2 lg:grid-cols-4 gap-2.5 lg:gap-4 x5-stare-quick"
                  }
                >
                  <div
                    className="stat-pill flex items-center gap-2.5"
                    style={
                      isPad
                        ? ({
                            "--pillTone":
                              d?.locked === true
                                ? "var(--green)"
                                : d?.locked === false
                                ? "var(--amber)"
                                : "var(--muted)",
                          } as React.CSSProperties)
                        : undefined
                    }
                  >
                    <span
                      className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
                      style={{
                        background:
                          d?.locked === true
                            ? "var(--greenSoft)"
                            : d?.locked === false
                            ? "var(--amberSoft)"
                            : "var(--card2)",
                        color:
                          d?.locked === true
                            ? "var(--green)"
                            : d?.locked === false
                            ? "var(--amber)"
                            : "var(--muted)",
                      }}
                    >
                      {d?.locked === true ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                    </span>
                    <div className="min-w-0">
                      <div className="muted" style={{ fontSize: 11 }}>{tr.lock}</div>
                      <div className="font-bold truncate" style={{ fontSize: 13.5 }}>
                        {d?.locked === true ? tr.locked : d?.locked === false ? tr.unlocked : "–"}
                      </div>
                    </div>
                  </div>

                  <div
                    className="stat-pill flex items-center gap-2.5"
                    style={
                      isPad
                        ? ({
                            "--pillTone":
                              d?.locked === true
                                ? "var(--green)"
                                : d?.locked === false
                                ? "var(--amber)"
                                : "var(--muted)",
                          } as React.CSSProperties)
                        : undefined
                    }
                  >
                    <span
                      className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
                      style={{
                        background: d?.doorsOpen?.length ? "var(--amberSoft)" : "var(--greenSoft)",
                        color: d?.doorsOpen?.length ? "var(--amber)" : "var(--green)",
                      }}
                    >
                      <DoorOpen className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="muted" style={{ fontSize: 11 }}>{tr.access}</div>
                      <div className="font-bold truncate" style={{ fontSize: 13.5 }}>
                        {d?.doorsOpen?.length ? tr.doorOpen : tr.closed}
                      </div>
                    </div>
                  </div>

                  <div
                    className="stat-pill flex items-center gap-2.5"
                    style={
                      isPad
                        ? ({
                            "--pillTone":
                              d?.locked === true
                                ? "var(--green)"
                                : d?.locked === false
                                ? "var(--amber)"
                                : "var(--muted)",
                          } as React.CSSProperties)
                        : undefined
                    }
                  >
                    <span
                      className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
                      style={{ background: "var(--accentSoft)", color: "var(--accent)" }}
                    >
                      <Thermometer className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="muted" style={{ fontSize: 11 }}>{tr.exterior}</div>
                      <div className="font-bold truncate" style={{ fontSize: 13.5 }}>
                        {d?.outsideC != null ? `${fmtNum(d.outsideC, d.outsideC % 1 ? 1 : 0)}°C` : "–"}
                      </div>
                    </div>
                  </div>

                  <div
                    className="stat-pill flex items-center gap-2.5"
                    style={
                      isPad
                        ? ({
                            "--pillTone":
                              d?.locked === true
                                ? "var(--green)"
                                : d?.locked === false
                                ? "var(--amber)"
                                : "var(--muted)",
                          } as React.CSSProperties)
                        : undefined
                    }
                  >
                    <span
                      className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
                      style={{ background: "var(--card2)", color: "var(--muted)" }}
                    >
                      <Gauge className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="muted" style={{ fontSize: 11 }}>{tr.odometer}</div>
                      <div className="font-bold truncate" style={{ fontSize: 13.5 }}>
                        {fmtNum(d?.odometerKm)} {tr.km}
                      </div>
                    </div>
                  </div>
                </motion.div>

                {/* Detalii Baterie HV & 12V */}
                {d && (
                  <>
                    <motion.div
                      initial={isPad ? { opacity: 0, y: 14 } : false}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.44, delay: isPad ? 0.1 : 0, ease: EASE_OUT_EXPO }}
                      className="card p-4 lg:p-5 x5-stare-battery flex flex-col justify-between"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 font-semibold">
                          <BatteryCharging className="w-4 h-4" style={{ color: "var(--green)" }} />
                          {tr.hvAnd12v}
                        </div>
                        <span className="muted" style={{ fontSize: 12 }}>{ago(d.battery.at)}</span>
                      </div>
                      <div className="grid grid-cols-4 gap-2 mt-3 text-center">
                        {[
                          [tr.level, `${fmtNum(d.battery.socPct)}%`],
                          [tr.voltage, d.battery.voltageV != null ? `${fmtNum(d.battery.voltageV)} V` : "–"],
                          [tr.tempShort, d.battery.tempC != null ? `${fmtNum(d.battery.tempC)}°C` : "–"],
                          [
                            "12 V",
                            d.battery.charge12Pct != null
                              ? `${fmtNum(d.battery.charge12Pct)}%`
                              : d.battery.v12 != null
                              ? `${fmtNum(d.battery.v12, 1)} V`
                              : "–",
                          ],
                        ].map(([k, v]) => (
                          <div key={k} className="dtile">
                            <div className="muted" style={{ fontSize: 11 }}>{k}</div>
                            <div style={{ fontWeight: 700, fontSize: 14.5, marginTop: 1 }}>{v}</div>
                          </div>
                        ))}
                      </div>

                      {/* Balanță energie în baterie: gratis (birou) vs plătit (acasă/ANRE) */}
                      {d.battery.energyPool && d.battery.energyPool.totalKwh > 0.2 && (
                        <div className="mt-3 pt-3 space-y-1.5" style={{ borderTop: "1px solid var(--line)" }}>
                          <div className="flex items-center justify-between text-[11.5px] gap-2">
                            <span style={{ color: "var(--green)", fontWeight: 600 }}>
                              {tr.free} {fmtNum(d.battery.energyPool.freeKwh, 1)} {tr.kwh}
                              {d.battery.energyPool.freeRangeKm != null ? ` (~${d.battery.energyPool.freeRangeKm} ${tr.km})` : ""}
                            </span>
                            {(d.battery.energyPool.engineKwh ?? 0) >= 0.1 && (
                              <span style={{ color: "var(--accent)", fontWeight: 600 }}>
                                {tr.fromPetrol} {fmtNum(d.battery.energyPool.engineKwh ?? 0, 1)} {tr.kwh}
                              </span>
                            )}
                            <span className="muted font-semibold">
                              {tr.paid} {fmtNum(d.battery.energyPool.paidKwh, 1)} {tr.kwh}
                              {d.battery.energyPool.paidRangeKm != null ? ` (~${d.battery.energyPool.paidRangeKm} ${tr.km})` : ""}
                            </span>
                          </div>
                          <div className="bar" style={{ height: 6, display: "flex" }}>
                            <i style={{ width: `${d.battery.energyPool.freePct}%`, background: "var(--green)", borderRadius: 0 }} />
                            <i style={{ width: `${d.battery.energyPool.enginePct ?? 0}%`, background: "var(--accent)", borderRadius: 0 }} />
                            <i style={{ width: `${d.battery.energyPool.paidPct}%`, background: "var(--amber)", borderRadius: 0 }} />
                          </div>
                          {d.battery.energyPool.topPriceKwh != null && (
                            <div className="muted text-[11px]">
                              {tr.nextKwh}: {fmtNum(d.battery.energyPool.topPriceKwh, 2)} {tr.currency}
                              {d.fuelTank ? ` · ${tr.tankFuel}: ${fmtNum(d.fuelTank.avgPriceMdl, 2)} ${tr.currency}/${tr.l}` : ""}
                            </div>
                          )}
                        </div>
                      )}
                    </motion.div>

                    <motion.div
                      initial={isPad ? { opacity: 0, y: 14 } : false}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.44, delay: isPad ? 0.18 : 0, ease: EASE_OUT_EXPO }}
                      className="x5-stare-tyres"
                    >
                      <TyreCard t={d.tyresBar} at={d.tyresAt} />
                    </motion.div>
                    <motion.div
                      initial={isPad ? { opacity: 0, y: 14 } : false}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.44, delay: isPad ? 0.22 : 0, ease: EASE_OUT_EXPO }}
                      className="x5-stare-map"
                    >
                      <MapCard
                        p={d.position}
                        radarCount={radarStats?.total}
                        onOpenRadar={() => setRadarOpen(true)}
                      />
                    </motion.div>
                  </>
                )}
              </motion.div>
            )}

            {/* ================= TAB 2: CURSE ================= */}
            {tab === "curse" && d && (
              <motion.div
                key={`tab-curse-${uiStyle}`}
                initial={{ opacity: 0, y: isPad ? 12 : 8, scale: isPad ? 0.992 : 1 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: isPad ? 0.34 : 0.2, ease: EASE_OUT_EXPO }}
                className="space-y-3 lg:space-y-4"
              >
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div className="px-1">
                    {isPad && <MTricolorBar className="w-8 mb-1.5" height={2.5} shimmer />}
                    <div className="flex items-baseline justify-between md:justify-start md:gap-3">
                      <h1 style={{ fontSize: 26, fontWeight: 800, letterSpacing: "-0.03em" }}>{tr.tripsTitle}</h1>
                      <span className="muted" style={{ fontSize: 12.5 }}>
                        {tripTotals.count} {fmtCountL(lang, tripTotals.count, { ro: ["cursă", "curse"], ru: ["поездка", "поездки", "поездок"], en: ["trip", "trips"] })}
                        {tripTotals.minutes > 0 ? ` · ${dur(tripTotals.minutes)}` : ""}
                      </span>
                    </div>
                  </div>

                  <div className="md:w-[340px] shrink-0">
                    <SpringPeriodBar
                      groupId="trips"
                      lang={lang}
                      value={tripPeriod}
                      onChange={(p) => {
                        setTripPeriod(p);
                        setOpenTripId(null);
                      }}
                    />
                  </div>
                </div>

                {/* Total pe perioada selectată */}
                <motion.div
                  initial={isPad ? { opacity: 0, y: 12 } : false}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, delay: isPad ? 0.05 : 0, ease: EASE_OUT_EXPO }}
                  className="card p-4 lg:p-5 space-y-3 lg:space-y-0 lg:flex lg:items-center lg:justify-between lg:gap-6"
                >
                  <div className="space-y-2.5 lg:w-[340px] xl:w-[400px] shrink-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="flex items-baseline gap-2 min-w-0">
                        <span className="whitespace-nowrap shrink-0" style={{ fontSize: 28, fontWeight: 800, letterSpacing: "-0.03em" }}>
                          {isPad ? (
                            <AnimatedNumber value={tripTotals.km} format={(n) => fmtNum(n, 1)} />
                          ) : (
                            fmtNum(tripTotals.km, 1)
                          )}{" "}
                          <span className="muted" style={{ fontSize: 14, fontWeight: 600 }}>{tr.km}</span>
                        </span>
                        {tripTotals.km > 0 && (
                          <span
                            className="chip"
                            style={{
                              padding: "2px 8px",
                              fontSize: 11.5,
                              background: "var(--greenSoft)",
                              color: "var(--green)",
                              borderColor: "transparent",
                            }}
                          >
                            ⚡ {isPad ? <AnimatedNumber value={tripTotals.elPct} format={(n) => String(Math.round(n))} /> : tripTotals.elPct}% {tr.electricPctLabel}
                          </span>
                        )}
                      </div>
                      <span className="muted" style={{ fontSize: 12 }}>
                        {tr.periodTitles[tripPeriod]}
                      </span>
                    </div>

                    {tripTotals.km > 0 && (
                      <div className="bar" style={{ height: 6, display: "flex" }}>
                        <i style={{ width: `${tripTotals.elPct}%`, background: "var(--green)", borderRadius: 0 }} />
                        <i style={{ width: `${Math.max(0, 100 - tripTotals.elPct)}%`, background: "var(--amber)", borderRadius: 0 }} />
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-4 gap-2 lg:gap-2.5 text-center lg:flex-1">
                    {[
                      [tr.totalCost, tripTotals.costMdl > 0 ? `~${fmtNum(tripTotals.costMdl, 0)} ${tr.currency}` : `0 ${tr.currency}`],
                      [tr.costPer100Short, tripTotals.costPer100 != null ? `${fmtNum(tripTotals.costPer100, 0)} ${tr.currency}` : "–"],
                      [tr.electric, `${fmtNum(tripTotals.elKm, 1)} ${tr.km}`],
                      [tr.petrol, `${fmtNum(tripTotals.fuelL, 1)} ${tr.l}`],
                    ].map(([k, v]) => (
                      <div key={k} className="dtile">
                        <div className="muted" style={{ fontSize: 10.5 }}>{k}</div>
                        <div style={{ fontWeight: 700, fontSize: 13 }}>{v}</div>
                      </div>
                    ))}
                  </div>
                </motion.div>

                {tripsByDay.length === 0 && (
                  <div className="card p-5 muted text-sm text-center">
                    {tr.noTripsInPeriod} ({tr.periodTitles[tripPeriod].toLowerCase()}).
                  </div>
                )}

                {tripsByDay.length > 0 && (
                  <div className="space-y-3 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-5 lg:items-start">
                    <div className="space-y-3 lg:col-span-5">
                      {/* Unește curse: mod de selecție, fără intrări în fiecare cursă */}
                      <div className="flex items-center justify-between gap-2">
                        <span className="muted" style={{ fontSize: 11.5 }}>
                          {selectMode
                            ? `${tr.tapTripsToMerge}${selectedTrips.length ? ` — ${selectedTrips.length} ${tr.selectedCount}` : ""}`
                            : ""}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectMode((v) => !v);
                            setSelectedTrips([]);
                          }}
                          className="chip cursor-pointer"
                          style={{ padding: "5px 10px", fontSize: 11.5 }}
                        >
                          {selectMode ? tr.cancel : tr.mergeTripsBtn}
                        </button>
                      </div>

                      {tripsByDay.map((g) => (
                        <div key={g.key} className="card overflow-hidden">
                          <div
                            className="flex items-center justify-between px-4 py-2"
                            style={{ background: "var(--card2)" }}
                          >
                            <span className="font-semibold" style={{ fontSize: 12.5, textTransform: "capitalize" }}>
                              {g.label} <span className="muted font-normal">· {g.items.length}</span>
                            </span>
                            <span className="muted" style={{ fontSize: 12 }}>
                              {fmtNum(g.km, 1)} {tr.km}{g.costMdl > 0 ? ` · ~${fmtNum(g.costMdl, 0)} ${tr.currency}` : ""}
                            </span>
                          </div>
                          {g.items.map((t, i) => {
                            const effFuelL = t.fuelL ?? t.estimatedFuelL ?? 0;
                            const isDesktopActive = isDesktop && !selectMode && activeDesktopTrip?.id === t.id;
                            return (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => (selectMode ? toggleTripSelect(t.id) : setOpenTripId(t.id))}
                                className={`w-full text-left px-4 py-3 tap-row cursor-pointer ${i ? "row" : ""} ${
                                  isDesktopActive ? "x5-row-active" : ""
                                }`}
                                style={
                                  selectMode && selectedTrips.includes(t.id)
                                    ? { background: "var(--accentSoft)" }
                                    : undefined
                                }
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="min-w-0 flex items-center gap-1.5">
                                    {selectMode && (
                                      <span
                                        className="shrink-0 flex items-center justify-center"
                                        style={{
                                          width: 18,
                                          height: 18,
                                          borderRadius: 9,
                                          border: "1.5px solid var(--muted)",
                                          fontSize: 11,
                                          lineHeight: 1,
                                          background: selectedTrips.includes(t.id) ? "var(--accent)" : "transparent",
                                          color: selectedTrips.includes(t.id) ? "#fff" : "transparent",
                                        }}
                                      >
                                        ✓
                                      </span>
                                    )}
                                    <span className="font-semibold shrink-0" style={{ fontSize: 13.5 }}>
                                      {fmtTime(t.startAt)}–{t.ongoing ? tr.now : fmtTime(t.endAt)}
                                    </span>
                                    {t.ongoing ? (
                                      <span
                                        className="chip"
                                        style={{
                                          padding: "1px 7px",
                                          fontSize: 10.5,
                                          background: "var(--greenSoft)",
                                          color: "var(--green)",
                                          borderColor: "transparent",
                                        }}
                                      >
                                        {tr.inMotion}
                                      </span>
                                    ) : (
                                      <span className="muted truncate flex items-center gap-1" style={{ fontSize: 12.5 }}>
                                        <span className="truncate">{t.fromName || "–"}</span>
                                        <ArrowRight className="w-2.5 h-2.5 shrink-0" />
                                        <span className="truncate">{t.toName || "–"}</span>
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <span style={{ fontSize: 14.5, fontWeight: 800 }}>
                                      {fmtNum(t.km, 1)} {tr.km}
                                    </span>
                                    <ChevronRight className="w-4 h-4 muted" />
                                  </div>
                                </div>
                                <div className="flex items-center justify-between gap-2 mt-1 muted" style={{ fontSize: 12 }}>
                                  <div className="truncate">
                                    {dur(t.minutes)}
                                    {(t.stopMinutes ?? 0) > 0 && (
                                      <span className="muted"> · {tr.stopLabel} {dur(t.stopMinutes!)}</span>
                                    )}
                                    {t.electricKm != null && (
                                      <span style={{ color: "var(--green)", fontWeight: 600 }}>
                                        {" "}· ⚡ {fmtNum(t.electricKm, 1)} {tr.km}
                                      </span>
                                    )}
                                    {effFuelL > 0 && ` · ${t.fuelL != null ? fmtNum(t.fuelL, 1) : `~${fmtNum(effFuelL, 1)}`} ${tr.l}`}
                                    {t.socStartPct != null && t.socEndPct != null && ` · ${fmtNum(t.socStartPct)}→${fmtNum(t.socEndPct)}%`}
                                  </div>
                                  <div className="shrink-0 font-semibold">
                                    {t.totalCostMdl != null ? (
                                      t.chargedAtWork && t.totalCostMdl === 0 ? (
                                        <span style={{ color: "var(--green)" }}>0 {tr.currency}</span>
                                      ) : (
                                        <span style={{ color: "var(--text)" }}>
                                          ~{fmtNum(t.totalCostMdl, 1)} {tr.currency}{t.costEstimated ? "*" : ""}
                                        </span>
                                      )
                                    ) : (
                                      "–"
                                    )}
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </div>

                    {/* Desktop Sticky Trip Detail Inspector */}
                    {activeDesktopTrip && (
                      <div className="hidden lg:block lg:col-span-7 lg:sticky lg:top-6">
                        <div className="card p-5 space-y-3.5">
                          <div className="flex items-baseline justify-between gap-3 pb-2.5" style={{ borderBottom: "1px solid var(--line)" }}>
                            <div className="min-w-0">
                              <div className="truncate" style={{ fontSize: 19, fontWeight: 800, letterSpacing: "-0.025em" }}>
                                {fmtNum(activeDesktopTrip.km, 1)} {tr.km} · {dur(activeDesktopTrip.minutes)}
                              </div>
                              <div className="muted truncate mt-0.5" style={{ fontSize: 12.5, textTransform: "capitalize" }}>
                                {dayLabel(activeDesktopTrip.startAt)} · {fmtTime(activeDesktopTrip.startAt)}–
                                {activeDesktopTrip.ongoing ? tr.now : fmtTime(activeDesktopTrip.endAt)}
                              </div>
                            </div>
                          </div>
                          {renderTripDetail(activeDesktopTrip, 250)}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </motion.div>
            )}

            {/* Bară flotantă: unește cursele selectate */}
            {tab === "curse" && selectMode && (
              <div
                className="fixed left-1/2 z-50 flex items-center gap-2 px-3 py-2 bottom-[calc(env(safe-area-inset-bottom,0px)+78px)] lg:bottom-6"
                style={{
                  transform: "translateX(-50%)",
                  background: "var(--card)",
                  border: "1px solid var(--line)",
                  borderRadius: 999,
                  boxShadow: "0 10px 30px rgba(0,0,0,.28)",
                }}
              >
                <span className="muted" style={{ fontSize: 12 }}>
                  {selectedTrips.length < 2
                    ? tr.pickAtLeast2
                    : `${selectedTrips.length} ${tr.tripsSelected}`}
                </span>
                <button
                  type="button"
                  disabled={selectedTrips.length < 2}
                  onClick={mergeSelectedTrips}
                  className="chip cursor-pointer"
                  style={{
                    padding: "6px 12px",
                    fontSize: 12,
                    fontWeight: 700,
                    background: selectedTrips.length < 2 ? "var(--card2)" : "var(--accent)",
                    color: selectedTrips.length < 2 ? "var(--muted)" : "#fff",
                    borderColor: "transparent",
                  }}
                >
                  {tr.mergeBtn}
                </button>
              </div>
            )}
            {tab === "incarcari" && d && (
              <motion.div
                key={`tab-incarcari-${uiStyle}`}
                initial={{ opacity: 0, y: isPad ? 12 : 8, scale: isPad ? 0.992 : 1 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: isPad ? 0.34 : 0.2, ease: EASE_OUT_EXPO }}
                className="space-y-3 lg:space-y-4"
              >
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div className="px-1">
                    {isPad && <MTricolorBar className="w-8 mb-1.5" height={2.5} shimmer />}
                    <div className="flex items-baseline justify-between md:justify-start md:gap-3">
                      <h1 style={{ fontSize: 26, fontWeight: 800, letterSpacing: "-0.03em" }}>{tr.energyTitle}</h1>
                      <span className="muted" style={{ fontSize: 12.5 }}>
                        {chargeTotals.count} {fmtCountL(lang, chargeTotals.count, { ro: ["sesiune", "sesiuni"], ru: ["сессия", "сессии", "сессий"], en: ["session", "sessions"] })}
                        {chargeTotals.minutes > 0 ? ` · ${dur(chargeTotals.minutes)}` : ""}
                      </span>
                    </div>
                  </div>

                  <div className="hidden md:flex md:items-center md:gap-2.5 shrink-0">
                    <div
                      className="inline-flex items-center p-1 rounded-[12px]"
                      style={{ background: "var(--card)", border: "1px solid var(--line)" }}
                      role="tablist"
                      aria-label={tr.energyTypeAria}
                    >
                      {([
                        ["toate", tr.all],
                        ["electric", tr.electric],
                        ["benzina", tr.petrol],
                      ] as const).map(([k, label]) => {
                        const active = energyKind === k;
                        return (
                          <button
                            key={k}
                            role="tab"
                            aria-selected={active}
                            onClick={() => setEnergyKind(k)}
                            className="px-3 h-7 rounded-[8px] text-[12px] font-semibold cursor-pointer transition-colors whitespace-nowrap"
                            style={{
                              background: active ? "var(--accent)" : "transparent",
                              color: active ? "#fff" : "var(--muted)",
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="w-[320px]">
                      <SpringPeriodBar
                        groupId="charges-desktop"
                        lang={lang}
                        value={chargePeriod}
                        onChange={(p) => {
                          setChargePeriod(p);
                          setOpenChargeId(null);
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Live Active Charging Banner */}
                {isCharging && (
                  <div
                    className="card p-4 space-y-2.5"
                    style={{
                      background: "linear-gradient(135deg, var(--accentSoft), var(--greenSoft))",
                      borderColor: "var(--accentSoft)",
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-bold" style={{ color: "var(--accent)" }}>
                        <span
                          className="x5-live-dot"
                          data-pulse="true"
                          style={{ background: "var(--accent)", color: "var(--accent)" }}
                        />
                        {tr.activeChargingNow}
                      </div>
                      <span style={{ fontSize: 18, fontWeight: 800 }}>
                        {fmtNum(d.battery.socPct)}%
                      </span>
                    </div>
                    <div className="bar" style={{ height: 8 }}>
                      <i
                        className="x5-charge-bar"
                        style={{
                          width: `${Math.max(4, Math.min(100, d.battery.socPct || 0))}%`,
                          background: "linear-gradient(90deg, var(--accent), var(--green))",
                        }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs muted">
                      <span>
                        {d.battery.chargeEta
                          ? (() => {
                              const eta = d.battery.chargeEta;
                              const tilde = eta.source === "car" ? "" : "~";
                              const liveRemMin = Math.max(
                                0,
                                Math.round((new Date(eta.endAt).getTime() - Date.now()) / 60000)
                              );
                              return liveRemMin > 0
                                ? (lang === "en"
                                  ? `${tr.until} ${tilde}${fmtTime(eta.endAt)} · ${tilde}${dur(liveRemMin)} ${tr.remainingPrefix}`
                                  : `${tr.until} ${tilde}${fmtTime(eta.endAt)} · ${tr.remainingPrefix} ${tilde}${dur(liveRemMin)}`)
                                : tr.almostFull;
                            })()
                          : d.battery.rangeKm != null
                          ? `${tr.rangeWord} ${d.battery.rangeKm} ${tr.km}`
                          : tr.hvBattery}
                      </span>
                      <span>
                        {d.battery.chargePowerKw != null ? `${fmtNum(d.battery.chargePowerKw, 1)} ${tr.kw} · ` : ""}
                        {d.battery.voltageV != null ? `${fmtNum(d.battery.voltageV)} V` : ""}
                        {d.battery.tempC != null ? ` · ${fmtNum(d.battery.tempC)}°C` : ""}
                      </span>
                    </div>
                  </div>
                )}

                <div className="md:hidden space-y-2.5">
                  <SpringPeriodBar
                    groupId="charges"
                    lang={lang}
                    value={chargePeriod}
                    onChange={(p) => {
                      setChargePeriod(p);
                      setOpenChargeId(null);
                    }}
                  />
                  <div className="flex gap-1.5 px-1" role="tablist" aria-label={tr.energyTypeAria}>
                    {([
                      ["toate", tr.all],
                      ["electric", tr.electric],
                      ["benzina", tr.petrol],
                    ] as const).map(([k, label]) => (
                      <button
                        key={k}
                        role="tab"
                        aria-selected={energyKind === k}
                        onClick={() => setEnergyKind(k)}
                        className="chip cursor-pointer"
                        style={{
                          padding: "6px 14px",
                          fontSize: 12.5,
                          fontWeight: 600,
                          background: energyKind === k ? "var(--accent)" : undefined,
                          color: energyKind === k ? "#fff" : undefined,
                          borderColor: energyKind === k ? "transparent" : undefined,
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Summary cards: uniform height, matching 3-tile grid and symmetric 50/50 split */}
                <div className={energyKind === "toate" ? "space-y-3 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-4 lg:items-stretch" : "space-y-3"}>
                  {energyKind !== "electric" && (
                    <div className="card p-4 flex flex-col justify-between gap-2.5 h-full">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-sm font-semibold">
                          <Fuel className="w-4 h-4 shrink-0" style={{ color: "var(--amber, #f59e0b)" }} />
                          <span>{tr.petrol} · {tr.periodTitles[chargePeriod].toLowerCase()}</span>
                        </div>
                        <span className="muted shrink-0" style={{ fontSize: 12 }}>
                          {fuelTotals.count} {fmtCountL(lang, fuelTotals.count, { ro: ["alimentare", "alimentări"], ru: ["заправка", "заправки", "заправок"], en: ["refuel", "refuels"] })}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="dtile flex flex-col justify-center min-h-[66px]" style={{ padding: "8px 6px" }}>
                          <div className="muted truncate" style={{ fontSize: 10 }}>{tr.litres}</div>
                          <div className="whitespace-nowrap mt-0.5" style={{ fontWeight: 800, fontSize: 15 }}>
                            {fmtNum(fuelTotals.litres, 0)} {tr.l}
                          </div>
                          <div className="muted truncate mt-0.5" style={{ fontSize: 10 }}>
                            {fuelTotals.count} {fmtCountL(lang, fuelTotals.count, { ro: ["alimentare", "alimentări"], ru: ["заправка", "заправки", "заправок"], en: ["refuel", "refuels"] })}
                          </div>
                        </div>
                        <div className="dtile flex flex-col justify-center min-h-[66px]" style={{ padding: "8px 6px" }}>
                          <div className="muted truncate" style={{ fontSize: 10 }}>{tr.cost}</div>
                          <div className="whitespace-nowrap mt-0.5" style={{ fontWeight: 800, fontSize: 15 }}>
                            {fmtNum(fuelTotals.costMdl, 0)} {tr.currency}
                          </div>
                          <div className="muted truncate mt-0.5" style={{ fontSize: 10 }}>
                            {tr.periodTitles[chargePeriod].toLowerCase()}
                          </div>
                        </div>
                        <div className="dtile flex flex-col justify-center min-h-[66px]" style={{ padding: "8px 6px" }}>
                          <div className="muted truncate" style={{ fontSize: 10 }}>{tr.avgPrice}</div>
                          <div className="whitespace-nowrap mt-0.5" style={{ fontWeight: 800, fontSize: 15 }}>
                            {fuelTotals.avg != null ? `${fmtNum(fuelTotals.avg, 2)} ${tr.currency}/${tr.l}` : "—"}
                          </div>
                          <div className="muted truncate mt-0.5" style={{ fontSize: 10 }}>
                            {d.tariffs?.fuelCostMdl != null ? `ANRE ${fmtNum(d.tariffs.fuelCostMdl, 2)}` : "—"}
                          </div>
                        </div>
                      </div>

                      <div className="muted flex items-center justify-between gap-2 flex-wrap pt-2" style={{ fontSize: 11.5, borderTop: "1px solid var(--line)" }}>
                        <span>
                          {tr.anreRef}: <b>{d.tariffs?.fuelCostMdl != null ? `${fmtNum(d.tariffs.fuelCostMdl, 2)} ${tr.currency}/${tr.l}` : "—"}</b>
                        </span>
                        {d.fuelTank?.avgPriceMdl ? (
                          <span>
                            {tr.tankAverage}: <b>{fmtNum(d.fuelTank.avgPriceMdl, 2)} {tr.currency}/{tr.l}</b>
                          </span>
                        ) : null}
                      </div>
                    </div>
                  )}

                  {energyKind !== "benzina" && (
                    <div className="card p-4 flex flex-col justify-between gap-2.5 h-full">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-sm font-semibold">
                          <Zap className="w-4 h-4 shrink-0" style={{ color: "var(--accent)" }} />
                          <span>{tr.electric} · {tr.periodTitles[chargePeriod].toLowerCase()}</span>
                        </div>
                        <span className="muted shrink-0" style={{ fontSize: 12 }}>
                          {fmtNum(chargeTotals.totalKwh, 1)} {tr.kwh} {tr.total}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div
                          className="dtile flex flex-col justify-center min-h-[66px]"
                          style={{
                            background: "var(--greenSoft)",
                            borderColor: "color-mix(in srgb, var(--green) 24%, transparent)",
                            padding: "8px 6px",
                          }}
                        >
                          <div className="muted truncate" style={{ fontSize: 10 }}>{tr.freeOfficeLabel}</div>
                          <div className="whitespace-nowrap mt-0.5" style={{ fontWeight: 800, fontSize: 15, color: "var(--green)" }}>
                            {fmtNum(chargeTotals.freeKwh, 1)} {tr.kwh}
                          </div>
                          <div className="muted truncate mt-0.5" style={{ fontSize: 10 }}>
                            −{fmtNum(chargeTotals.freeSavedMdl, 0)} {tr.currency}
                          </div>
                        </div>
                        <div className="dtile flex flex-col justify-center min-h-[66px]" style={{ padding: "8px 6px" }}>
                          <div className="muted truncate" style={{ fontSize: 10 }}>{tr.paidAnreLabel}</div>
                          <div className="whitespace-nowrap mt-0.5" style={{ fontWeight: 800, fontSize: 15 }}>
                            {fmtNum(chargeTotals.paidKwh, 1)} {tr.kwh}
                          </div>
                          <div className="muted truncate mt-0.5" style={{ fontSize: 10 }}>
                            ~{fmtNum(chargeTotals.paidCostMdl, 0)} {tr.currency}
                          </div>
                        </div>
                        <div className="dtile flex flex-col justify-center min-h-[66px]" style={{ padding: "8px 6px" }}>
                          <div className="muted truncate" style={{ fontSize: 10 }}>{tr.costPer100}</div>
                          <div className="whitespace-nowrap mt-0.5" style={{ fontWeight: 800, fontSize: 15 }}>
                            {chargeTotals.costPer100 != null ? `${fmtNum(chargeTotals.costPer100, 0)} ${tr.currency}` : "–"}
                          </div>
                          <div className="muted truncate mt-0.5" style={{ fontSize: 10 }}>
                            {fmtNum(chargeTotals.pKm, 0)} {tr.km}
                          </div>
                        </div>
                      </div>

                      <div className="muted flex items-center justify-between gap-2 flex-wrap pt-2" style={{ fontSize: 11.5, borderTop: "1px solid var(--line)" }}>
                        <span>
                          {chargeTotals.savedVsPetrolMdl > 0 ? (
                            <>
                              {tr.savedVsPetrol}:{" "}
                              <b style={{ color: "var(--green)" }}>~{fmtNum(chargeTotals.savedVsPetrolMdl, 0)} {tr.currency}</b>
                            </>
                          ) : (
                            `${chargeTotals.count} ${fmtCountL(lang, chargeTotals.count, { ro: ["sesiune", "sesiuni"], ru: ["сессия", "сессии", "сессий"], en: ["session", "sessions"] })}`
                          )}
                        </span>
                        {chargeTotals.pFuelL > 0 && (
                          <span>
                            {tr.petrol}: <b>{fmtNum(chargeTotals.pFuelL, 1)} {tr.l}</b> (~{fmtNum(chargeTotals.pFuelCost, 0)} {tr.currency})
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Main list + inspector: aligned on exact same 50/50 split as summary cards above */}
                <div className={energyKind !== "benzina" && activeDesktopCharge ? "space-y-3 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-4 lg:items-start" : "space-y-3"}>
                  <div className="card overflow-hidden">
                    <div className="lg:max-h-[560px] lg:overflow-y-auto">
                    {energyRows.length === 0 && (
                      <div className="p-5 muted text-sm text-center">
                        {energyKind === "benzina" ? tr.noRefuels : energyKind === "electric" ? tr.noCharges : tr.noEnergyEntries} {tr.inSelectedPeriod} ({tr.periodTitles[chargePeriod].toLowerCase()}).
                      </div>
                    )}
                    {energyRows.map((row, i) => row.kind === "f" ? (
                      <RefuelRow key={"f" + (row.r.id || row.r.at)} r={row.r} divider={i > 0} onSaved={() => load(true)} />
                    ) : ((c) => {
                      const isDesktopActive = isDesktop && activeDesktopCharge?.id === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setOpenChargeId(c.id)}
                          className={`w-full text-left px-4 py-3 tap-row cursor-pointer ${i ? "row" : ""} ${
                            isDesktopActive ? "x5-row-active" : ""
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0 flex items-center gap-1.5">
                              <Zap className="w-4 h-4 shrink-0" style={{ color: "var(--accent)" }} aria-label={tr.electricChargeAria} />
                              <span className="font-semibold shrink-0" style={{ fontSize: 13.5, textTransform: "capitalize" }}>
                                {dayLabel(c.startAt)}
                              </span>
                              <span className="muted shrink-0" style={{ fontSize: 12.5 }}>
                                {fmtTime(c.startAt)}–{c.ongoing ? tr.now : fmtTime(c.endAt)}
                              </span>
                              {c.place && (
                                <span className="muted truncate" style={{ fontSize: 12.5 }}>· {c.place}</span>
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <span style={{ fontSize: 14.5, fontWeight: 800 }}>
                                {fmtNum(c.socStartPct)}
                                <span className="muted font-semibold">→</span>
                                <span style={{ color: "var(--green)" }}>{fmtNum(c.socEndPct)}%</span>
                              </span>
                              <ChevronRight className="w-4 h-4 muted" />
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-1 muted" style={{ fontSize: 12 }}>
                            <div className="truncate">
                              {dur(c.minutes)}
                              {c.kwh != null ? ` · +${fmtNum(c.kwh, 1)} ${tr.kwh}` : ""}
                              {c.avgKw != null ? ` · ${fmtNum(c.avgKw, 1)} ${tr.kw}` : ""}
                            </div>
                            <div className="shrink-0 font-semibold">
                              {c.kwh != null && c.freeAtWork ? (
                                <span style={{ color: "var(--green)" }}>0 {tr.currency} {tr.freeParen}</span>
                              ) : c.kwh != null && c.costMdl != null ? (
                                <span style={{ color: "var(--text)" }}>~{fmtNum(c.costMdl, 1)} {tr.currency}</span>
                              ) : (
                                "–"
                              )}
                            </div>
                          </div>
                          {c.ongoing && (
                            <div className="mt-2 flex items-center gap-2">
                              <div className="bar flex-1">
                                <i
                                  className="x5-charge-bar"
                                  style={{ width: `${c.socEndPct || 0}%`, background: "var(--accent)" }}
                                />
                              </div>
                              <span
                                className="chip"
                                style={{
                                  padding: "1px 8px",
                                  fontSize: 10.5,
                                  background: "var(--accentSoft)",
                                  color: "var(--accent)",
                                  borderColor: "transparent",
                                }}
                              >
                                {tr.inProgress}
                              </span>
                            </div>
                          )}
                        </button>
                      );
                    })(row.c))}
                    </div>
                    {filteredCharges.length > 0 && (
                      <div className="px-4 py-2.5 muted row" style={{ fontSize: 11.5 }}>
                        {tr.freePlacesNote}: <b>0 {tr.currency}/{tr.kwh}</b> · {tr.garageLabel}:{" "}
                        <b>{fmtNum(d.tariffs?.homePowerCostMdl ?? d.tariffs?.powerCostMdl ?? 4.58, 2)} {tr.currency}/{tr.kwh}</b>
                        {d.tariffs?.homePowerVatPct
                          ? ` (ANRE ${fmtNum(d.tariffs?.powerCostMdl ?? 4.58, 2)} + ${d.tariffs.homePowerVatPct}% ${tr.vatShort})`
                          : ""}{" "}
                        · {tr.petrol}: <b>{fmtNum(d.tariffs?.fuelCostMdl ?? 27.66, 2)} {tr.currency}/{tr.l}</b> (ANRE
                        {d.tariffs?.anreFuelDate ? ` · ${d.tariffs.anreFuelDate}` : ""}).
                      </div>
                    )}
                  </div>

                  {/* Desktop Sticky Charge Session Inspector */}
                  {energyKind !== "benzina" && activeDesktopCharge && (
                    <div className="hidden lg:block lg:sticky lg:top-6">
                      <div className="card p-4 space-y-3">
                        <div className="pb-2.5" style={{ borderBottom: "1px solid var(--line)" }}>
                          <div className="truncate" style={{ fontSize: 17.5, fontWeight: 800, letterSpacing: "-0.025em" }}>
                            {fmtNum(activeDesktopCharge.socStartPct)}→{fmtNum(activeDesktopCharge.socEndPct)}% · {dur(activeDesktopCharge.minutes)}
                          </div>
                          <div className="muted truncate mt-0.5" style={{ fontSize: 12, textTransform: "capitalize" }}>
                            {dayLabel(activeDesktopCharge.startAt)} · {fmtTime(activeDesktopCharge.startAt)}–
                            {activeDesktopCharge.ongoing ? tr.now : fmtTime(activeDesktopCharge.endAt)}
                            {activeDesktopCharge.place ? ` · ${activeDesktopCharge.place}` : ""}
                          </div>
                        </div>
                        {renderChargeDetail(activeDesktopCharge)}
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            {/* ================= TAB 4: SERVICE & SISTEM ================= */}
            {tab === "service" && d && (
              <motion.div
                key={`tab-service-${uiStyle}`}
                initial={{ opacity: 0, y: isPad ? 12 : 8, scale: isPad ? 0.992 : 1 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: isPad ? 0.34 : 0.2, ease: EASE_OUT_EXPO }}
                className="space-y-3 lg:space-y-4"
              >
                <div className="flex items-end justify-between px-1 gap-2">
                  <div>
                    {isPad && <MTricolorBar className="w-8 mb-1.5" height={2.5} shimmer />}
                    <h1 style={{ fontSize: 26, fontWeight: 800, letterSpacing: "-0.03em" }}>
                      {tr.serviceTitle}
                    </h1>
                  </div>
                  <span
                    className="chip shrink-0"
                    style={{
                      padding: "4px 10px",
                      fontSize: 11.5,
                      background: "var(--greenSoft)",
                      color: "var(--green)",
                      borderColor: "transparent",
                    }}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Read-Only E2E
                  </span>
                </div>

                {/* Selector limbă: mobil only (pe desktop e permanent în sidebar) */}
                <div className="card px-4 py-3 flex items-center justify-between gap-3 lg:hidden">
                  <div className="font-semibold text-sm">{tr.language}</div>
                  <div className="flex items-center gap-1.5">
                    {([
                      ["ro", "RO"],
                      ["ru", "RU"],
                      ["en", "EN"],
                    ] as [LiveLang, string][]).map(([code, lbl]) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => setLang(code)}
                        className="chip cursor-pointer"
                        style={{
                          padding: "5px 11px",
                          fontSize: 12,
                          fontWeight: 700,
                          background: lang === code ? "var(--accent)" : "var(--card2)",
                          color: lang === code ? "#fff" : "var(--muted)",
                          borderColor: "transparent",
                        }}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Row 1: Panou compact unificat cu selectoare tip listă */}
                <VehicleAppearanceCard
                  look={vehicleLook}
                  theme={theme}
                  uiStyle={uiStyle}
                  uiStyleBusy={uiStyleBusy}
                  uiStyleMsg={uiStyleMsg}
                  onSelectUiStyle={handleSelectUiStyle}
                  onChange={setVehicleLook}
                  onSaved={() => load(true)}
                />

                {/* Row 2: Plan service (stânga) | Setări prețuri (dreapta) — 50/50 stretch */}
                <div className="space-y-3 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-4 lg:items-stretch">
                  <ServicePlanCard
                    items={d.servicePlan || []}
                    odometerKm={d.odometerKm}
                    onSaved={() => load(false)}
                  />
                  <PricesCard d={d} onSaved={() => load(true)} />
                </div>

                {/* Row 3: Benzină (stânga) | Radar & Camere (dreapta) — 50/50 stretch */}
                <div className="space-y-3 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-4 lg:items-stretch">
                  <FuelCard d={d} onSaved={() => load(true)} />

                  {/* Radar & Camere (MD / RO / BG / GR) */}
                  <div className="card p-4 h-full flex flex-col justify-between gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap">
                        <Radar className="w-4 h-4 shrink-0" style={{ color: "var(--accent)" }} />
                        {tr.radarAndCameras}
                      </div>
                      <button
                        type="button"
                        onClick={() => setRadarOpen(true)}
                        className="chip cursor-pointer shrink-0"
                        style={{ padding: "4px 10px", fontSize: 12, background: "var(--accentSoft)", color: "var(--accent)", borderColor: "transparent" }}
                      >
                        {tr.openMap}
                      </button>
                    </div>
                    <div className="grid grid-cols-4 gap-2 text-center">
                      {[
                        [tr.countries.md, radarStats ? String(radarStats.md) : "–"],
                        [tr.countries.ro, radarStats ? String(radarStats.ro) : "–"],
                        [tr.countries.bg, radarStats ? String(radarStats.bg ?? 0) : "–"],
                        [tr.countries.gr, radarStats ? String(radarStats.gr ?? 0) : "–"],
                      ].map(([k, v]) => (
                        <div key={k} className="dtile flex flex-col justify-center min-h-[54px]" style={{ padding: "7px 6px" }}>
                          <div className="muted truncate" style={{ fontSize: 10.5 }}>{k}</div>
                          <div style={{ fontWeight: 700, fontSize: 15 }}>{v}</div>
                        </div>
                      ))}
                    </div>
                    <div className="muted pt-2" style={{ fontSize: 11.5, borderTop: "1px solid var(--line)" }}>
                      {radarStats
                        ? `${radarStats.chisinau} ${tr.chisinau} · ${radarStats.fixed} ${tr.fixedLower} · ${radarStats.mobile} ${tr.mobileLower} · ${tr.syncMguActive}`
                        : tr.loadingCams}
                    </div>
                  </div>
                </div>

                {/* Row 4: Locuri salvate (stânga) | Aplicația din mașină (dreapta) — 50/50 stretch */}
                <div className={d.health ? "space-y-3 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-4 lg:items-stretch" : "space-y-3"}>
                  {/* Locuri salvate configurabile */}
                  <div className="card overflow-hidden h-full flex flex-col">
                    <div className="px-4 py-3 flex items-center justify-between gap-2">
                      <div className="text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap">
                        <MapPin className="w-4 h-4 shrink-0" style={{ color: "var(--accent)" }} />
                        {tr.savedPlaces}
                      </div>
                      {d.position && (
                        <button
                          type="button"
                          className="chip cursor-pointer shrink-0"
                          onClick={() => setAddingPlace((v) => !v)}
                          style={{ padding: "4px 10px", fontSize: 12, background: "var(--accentSoft)", color: "var(--accent)", borderColor: "transparent" }}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          {tr.savePlace}
                        </button>
                      )}
                    </div>

                    {addingPlace && d.position && (
                      <div className="row px-4 py-3 space-y-2.5" style={{ background: "var(--card2)" }}>
                        <div className="muted" style={{ fontSize: 12 }}>
                          {tr.carPosNow}:{" "}
                          <b>
                            {d.position.address ||
                              `${d.position.latitude.toFixed(4)}, ${d.position.longitude.toFixed(4)}`}
                          </b>
                        </div>
                        <input
                          type="text"
                          placeholder={tr.placeNamePlaceholder}
                          value={placeNameInput}
                          onChange={(e) => setPlaceNameInput(e.target.value)}
                          style={{
                            width: "100%",
                            padding: "9px 12px",
                            borderRadius: 12,
                            border: "1px solid var(--line)",
                            background: "var(--cardSolid)",
                            color: "var(--text)",
                            fontSize: 14,
                          }}
                        />
                        <label className="flex items-center gap-2 text-sm cursor-pointer">
                          <input
                            type="checkbox"
                            checked={placeFreeInput}
                            onChange={(e) => setPlaceFreeInput(e.target.checked)}
                          />
                          <span>{tr.freeChargingHere}</span>
                        </label>
                        {!placeFreeInput && (
                          <label className="flex items-center gap-2 text-sm cursor-pointer">
                            <input
                              type="checkbox"
                              checked={placeVatInput}
                              onChange={(e) => setPlaceVatInput(e.target.checked)}
                            />
                            <span>{tr.addVat20}</span>
                          </label>
                        )}
                        <div className="flex gap-2">
                          <button
                            type="button"
                            className="btn btn-primary flex-1 cursor-pointer"
                            disabled={placeBusy || !placeNameInput.trim()}
                            onClick={saveCurrentLocation}
                          >
                            {tr.save}
                          </button>
                          <button
                            type="button"
                            className="btn px-4 cursor-pointer"
                            onClick={() => setAddingPlace(false)}
                          >
                            {tr.cancel}
                          </button>
                        </div>
                      </div>
                    )}

                    {(d.savedPlaces || []).map((pl) => (
                      <div key={pl.id} className="row px-4 py-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold truncate">{pl.name}</div>
                          <div className="muted" style={{ fontSize: 11.5 }}>
                            {tr.radius} ±{pl.radiusM} m · {pl.lat.toFixed(4)}, {pl.lon.toFixed(4)}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={placeBusy}
                            onClick={() => togglePlaceFree(pl)}
                            className="chip cursor-pointer"
                            title={tr.toggleFreeTitle}
                            style={{
                              background: pl.freeCharging ? "var(--greenSoft)" : "var(--card2)",
                              color: pl.freeCharging ? "var(--green)" : "var(--muted)",
                              borderColor: "transparent",
                            }}
                          >
                            {pl.freeCharging
                              ? `0 ${tr.currency}/${tr.kwh}`
                              : `${fmtNum((d.tariffs?.powerCostMdl ?? 4.58) * (1 + (pl.vatPct || 0) / 100), 2)} ${tr.currency}`}
                          </button>
                          {!pl.freeCharging && (
                            <button
                              type="button"
                              disabled={placeBusy}
                              onClick={() => togglePlaceVat(pl)}
                              className="chip cursor-pointer"
                              title={tr.toggleVatTitle}
                              style={{
                                background: (pl.vatPct || 0) > 0 ? "var(--accentSoft)" : "var(--card2)",
                                color: (pl.vatPct || 0) > 0 ? "var(--accent)" : "var(--muted)",
                                borderColor: "transparent",
                              }}
                            >
                              {(pl.vatPct || 0) > 0 ? `+${pl.vatPct}% ${tr.vatShort}` : `0% ${tr.vatShort}`}
                            </button>
                          )}
                          {pl.id !== "home" && pl.id !== "work" && (
                            <button
                              type="button"
                              disabled={placeBusy}
                              onClick={() => deletePlace(pl.id)}
                              className="icon-btn cursor-pointer"
                              style={{ width: 32, height: 32 }}
                              title={tr.deletePlaceTitle}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {d.health && (
                    <div className="card p-4 text-sm h-full flex flex-col justify-between gap-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-sm font-semibold">{tr.inCarApp}</div>
                        <span className="muted" style={{ fontSize: 11.5 }}>{tr.encryptedTailscale}</span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-center my-auto">
                        {[
                          [tr.version, d.health.app ?? "–"],
                          [tr.inQueue, d.health.queue ?? "–"],
                          [tr.sendErrors, d.health.sendFails ?? "–"],
                        ].map(([k, v]) => (
                          <div key={k as string} className="dtile flex flex-col justify-center min-h-[60px]" style={{ padding: "8px 6px" }}>
                            <div className="muted truncate" style={{ fontSize: 10.5 }}>{k}</div>
                            <div style={{ fontWeight: 700, fontSize: 15 }}>{String(v)}</div>
                          </div>
                        ))}
                      </div>
                      <div className="hidden lg:block" />
                    </div>
                  )}
                </div>

                {/* Row 5: Activitate & Loguri MGU — 50/50 stretch, scroll intern egal */}
                <div className="space-y-3 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-4 lg:items-stretch">
                  <CarActivityCard />
                  <CarLogsCard />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
            </div>
          </div>
        </div>

        {/* ================= NATIVE iOS BOTTOM SHEET: DETALII CURSĂ (Mobile only) ================= */}
        <NativeSheet
          open={Boolean(selectedTrip) && !isDesktop}
          onClose={() => setOpenTripId(null)}
          closeLabel={tr.close}
          title={
            selectedTrip
              ? `${fmtNum(selectedTrip.km, 1)} ${tr.km} · ${dur(selectedTrip.minutes)}`
              : ""
          }
          subtitle={
            selectedTrip
              ? `${dayLabel(selectedTrip.startAt)} · ${fmtTime(selectedTrip.startAt)}–${
                  selectedTrip.ongoing ? tr.now : fmtTime(selectedTrip.endAt)
                }`
              : undefined
          }
        >
          {selectedTrip && renderTripDetail(selectedTrip, 150)}
        </NativeSheet>

        {/* ================= NATIVE iOS BOTTOM SHEET: DETALII ÎNCĂRCARE (Mobile only) ================= */}
        <NativeSheet
          open={Boolean(selectedCharge) && !isDesktop}
          onClose={() => setOpenChargeId(null)}
          closeLabel={tr.close}
          title={
            selectedCharge
              ? `${fmtNum(selectedCharge.socStartPct)}→${fmtNum(selectedCharge.socEndPct)}% · ${dur(selectedCharge.minutes)}`
              : ""
          }
          subtitle={
            selectedCharge
              ? `${dayLabel(selectedCharge.startAt)} · ${fmtTime(selectedCharge.startAt)}–${
                  selectedCharge.ongoing ? tr.now : fmtTime(selectedCharge.endAt)
                }${selectedCharge.place ? ` · ${selectedCharge.place}` : ""}`
              : undefined
          }
        >
          {selectedCharge && renderChargeDetail(selectedCharge)}
        </NativeSheet>

        {/* Bottom Tab Bar (Mobile) */}
        {isPad ? (
          <BmwPadBottomBar tab={tab} onChange={switchTab} hasAlert={hasServiceAlert} lang={lang} />
        ) : (
          <FloatingTabBar tab={tab} onChange={switchTab} hasAlert={hasServiceAlert} lang={lang} />
        )}

        {/* Hartă interactivă Camere Radar (MD / RO / BG / GR) */}
        <RadarPreviewSheet
          open={radarOpen}
          onClose={() => setRadarOpen(false)}
          theme={theme}
          lang={lang}
          carPos={d?.position || null}
          cameras={radarCameras}
          stats={radarStats}
          packs={radarPacks}
          updatedAt={radarUpdatedAt}
          onMutated={({ cameras, stats, packs }) => {
            setRadarCameras(cameras);
            setRadarStats(stats);
            if (packs) setRadarPacks(packs);
          }}
        />
      </div>
    </MotionConfig>
    </LiveLangCtx.Provider>
  );
}
