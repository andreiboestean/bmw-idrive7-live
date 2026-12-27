"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { MapContainer, TileLayer, Polyline, CircleMarker, Tooltip, useMap } from "react-leaflet";
import { Maximize2, Minimize2 } from "lucide-react";
import { LIVE_DICT, fmtCountL, translateCamType, type LiveLang } from "@/app/live/i18n";

type Point = { lat: number; lon: number };

type RouteCamera = {
  id: string;
  lat: number;
  lon: number;
  limit: number | null;
  family: "fixed" | "mobile" | "dummy" | "weight_control" | "custom";
  type: string;
  model: string | null;
};

function pointToSegmentMeters(
  pLat: number,
  pLon: number,
  aLat: number,
  aLon: number,
  bLat: number,
  bLon: number
): number {
  const cosLat = Math.cos(((pLat + aLat) * Math.PI) / 360);
  const px = (pLon - aLon) * 111320 * cosLat;
  const py = (pLat - aLat) * 111320;
  const vx = (bLon - aLon) * 111320 * cosLat;
  const vy = (bLat - aLat) * 111320;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 1e-6) return Math.hypot(px, py);
  const t = Math.max(0, Math.min(1, (px * vx + py * vy) / lenSq));
  return Math.hypot(px - t * vx, py - t * vy);
}

function isNearRoute(lat: number, lon: number, pts: [number, number][], maxMeters = 95): boolean {
  if (!pts.length) return false;
  if (pts.length === 1) {
    return pointToSegmentMeters(lat, lon, pts[0][0], pts[0][1], pts[0][0], pts[0][1]) <= maxMeters;
  }
  for (let i = 0; i < pts.length - 1; i++) {
    if (pointToSegmentMeters(lat, lon, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]) <= maxMeters) {
      return true;
    }
  }
  return false;
}

type Props = {
  startAt: string;
  endAt: string;
  from?: Point | null;
  to?: Point | null;
  km?: number | null;
  height?: number;
  expandable?: boolean;
  lang?: LiveLang;
};

type Data = {
  ok: boolean;
  points: [number, number][];
  markers: [number, number][];
  estimated: boolean;
  endpointsOnly?: boolean;
  partial?: boolean;
  estimatedKm?: number | null;
};

function FitBounds({ points }: { points: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (!points.length) return;
    if (points.length === 1) {
      map.setView(points[0], 15);
      return;
    }
    map.fitBounds(points as [number, number][], { padding: [20, 20] });
  }, [map, points]);
  return null;
}

function RouteCamerasLayer({ cameras, lang }: { cameras: RouteCamera[]; lang: LiveLang }) {
  const dict = LIVE_DICT[lang];
  return (
    <>
      {cameras.map((c) => {
        const color = c.family === "mobile" ? "#7c3aed" : "#dc2626";
        return (
          <CircleMarker
            key={c.id}
            center={[c.lat, c.lon]}
            radius={5}
            pathOptions={{ color: "#ffffff", fillColor: color, fillOpacity: 0.95, weight: 1.5 }}
          >
            <Tooltip direction="top" offset={[0, -6]}>
              {translateCamType(lang, c.type)}
              {c.model ? ` · ${c.model}` : ""}
              {c.limit != null ? ` · ${c.limit} ${dict.kmh}` : ""}
            </Tooltip>
          </CircleMarker>
        );
      })}
    </>
  );
}

function Layer({ data, cameras, lang }: { data: Data; cameras: RouteCamera[]; lang: LiveLang }) {
  const start = data.markers[0];
  const end = data.markers.length > 1 ? data.markers[data.markers.length - 1] : null;
  const stops = data.endpointsOnly && data.markers.length > 2 ? data.markers.slice(1, -1) : [];
  return (
    <>
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution="&copy; OpenStreetMap"
        maxZoom={19}
      />
      <Polyline
        positions={data.points}
        pathOptions={
          data.endpointsOnly
            ? { weight: 2.5, color: "#64748b", dashArray: "6 7", opacity: 0.65 }
            : { weight: 4, color: "#2f7cf6" }
        }
      />
      {stops.map((pt, i) => (
        <CircleMarker
          key={`stop-${i}`}
          center={pt}
          radius={4}
          pathOptions={{ color: "#ffffff", fillColor: "#64748b", fillOpacity: 0.9, weight: 1.5 }}
        />
      ))}
      {start && (
        <CircleMarker center={start} radius={6} pathOptions={{ color: "#16a34a", fillColor: "#16a34a", fillOpacity: 1 }} />
      )}
      {end && (
        <CircleMarker center={end} radius={6} pathOptions={{ color: "#dc2626", fillColor: "#dc2626", fillOpacity: 1 }} />
      )}
      {!data.endpointsOnly && <RouteCamerasLayer cameras={cameras} lang={lang} />}
      <FitBounds points={data.points} />
    </>
  );
}

export default function TripMap({ startAt, endAt, from, to, km, height = 170, expandable = true, lang = "ro" }: Props) {
  const tm = LIVE_DICT[lang].tripMap;
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [cameras, setCameras] = useState<RouteCamera[]>([]);

  useEffect(() => {
    let alive = true;
    setData(null);
    setFailed(false);
    const q = new URLSearchParams({ startAt, endAt });
    if (from) {
      q.set("fromLat", String(from.lat));
      q.set("fromLon", String(from.lon));
    }
    if (to) {
      q.set("toLat", String(to.lat));
      q.set("toLon", String(to.lon));
    }
    if (typeof km === "number" && km > 0) {
      q.set("km", String(km));
    }
    fetch(`/api/car/trip/points?${q.toString()}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (!alive) return;
        if (j?.ok && Array.isArray(j.points) && j.points.length) setData(j);
        else setFailed(true);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [startAt, endAt, from, to, km]);

  useEffect(() => {
    if (!data?.points?.length || data.endpointsOnly) {
      setCameras([]);
      return;
    }
    let alive = true;
    let s = Infinity, w = Infinity, n = -Infinity, e = -Infinity;
    for (const [lat, lon] of data.points) {
      if (lat < s) s = lat;
      if (lat > n) n = lat;
      if (lon < w) w = lon;
      if (lon > e) e = lon;
    }
    const pad = 0.008;
    const bbox = `${(s - pad).toFixed(5)},${(w - pad).toFixed(5)},${(n + pad).toFixed(5)},${(e + pad).toFixed(5)}`;
    fetch(`/api/radar?bbox=${bbox}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (!alive || !j?.ok || !Array.isArray(j.cameras)) return;
        const along = (j.cameras as RouteCamera[]).filter((c) => isNearRoute(c.lat, c.lon, data.points, 95));
        setCameras(along);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [data]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  const center = useMemo<[number, number]>(() => {
    if (data?.points?.length) return data.points[Math.floor(data.points.length / 2)];
    return [47.0105, 28.8638];
  }, [data]);

  const openFull = () => setOpen(true);

  if (failed) {
    return (
      <div className="dtile flex items-center justify-center text-center muted" style={{ height, fontSize: 11.5 }}>
        {tm.noCoords}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="dtile flex items-center justify-center muted" style={{ height, fontSize: 11.5 }}>
        {tm.loadingTrack}
      </div>
    );
  }

  return (
    <>
      <div className="relative rounded-xl overflow-hidden" style={{ height, background: "var(--card2)" }}>
        <MapContainer
          center={center}
          zoom={11}
          style={{ height: "100%", width: "100%" }}
          scrollWheelZoom={false}
          zoomControl
          attributionControl={false}
        >
          <Layer data={data} cameras={cameras} lang={lang} />
        </MapContainer>

        {expandable && (
          <button
            type="button"
            onClick={openFull}
            aria-label={tm.openFull}
            className="absolute top-2 right-2 z-[500] flex items-center justify-center"
            style={{
              width: 32,
              height: 32,
              borderRadius: 10,
              background: "rgba(255,255,255,.92)",
              boxShadow: "0 2px 8px rgba(0,0,0,.22)",
            }}
          >
            <Maximize2 className="w-4 h-4" style={{ color: "#27272a" }} />
          </button>
        )}

        <div
          className="absolute left-1.5 bottom-1 pointer-events-none z-[500]"
          style={{ fontSize: 9, color: "#3f3f46", background: "rgba(255,255,255,.88)", padding: "1px 5px", borderRadius: 4 }}
        >
          {data.endpointsOnly ? tm.endpointsOnly : tm.realTrack}
          {!data.endpointsOnly && cameras.length > 0 ? `${cameras.length} ${fmtCountL(lang, cameras.length, { ro: ["radar", "radare"], ru: ["камера", "камеры", "камер"], en: ["camera", "cameras"] })} · ` : ""}
          © OpenStreetMap
        </div>
      </div>

      {open && typeof document !== "undefined" && createPortal(
        <div style={{ position: "fixed", inset: 0, zIndex: 9999, background: "#fff" }}>
          <MapContainer
            center={center}
            zoom={12}
            style={{ height: "100%", width: "100%" }}
            scrollWheelZoom
            zoomControl
            attributionControl={false}
          >
            <Layer data={data} cameras={cameras} lang={lang} />
          </MapContainer>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={tm.closeFull}
            className="absolute top-3 right-3 z-[500] flex items-center justify-center"
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              background: "rgba(255,255,255,.95)",
              boxShadow: "0 2px 10px rgba(0,0,0,.3)",
            }}
          >
            <Minimize2 className="w-5 h-5" style={{ color: "#18181b" }} />
          </button>
        </div>,
        document.body
      )}
    </>
  );
}
