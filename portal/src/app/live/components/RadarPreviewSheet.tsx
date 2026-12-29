"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Crosshair,
  ExternalLink,
  Eye,
  EyeOff,
  Minus,
  Plus,
  Radar,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { NativeSheet } from "./NativeChrome";
import { LIVE_DICT, translateCamType, type LiveLang } from "../i18n";

export interface RadarCameraItem {
  id: string;
  lat: number;
  lon: number;
  limit: number | null;
  family: "fixed" | "mobile" | "dummy" | "weight_control" | "custom";
  type: string;
  model: string | null;
  heading: number | null;
  dirType: number;
  rear: boolean;
  region: "MD" | "RO" | "BG" | "GR" | "CUSTOM";
  source: string;
  packId?: string | null;
  custom?: boolean;
  muted?: boolean;
  note?: string | null;
}

export interface ImportedPackMeta {
  id: string;
  name: string;
  count: number;
  addedAt: string;
}

export interface RadarStats {
  total: number;
  md: number;
  ro: number;
  bg: number;
  gr: number;
  chisinau: number;
  fixed: number;
  mobile: number;
  custom: number;
  imported?: number;
  muted: number;
}

type FilterMode = "all" | "fixed" | "mobile" | "custom";

const TILE_SIZE = 256;

function latLonToWorld(lat: number, lon: number, zoom: number) {
  const n = Math.pow(2, zoom) * TILE_SIZE;
  const x = ((lon + 180) / 360) * n;
  const rad = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
  return { x, y };
}

function worldToLatLon(x: number, y: number, zoom: number) {
  const n = Math.pow(2, zoom) * TILE_SIZE;
  const lon = (x / n) * 360 - 180;
  const m = Math.PI - (2 * Math.PI * y) / n;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(m) - Math.exp(-m)));
  return { lat, lon };
}

function haversineM(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371000;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dp / 2) * Math.sin(dp / 2) +
    Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
  return 2 * R * Math.asin(Math.sqrt(a));
}

function fmtDist(m: number, lang: LiveLang) {
  if (m < 1000) return `${Math.round(m)} ${lang === "ru" ? "м" : "m"}`;
  return `${(m / 1000).toFixed(1)} ${LIVE_DICT[lang].km}`;
}

export function RadarPreviewSheet({
  open,
  onClose,
  theme,
  lang = "ro",
  carPos,
  cameras,
  stats,
  packs = [],
  updatedAt,
  onMutated,
}: {
  open: boolean;
  onClose: () => void;
  theme: "light" | "dark";
  lang?: LiveLang;
  carPos: { latitude: number; longitude: number; headingDeg: number | null } | null;
  cameras: RadarCameraItem[];
  stats: RadarStats | null;
  packs?: ImportedPackMeta[];
  updatedAt: string | null;
  onMutated: (next: { cameras: RadarCameraItem[]; stats: RadarStats; packs?: ImportedPackMeta[] }) => void;
}) {
  const dict = LIVE_DICT[lang];
  const rs = dict.radarSheet;
  const [center, setCenter] = useState<{ lat: number; lon: number }>({
    lat: carPos?.latitude ?? 47.0245,
    lon: carPos?.longitude ?? 28.8322,
  });
  const [zoom, setZoom] = useState<number>(13);
  const [filter, setFilter] = useState<FilterMode>("all");
  const [selected, setSelected] = useState<RadarCameraItem | null>(null);
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importText, setImportText] = useState("");
  const [importName, setImportName] = useState("");
  const [importMsg, setImportMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [addLimit, setAddLimit] = useState<number>(50);
  const [addType, setAddType] = useState<string>("Cameră viteză");
  const [addFamily, setAddFamily] = useState<"fixed" | "mobile">("fixed");
  const [addNote, setAddNote] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const boxRef = useRef<HTMLDivElement | null>(null);
  const [boxSize, setBoxSize] = useState<{ w: number; h: number }>({ w: 360, h: 360 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; startWorldX: number; startWorldY: number; moved: boolean }>({
    active: false,
    startX: 0,
    startY: 0,
    startWorldX: 0,
    startWorldY: 0,
    moved: false,
  });

  useEffect(() => {
    if (open && carPos) {
      setCenter({ lat: carPos.latitude, lon: carPos.longitude });
      setZoom(13);
    }
  }, [open, carPos]);

  useEffect(() => {
    if (!open) return;
    const measure = () => {
      if (boxRef.current) {
        const r = boxRef.current.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) setBoxSize({ w: r.width, h: r.height });
      }
    };
    const t = setTimeout(measure, 60);
    window.addEventListener("resize", measure);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", measure);
    };
  }, [open]);

  const filtered = useMemo(() => {
    return cameras.filter((c) => {
      if (filter === "fixed") return c.family !== "mobile";
      if (filter === "mobile") return c.family === "mobile";
      if (filter === "custom") return Boolean(c.custom);
      return true;
    });
  }, [cameras, filter]);

  const centerWorld = useMemo(() => latLonToWorld(center.lat, center.lon, zoom), [center, zoom]);

  const tiles = useMemo(() => {
    const halfW = boxSize.w / 2;
    const halfH = boxSize.h / 2;
    const minTX = Math.floor((centerWorld.x - halfW) / TILE_SIZE);
    const maxTX = Math.floor((centerWorld.x + halfW) / TILE_SIZE);
    const minTY = Math.floor((centerWorld.y - halfH) / TILE_SIZE);
    const maxTY = Math.floor((centerWorld.y + halfH) / TILE_SIZE);
    const maxN = Math.pow(2, zoom);
    const out: { key: string; url: string; left: number; top: number }[] = [];
    for (let tx = minTX; tx <= maxTX; tx++) {
      for (let ty = minTY; ty <= maxTY; ty++) {
        if (ty < 0 || ty >= maxN) continue;
        const wrapX = ((tx % maxN) + maxN) % maxN;
        out.push({
          key: `${zoom}-${tx}-${ty}`,
          url: `https://tile.openstreetmap.org/${zoom}/${wrapX}/${ty}.png`,
          left: tx * TILE_SIZE - (centerWorld.x - halfW),
          top: ty * TILE_SIZE - (centerWorld.y - halfH),
        });
      }
    }
    return out;
  }, [centerWorld, boxSize, zoom]);

  const visiblePins = useMemo(() => {
    const halfW = boxSize.w / 2;
    const halfH = boxSize.h / 2;
    const pad = 24;
    const pins: { cam: RadarCameraItem; x: number; y: number }[] = [];
    for (const cam of filtered) {
      const w = latLonToWorld(cam.lat, cam.lon, zoom);
      const x = w.x - (centerWorld.x - halfW);
      const y = w.y - (centerWorld.y - halfH);
      if (x >= -pad && x <= boxSize.w + pad && y >= -pad && y <= boxSize.h + pad) {
        pins.push({ cam, x, y });
      }
    }
    // Cap rendered DOM nodes at very low zoom for 60fps smoothness
    return pins.slice(0, 260);
  }, [filtered, centerWorld, boxSize, zoom]);

  const carPin = useMemo(() => {
    if (!carPos) return null;
    const w = latLonToWorld(carPos.latitude, carPos.longitude, zoom);
    return {
      x: w.x - (centerWorld.x - boxSize.w / 2),
      y: w.y - (centerWorld.y - boxSize.h / 2),
    };
  }, [carPos, centerWorld, boxSize, zoom]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      startWorldX: centerWorld.x,
      startWorldY: centerWorld.y,
      moved: false,
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) dragRef.current.moved = true;
    const next = worldToLatLon(
      dragRef.current.startWorldX - dx,
      dragRef.current.startWorldY - dy,
      zoom
    );
    setCenter({
      lat: Math.max(-80, Math.min(80, next.lat)),
      lon: Math.max(-180, Math.min(180, next.lon)),
    });
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current.active) {
      dragRef.current.active = false;
      try {
        (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId);
      } catch {}
    }
  };

  const toggleMute = useCallback(
    async (cam: RadarCameraItem) => {
      setBusy(true);
      try {
        const r = await fetch("/api/radar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: cam.muted ? "unmute" : "mute", id: cam.id }),
        });
        const j = await r.json();
        if (j.ok) {
          onMutated({ cameras: j.cameras, stats: j.stats });
          setSelected({ ...cam, muted: !cam.muted });
        }
      } catch {}
      setBusy(false);
    },
    [onMutated]
  );

  const removeCustom = useCallback(
    async (cam: RadarCameraItem) => {
      setBusy(true);
      try {
        const r = await fetch(`/api/radar?id=${encodeURIComponent(cam.id)}`, {
          method: "DELETE",
        });
        const j = await r.json();
        if (j.ok) {
          onMutated({ cameras: j.cameras, stats: j.stats });
          setSelected(null);
        }
      } catch {}
      setBusy(false);
    },
    [onMutated]
  );

  const saveNewCamera = useCallback(async () => {
    setBusy(true);
    try {
      const r = await fetch("/api/radar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lat: center.lat,
          lon: center.lon,
          limit: addLimit,
          type: addType,
          family: addFamily,
          note: addNote.trim() || null,
        }),
      });
      const j = await r.json();
      if (j.ok) {
        onMutated({ cameras: j.cameras, stats: j.stats, packs: j.packs });
        setAdding(false);
        setAddNote("");
        if (j.added) setSelected(j.added);
      }
    } catch {}
    setBusy(false);
  }, [center, addLimit, addType, addFamily, addNote, onMutated]);

  const handleFileUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 512 * 1024) {
      setImportMsg({ text: rs.fileTooBig, err: true });
      return;
    }
    setImportName(file.name.replace(/\.txt$/i, ""));
    const reader = new FileReader();
    reader.onload = () => {
      setImportText(String(reader.result || ""));
      setImportMsg(null);
    };
    reader.readAsText(file);
  }, [rs.fileTooBig]);

  const submitImport = useCallback(async () => {
    if (!importText.trim()) return;
    setBusy(true);
    setImportMsg(null);
    try {
      const r = await fetch("/api/radar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "import_igo",
          name: importName.trim() || "Import iGO",
          text: importText,
        }),
      });
      const j = await r.json();
      if (j.ok) {
        onMutated({ cameras: j.cameras, stats: j.stats, packs: j.packs });
        const ir = j.importResult;
        setImportMsg({
          text: `${rs.importedPrefix} ${ir?.added ?? 0} ${rs.newCams}${ir?.skippedDuplicates ? ` (${ir.skippedDuplicates} ${rs.dupsIgnored})` : ""}.`,
        });
        setImportText("");
        setImportName("");
      } else {
        setImportMsg({ text: j.error || rs.importErr, err: true });
      }
    } catch {
      setImportMsg({ text: rs.importNetErr, err: true });
    }
    setBusy(false);
  }, [importText, importName, onMutated, rs]);

  const removePack = useCallback(
    async (packId: string) => {
      setBusy(true);
      try {
        const r = await fetch("/api/radar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "delete_pack", packId }),
        });
        const j = await r.json();
        if (j.ok) {
          onMutated({ cameras: j.cameras, stats: j.stats, packs: j.packs });
          setImportMsg({ text: rs.packDeleted });
        }
      } catch {}
      setBusy(false);
    },
    [onMutated, rs.packDeleted]
  );

  return (
    <NativeSheet
      open={open}
      onClose={onClose}
      closeLabel={dict.close}
      wide
      title={rs.title}
      subtitle={
        stats
          ? `MD ${stats.md} · RO ${stats.ro} · BG ${stats.bg ?? 0} · GR ${stats.gr ?? 0}${
              updatedAt ? ` · ${updatedAt.slice(0, 10)}` : ""
            }`
          : rs.previewSub
      }
    >
      <div className="space-y-3">
        {/* Filtre rapide + presete */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                ["all", `${rs.all} (${stats?.total ?? cameras.length})`],
                ["fixed", `${rs.fixed} (${stats?.fixed ?? 0})`],
                ["mobile", `${rs.mobile} (${stats?.mobile ?? 0})`],
                ["custom", `${rs.custom} (${stats?.custom ?? 0})`],
              ] as [FilterMode, string][]
            ).map(([k, l]) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setFilter(k);
                  setSelected(null);
                }}
                className="chip cursor-pointer"
                style={{
                  padding: "4px 9px",
                  fontSize: 11.5,
                  background: filter === k ? "var(--accentSoft)" : "var(--card2)",
                  color: filter === k ? "var(--accent)" : "var(--muted)",
                  borderColor: "transparent",
                }}
              >
                {l}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setImporting((v) => !v);
                setAdding(false);
                setSelected(null);
              }}
              className="chip cursor-pointer"
              style={{
                padding: "4px 9px",
                fontSize: 11.5,
                background: importing ? "var(--accentSoft)" : "var(--card2)",
                color: importing ? "var(--accent)" : "var(--text)",
                borderColor: "transparent",
              }}
            >
              <Upload className="w-3.5 h-3.5" />
              iGO .txt
            </button>

            <button
              type="button"
              onClick={() => {
                setAdding((v) => !v);
                setImporting(false);
                setSelected(null);
              }}
              className="chip cursor-pointer"
              style={{
                padding: "4px 10px",
                fontSize: 11.5,
                background: adding ? "var(--amberSoft)" : "var(--greenSoft)",
                color: adding ? "var(--amber)" : "var(--green)",
                borderColor: "transparent",
              }}
            >
              {adding ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              {adding ? dict.cancel : dict.add}
            </button>
          </div>
        </div>

        {/* Hartă interactivă (CartoDB tiles, zero CDN JS extern) */}
        <div
          ref={boxRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className="relative w-full overflow-hidden select-none h-[340px] lg:h-[460px]"
          style={{
            borderRadius: 20,
            border: "1px solid var(--line)",
            background: theme === "dark" ? "#0D1117" : "#DCE6F2",
            touchAction: "none",
            cursor: dragRef.current.active ? "grabbing" : "grab",
          }}
        >
          {/* Tiles OpenStreetMap (cu filtru OLED Dark pe tema închisă) */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              pointerEvents: "none",
              filter:
                theme === "dark"
                  ? "invert(92%) hue-rotate(180deg) brightness(92%) contrast(94%) saturate(80%)"
                  : undefined,
            }}
          >
            {tiles.map((t) => (
              <img
                key={t.key}
                src={t.url}
                alt=""
                draggable={false}
                style={{
                  position: "absolute",
                  left: t.left,
                  top: t.top,
                  width: TILE_SIZE,
                  height: TILE_SIZE,
                  pointerEvents: "none",
                }}
              />
            ))}
          </div>

          {/* Pinuri camere */}
          {visiblePins.map(({ cam, x, y }) => {
            const isSel = selected?.id === cam.id;
            const color = cam.muted
              ? "#64748B"
              : cam.custom
              ? "#30D158"
              : cam.family === "mobile"
              ? "#FF9F0A"
              : "#FF453A";
            return (
              <button
                key={cam.id}
                type="button"
                onClick={(ev) => {
                  ev.stopPropagation();
                  if (!dragRef.current.moved) {
                    setSelected(cam);
                    setAdding(false);
                  }
                }}
                aria-label={`${translateCamType(lang, cam.type)} ${cam.limit ? cam.limit + " " + dict.kmh : ""}`}
                style={{
                  position: "absolute",
                  left: x,
                  top: y,
                  transform: `translate(-50%, -50%) scale(${isSel ? 1.32 : 1})`,
                  width: zoom >= 14 ? 24 : 18,
                  height: zoom >= 14 ? 24 : 18,
                  borderRadius: 999,
                  background: color,
                  color: "#fff",
                  border: isSel ? "2.5px solid #fff" : "1.5px solid rgba(0,0,0,0.55)",
                  boxShadow: isSel
                    ? `0 0 0 4px ${color}55, 0 4px 12px rgba(0,0,0,0.45)`
                    : "0 2px 6px rgba(0,0,0,0.4)",
                  fontSize: zoom >= 14 ? 9.5 : 8,
                  fontWeight: 800,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: cam.muted ? 0.45 : 1,
                  zIndex: isSel ? 20 : 10,
                  cursor: "pointer",
                  padding: 0,
                }}
              >
                {cam.limit ? cam.limit : "•"}
              </button>
            );
          })}

          {/* Poziția live a mașinii X5 */}
          {carPin &&
            carPin.x >= -20 &&
            carPin.x <= boxSize.w + 20 &&
            carPin.y >= -20 &&
            carPin.y <= boxSize.h + 20 && (
              <div
                title={rs.carPosition}
                style={{
                  position: "absolute",
                  left: carPin.x,
                  top: carPin.y,
                  transform: "translate(-50%, -50%)",
                  width: 16,
                  height: 16,
                  borderRadius: 999,
                  background: "#2B84FF",
                  border: "3px solid #fff",
                  boxShadow: "0 0 0 6px rgba(43,132,255,0.32), 0 3px 10px rgba(0,0,0,0.45)",
                  pointerEvents: "none",
                  zIndex: 25,
                }}
              />
            )}

          {/* Crosshair când adaugi o cameră nouă */}
          {adding && (
            <div
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                transform: "translate(-50%, -50%)",
                pointerEvents: "none",
                zIndex: 30,
              }}
            >
              <Crosshair className="w-7 h-7" style={{ color: "var(--green)", filter: "drop-shadow(0 2px 6px rgba(0,0,0,0.7))" }} />
            </div>
          )}

          {/* Controale zoom + presete */}
          <div
            className="absolute top-2.5 right-2.5 flex flex-col gap-1.5 z-30"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(17, z + 1))}
              className="icon-btn cursor-pointer"
              aria-label={rs.zoomIn}
              style={{ background: "var(--dockBg)", width: 34, height: 34 }}
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(7, z - 1))}
              className="icon-btn cursor-pointer"
              aria-label={rs.zoomOut}
              style={{ background: "var(--dockBg)", width: 34, height: 34 }}
            >
              <Minus className="w-4 h-4" />
            </button>
            {carPos && (
              <button
                type="button"
                onClick={() => {
                  setCenter({ lat: carPos.latitude, lon: carPos.longitude });
                  setZoom(14);
                }}
                className="icon-btn cursor-pointer"
                aria-label={rs.centerCar}
                title={rs.centerCar}
                style={{ background: "var(--dockBg)", color: "var(--accent)", width: 34, height: 34 }}
              >
                <Crosshair className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Presete rapide jos stânga */}
          <div
            className="absolute bottom-2.5 left-2.5 flex items-center gap-1.5 z-30"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => {
                setCenter({ lat: 47.0245, lon: 28.8322 });
                setZoom(12);
              }}
              className="chip cursor-pointer"
              style={{ padding: "3px 8px", fontSize: 11, background: "var(--dockBg)" }}
            >
              {dict.chisinau}
            </button>
            <button
              type="button"
              onClick={() => {
                setCenter({ lat: 47.15, lon: 28.45 });
                setZoom(8);
              }}
              className="chip cursor-pointer"
              style={{ padding: "3px 8px", fontSize: 11, background: "var(--dockBg)" }}
            >
              {dict.countries.md}
            </button>
            <button
              type="button"
              onClick={() => {
                setCenter({ lat: 46.15, lon: 25.0 });
                setZoom(7);
              }}
              className="chip cursor-pointer"
              style={{ padding: "3px 8px", fontSize: 11, background: "var(--dockBg)" }}
            >
              {dict.countries.ro}
            </button>
            <button
              type="button"
              onClick={() => {
                setCenter({ lat: 42.73, lon: 25.48 });
                setZoom(7);
              }}
              className="chip cursor-pointer"
              style={{ padding: "3px 8px", fontSize: 11, background: "var(--dockBg)" }}
            >
              {dict.countries.bg}
            </button>
            <button
              type="button"
              onClick={() => {
                setCenter({ lat: 40.3, lon: 23.0 });
                setZoom(7);
              }}
              className="chip cursor-pointer"
              style={{ padding: "3px 8px", fontSize: 11, background: "var(--dockBg)" }}
            >
              {dict.countries.gr}
            </button>
          </div>

          <div
            className="absolute top-2.5 left-2.5 text-[10.5px] muted px-2 py-1 rounded-full z-30"
            style={{ background: "var(--dockBg)", pointerEvents: "none", border: "1px solid var(--line)" }}
          >
            {visiblePins.length} {rs.visibleCams} · © OSM
          </div>
        </div>

        {/* Formular import iGO / SCDB speedcam.txt */}
        {importing && (
          <div className="dtile space-y-2.5" style={{ padding: 12 }}>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold flex items-center gap-1.5" style={{ color: "var(--accent)" }}>
                <Upload className="w-3.5 h-3.5" />
                {rs.importTitle}
              </span>
              <span className="muted">{rs.importLimit}</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder={rs.packNamePlaceholder}
                value={importName}
                onChange={(e) => setImportName(e.target.value)}
                style={{
                  flex: 1,
                  padding: "7px 10px",
                  borderRadius: 10,
                  border: "1px solid var(--line)",
                  background: "var(--cardSolid)",
                  color: "var(--text)",
                  fontSize: 12.5,
                }}
              />
              <label
                className="btn cursor-pointer shrink-0"
                style={{ height: 34, padding: "0 10px", fontSize: 12 }}
              >
                {rs.chooseTxt}
                <input type="file" accept=".txt,.csv" onChange={handleFileUpload} className="hidden" />
              </label>
            </div>
            <textarea
              rows={3}
              placeholder="X,Y,TYPE,SPEED,DIRTYPE,DIRECTION&#10;23.7275,37.9838,1,70,1,180"
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              style={{
                width: "100%",
                padding: "8px 10px",
                borderRadius: 10,
                border: "1px solid var(--line)",
                background: "var(--cardSolid)",
                color: "var(--text)",
                fontSize: 11.5,
                fontFamily: "monospace",
              }}
            />
            {importMsg && (
              <div className="text-xs" style={{ color: importMsg.err ? "var(--red)" : "var(--green)" }}>
                {importMsg.text}
              </div>
            )}
            <button
              type="button"
              disabled={busy || !importText.trim()}
              onClick={submitImport}
              className="btn btn-primary w-full cursor-pointer"
            >
              {rs.importSubmit}
            </button>
            {packs.length > 0 && (
              <div className="space-y-1.5 pt-1" style={{ borderTop: "1px solid var(--line)" }}>
                <div className="muted text-[11px]">{rs.importedPacks} ({packs.length}):</div>
                {packs.map((p) => (
                  <div key={p.id} className="flex items-center justify-between text-xs gap-2">
                    <span className="truncate">
                      {p.name} <span className="muted">({p.count})</span>
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => removePack(p.id)}
                      className="btn px-2 cursor-pointer"
                      style={{ height: 26, fontSize: 11, color: "var(--red)" }}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Formular adăugare cameră proprie la centrul hărții */}
        {adding && (
          <div className="dtile space-y-2.5" style={{ padding: 12 }}>
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold flex items-center gap-1.5" style={{ color: "var(--green)" }}>
                <Camera className="w-3.5 h-3.5" />
                {rs.addPrompt}
              </span>
              <span className="muted">
                {center.lat.toFixed(5)}, {center.lon.toFixed(5)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={addType}
                onChange={(e) => {
                  const v = e.target.value;
                  setAddType(v);
                  setAddFamily(v.includes("mobil") ? "mobile" : "fixed");
                }}
                style={{
                  padding: "8px 10px",
                  borderRadius: 10,
                  border: "1px solid var(--line)",
                  background: "var(--cardSolid)",
                  color: "var(--text)",
                  fontSize: 13,
                }}
              >
                <option value="Cameră viteză">{rs.typeSpeed}</option>
                <option value="Semafor / roșu">{rs.typeRedlight}</option>
                <option value="Viteză medie">{rs.typeAvg}</option>
                <option value="Radar mobil">{rs.typeMobile}</option>
              </select>
              <select
                value={addLimit}
                onChange={(e) => setAddLimit(Number(e.target.value))}
                style={{
                  padding: "8px 10px",
                  borderRadius: 10,
                  border: "1px solid var(--line)",
                  background: "var(--cardSolid)",
                  color: "var(--text)",
                  fontSize: 13,
                }}
              >
                {[30, 40, 50, 60, 70, 80, 90, 100, 110, 130].map((l) => (
                  <option key={l} value={l}>
                    {rs.limitWord} {l} {dict.kmh}
                  </option>
                ))}
              </select>
            </div>
            <input
              type="text"
              placeholder={rs.notePlaceholder}
              value={addNote}
              onChange={(e) => setAddNote(e.target.value)}
              style={{
                width: "100%",
                padding: "8px 10px",
                borderRadius: 10,
                border: "1px solid var(--line)",
                background: "var(--cardSolid)",
                color: "var(--text)",
                fontSize: 13,
              }}
            />
            <button
              type="button"
              disabled={busy}
              onClick={saveNewCamera}
              className="btn btn-primary w-full cursor-pointer"
            >
              {rs.saveCamBtn}
            </button>
          </div>
        )}

        {/* Detaliu cameră selectată */}
        {selected && !adding && (
          <div className="dtile space-y-2" style={{ padding: 12 }}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-sm">{translateCamType(lang, selected.type)}</span>
                  {selected.limit && (
                    <span
                      className="chip"
                      style={{
                        padding: "1px 8px",
                        fontSize: 11.5,
                        background: "rgba(255,69,58,0.16)",
                        color: "var(--red)",
                        borderColor: "transparent",
                      }}
                    >
                      {selected.limit} {dict.kmh}
                    </span>
                  )}
                  {selected.muted && (
                    <span className="chip" style={{ padding: "1px 7px", fontSize: 11 }}>
                      {rs.mutedBadge}
                    </span>
                  )}
                </div>
                <div className="muted text-xs mt-0.5">
                  {selected.heading != null ? `${rs.heading} ${Math.round(selected.heading)}°` : rs.allDirections}
                  {carPos ? ` · ${fmtDist(haversineM(carPos.latitude, carPos.longitude, selected.lat, selected.lon), lang)} ${rs.fromCar}` : ""}
                  {` · ${selected.source}`}
                </div>
                {selected.note && <div className="text-xs mt-1">{selected.note}</div>}
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="icon-btn shrink-0 cursor-pointer"
                style={{ width: 28, height: 28 }}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => toggleMute(selected)}
                className="btn flex-1 cursor-pointer"
                style={{ height: 34, fontSize: 12.5 }}
              >
                {selected.muted ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                {selected.muted ? rs.unmute : rs.muteFalse}
              </button>
              {selected.custom && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => removeCustom(selected)}
                  className="btn px-3 cursor-pointer"
                  style={{ height: 34, fontSize: 12.5, color: "var(--red)" }}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
              <a
                href={`https://maps.apple.com/?ll=${selected.lat},${selected.lon}&q=${encodeURIComponent(translateCamType(lang, selected.type))}`}
                target="_blank"
                rel="noreferrer"
                className="btn px-3"
                style={{ height: 34, fontSize: 12.5 }}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {dict.mapWord}
              </a>
            </div>
          </div>
        )}

        {/* Legendă discretă */}
        <div className="space-y-1 text-[11px] muted px-1">
          <div className="flex items-center gap-3.5 flex-wrap">
            <span className="flex items-center gap-1">
              <i style={{ width: 8, height: 8, borderRadius: 9, background: "#FF453A", display: "inline-block" }} />
              {rs.legendFixed}
            </span>
            <span className="flex items-center gap-1">
              <i style={{ width: 8, height: 8, borderRadius: 9, background: "#FF9F0A", display: "inline-block" }} />
              {rs.legendMobile}
            </span>
            <span className="flex items-center gap-1">
              <i style={{ width: 8, height: 8, borderRadius: 9, background: "#30D158", display: "inline-block" }} />
              {rs.legendCustom}
            </span>
            <span className="flex items-center gap-1">
              <i style={{ width: 8, height: 8, borderRadius: 9, background: "#2B84FF", display: "inline-block" }} />
              X5
            </span>
          </div>
          <div>{rs.legendHint}</div>
        </div>
      </div>
    </NativeSheet>
  );
}
