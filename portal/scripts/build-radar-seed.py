#!/usr/bin/env python3
"""
build-radar-seed.py — Deterministic, polygon-verified radar seed builder for MD / RO / BG / GR.

Sources & quality guarantees:
  1. Preserves curated Moldova cameras (mapcam + estrelka) inside real 1:10m MDA borders
     without collapsing opposite-carriageway cameras on the same boulevard.
  2. Decodes full 52-byte records from skalitov-bit/speedcam-db (uid, type, model, limit,
     dirType, heading, rear) and strips 100% of road_warning/hazard, toll, parking, dummy,
     weight_control, and 10 km/h STOP/crosswalk noise.
  3. Enriches OpenStreetMap speed cameras (highway=speed_camera + type=enforcement relations)
     with maxspeed & road bearing/oneway inherited from parent highway ways and enforcement
     relations, while stripping CNAIR Rovinieta, BGTOLL, info LED panels, and private CCTV.
  4. Filters strictly against Natural Earth 1:10m administrative polygons (MD, RO, BG, GR),
     eliminating Ukraine, Hungary, Serbia, Turkey, North Macedonia, and Albania spillover
     and eliminating cross-country bounding-box duplicates.
"""

import argparse
import datetime
import json
import math
import os
import re
import shutil
import struct
import tempfile
import urllib.parse
import urllib.request
import zlib
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SEED_PATH = ROOT / "src" / "data" / "radar-seed-md-ro.json"
DEFAULT_CACHE = Path("/tmp/radar-build")

NE_URL = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_countries.geojson"
SDB_BASE = "https://github.com/skalitov-bit/speedcam-db/releases/latest/download/"
OVERPASS_MIRRORS = (
    "https://overpass-api.de/api/interpreter",
    "https://overpass.osm.ch/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
)

TARGET_ISO = {"MDA": "MD", "ROU": "RO", "BGR": "BG", "GRC": "GR"}
FOREIGN_ISO = {"UKR", "HUN", "SRB", "TUR", "MKD", "ALB", "XKX", "BIH", "HRV", "SVK", "POL", "BLR"}

SDB_ALLOWED = {
    "e15":  ("Cameră viteză", "fixed"),
    "e192": ("Cameră viteză", "fixed"),
    "m1":   ("Cameră viteză", "fixed"),
    "m2":   ("Cameră integrată", "fixed"),
    "e156": ("Complex trafic", "fixed"),
    "m13":  ("Complex trafic", "fixed"),
    "e16":  ("Bandă dedicată", "fixed"),
    "m11":  ("Bandă dedicată", "fixed"),
    "e227": ("Viteză medie", "fixed"),
    "m4":   ("Viteză medie", "fixed"),
    "e194": ("Semafor / roșu", "fixed"),
    "m3":   ("Semafor / roșu", "fixed"),
    "e68":  ("Stop-linie", "fixed"),
    "e199": ("Radar mobil", "mobile"),
    "m5":   ("Radar mobil", "mobile"),
    "m6":   ("Post mobil viteză", "mobile"),
    "m7":   ("Post mobil depășire", "mobile"),
}

GENERIC_MODELS = {None, "", "ДПС", "МЛЖ", "МУЛЯЖ", "КАМЕРА", "РАДАР"}

BAD_OSM_RE = re.compile(
    r"(roviniet|viniet|vignette|bgtoll|\btoll\b|panou\s+informativ|speed\s*display|güvenlik|security|parcare|parking|cantar|cântar)",
    re.IGNORECASE,
)

MODEL_CANON = [
    (re.compile(r"trucam\s*ii", re.I), "TruCAM II"),
    (re.compile(r"trucam", re.I), "TruCAM"),
    (re.compile(r"sensys\s*gatso|gatso", re.I), "Gatso"),
    (re.compile(r"traffipax", re.I), "Traffipax"),
    (re.compile(r"hikvision", re.I), "Hikvision"),
    (re.compile(r"cordon|кордон", re.I), "Cordon"),
    (re.compile(r"vitronic|poliscan", re.I), "PoliScan"),
    (re.compile(r"multaradar", re.I), "MultaRadar"),
    (re.compile(r"jenoptik", re.I), "Jenoptik"),
    (re.compile(r"e-sigur", re.I), "e-SIGUR"),
]


def haversine_m(lat1, lon1, lat2, lon2):
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp * 0.5) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl * 0.5) ** 2
    return 2 * 6371000.0 * math.asin(min(1.0, math.sqrt(a)))


def bearing_deg(lat1, lon1, lat2, lon2):
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dl = math.radians(lon2 - lon1)
    y = math.sin(dl) * math.cos(p2)
    x = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return round((math.degrees(math.atan2(y, x)) + 360.0) % 360.0, 1)


def angle_diff(a, b):
    return abs(((a - b) % 360.0 + 540.0) % 360.0 - 180.0)


def pip_ring(lon, lat, ring):
    inside = False
    n = len(ring)
    j = n - 1
    for i in range(n):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if ((yi > lat) != (yj > lat)) and (lon < (xj - xi) * (lat - yi) / (yj - yi + 1e-15) + xi):
            inside = not inside
        j = i
    return inside


def load_polygons(geojson_path):
    geo = json.loads(geojson_path.read_text(encoding="utf-8"))
    target, foreign = {}, {}
    for feat in geo["features"]:
        props = feat["properties"]
        adm = props.get("ADM0_A3") or props.get("ISO_A3")
        dest = None
        key = None
        if adm in TARGET_ISO:
            dest, key = target, TARGET_ISO[adm]
        elif adm in FOREIGN_ISO:
            dest, key = foreign, adm
        else:
            continue
        geom = feat["geometry"]
        coords = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
        for poly in coords:
            outer = poly[0]
            lons = [p[0] for p in outer]
            lats = [p[1] for p in outer]
            bbox = (min(lats), min(lons), max(lats), max(lons))
            dest.setdefault(key, []).append((bbox, poly))
    return target, foreign


def in_polys(lat, lon, poly_dict):
    for key, plist in poly_dict.items():
        for (s, w, n, e), poly in plist:
            if not (s <= lat <= n and w <= lon <= e):
                continue
            if pip_ring(lon, lat, poly[0]):
                if not any(pip_ring(lon, lat, h) for h in poly[1:]):
                    return key
    return None


def make_classifier(target_polys, foreign_polys):
    def classify(lat, lon):
        c = in_polys(lat, lon, target_polys)
        if c:
            return c
        if in_polys(lat, lon, foreign_polys):
            return None
        for dlat, dlon in (
            (0.005, 0), (-0.005, 0), (0, 0.006), (0, -0.006),
            (0.004, 0.004), (-0.004, -0.004), (0.004, -0.004), (-0.004, 0.004),
        ):
            c2 = in_polys(lat + dlat, lon + dlon, target_polys)
            if c2:
                return c2
        return None
    return classify


def parse_speed(v):
    if v is None:
        return None
    s = str(v).strip()
    # Handle country defaults in OSM like "RO:urban", "RO:rural", "GR:motorway"
    DEFAULTS = {
        "ro:urban": 50, "ro:rural": 90, "ro:trunk": 100, "ro:motorway": 130,
        "md:urban": 50, "md:rural": 90,
        "bg:urban": 50, "bg:rural": 90, "bg:motorway": 140,
        "gr:urban": 50, "gr:rural": 90, "gr:motorway": 130,
    }
    if s.lower() in DEFAULTS:
        return DEFAULTS[s.lower()]
    m = re.match(r"^\s*(\d{2,3})\b", s)
    if not m:
        return None
    n = int(m.group(1))
    return n if 15 <= n <= 160 else None


def parse_osm_dir(tags):
    raw = tags.get("direction") or tags.get("camera:direction")
    if not raw:
        return 0, None
    s = str(raw).strip().lower()
    if s in ("both", "bidirectional", "two_way"):
        return 2, None
    CARD = {
        "n": 0.0, "nne": 22.5, "ne": 45.0, "ene": 67.5,
        "e": 90.0, "ese": 112.5, "se": 135.0, "sse": 157.5,
        "s": 180.0, "ssw": 202.5, "sw": 225.0, "wsw": 247.5,
        "w": 270.0, "wnw": 292.5, "nw": 315.0, "nnw": 337.5,
    }
    nums = []
    for p in re.split(r"[;,]", s):
        p = p.strip()
        if p in CARD:
            nums.append(CARD[p])
        else:
            try:
                nums.append(float(p) % 360.0)
            except ValueError:
                pass
    if len(nums) >= 2:
        return 2, round(nums[0], 1)
    if len(nums) == 1:
        return 1, round(nums[0], 1)
    return 0, None


def extract_osm_model(tags):
    blob = " ".join(str(tags.get(k, "")) for k in ("model", "manufacturer", "brand", "name", "description"))
    for rx, canon in MODEL_CANON:
        if rx.search(blob):
            return canon
    for k in ("model", "manufacturer"):
        v = (tags.get(k) or "").strip()
        if v and not BAD_OSM_RE.search(v) and len(v) <= 28:
            return v
    return None


def ensure_inputs(cache_dir):
    cache_dir.mkdir(parents=True, exist_ok=True)
    geo_path = cache_dir / "ne_10m_countries.geojson"
    if not geo_path.exists():
        urllib.request.urlretrieve(NE_URL, geo_path)

    for fname in ("hybrid-index-v1.bin", "hybrid-records-v1.bin"):
        fp = cache_dir / fname
        if not fp.exists():
            urllib.request.urlretrieve(SDB_BASE + fname, fp)

    osm_path = cache_dir / "osm_enriched.json"
    if not osm_path.exists():
        q = """[out:json][timeout:120];
(
  node["highway"="speed_camera"](34.7,19.3,48.6,30.2);
  node["enforcement"~"maxspeed|average_speed|traffic_signals"](34.7,19.3,48.6,30.2);
)->.cams;
rel["type"="enforcement"]["enforcement"~"maxspeed|average_speed|traffic_signals"](34.7,19.3,48.6,30.2)->.rels;
(
  .cams;
  way(bn.cams)["highway"];
  .rels;
  node(r.rels:"device");
  way(r.rels);
);
out body geom qt;"""
        body = ("data=" + urllib.parse.quote(q)).encode()
        for mirror in OVERPASS_MIRRORS:
            try:
                req = urllib.request.Request(mirror, data=body, headers={"User-Agent": "X5-Radar-Builder/1.0"})
                osm_path.write_bytes(urllib.request.urlopen(req, timeout=125).read())
                break
            except Exception:
                continue
    return geo_path, cache_dir / "hybrid-index-v1.bin", cache_dir / "hybrid-records-v1.bin", osm_path


def extract_osm_cameras(osm_path, classify):
    data = json.loads(osm_path.read_text(encoding="utf-8"))
    elements = data.get("elements", [])

    nodes = {}
    node_ways = {}
    rels = []

    for el in elements:
        t = el.get("type")
        if t == "node" and el.get("lat") is not None:
            nodes[el["id"]] = el
        elif t == "way":
            nds = el.get("nodes") or []
            for nid in nds:
                node_ways.setdefault(nid, []).append(el)
        elif t == "relation":
            rels.append(el)

    # Map device node_id -> relation metadata (maxspeed, enforcement kind, from->device bearing)
    rel_meta = {}
    for r in rels:
        rtags = r.get("tags") or {}
        enf = rtags.get("enforcement") or "maxspeed"
        rlim = parse_speed(rtags.get("maxspeed"))
        dev_ids = [m["ref"] for m in r.get("members", []) if m.get("type") == "node" and m.get("role") == "device"]
        from_nodes = [nodes.get(m["ref"]) for m in r.get("members", []) if m.get("type") == "node" and m.get("role") == "from"]
        from_node = next((x for x in from_nodes if x is not None), None)
        for did in dev_ids:
            dnode = nodes.get(did)
            hdg = None
            if from_node and dnode:
                d = haversine_m(from_node["lat"], from_node["lon"], dnode["lat"], dnode["lon"])
                if 5.0 <= d <= 1500.0:
                    hdg = bearing_deg(from_node["lat"], from_node["lon"], dnode["lat"], dnode["lon"])
            rel_meta[did] = {"limit": rlim, "enforcement": enf, "heading": hdg}

    out = []
    for nid, el in nodes.items():
        tags = el.get("tags") or {}
        is_cam = (
            tags.get("highway") == "speed_camera"
            or tags.get("enforcement") in ("maxspeed", "average_speed", "traffic_signals")
            or nid in rel_meta
        )
        if not is_cam:
            continue
        blob = " ".join(str(tags.get(k, "")) for k in ("name", "description", "operator", "note"))
        if BAD_OSM_RE.search(blob):
            continue

        lat, lon = float(el["lat"]), float(el["lon"])
        cc = classify(lat, lon)
        if not cc:
            continue

        dt, hdg = parse_osm_dir(tags)
        lim = parse_speed(tags.get("maxspeed"))
        mdl = extract_osm_model(tags)
        rmeta = rel_meta.get(nid)

        if rmeta:
            if lim is None and rmeta["limit"] is not None:
                lim = rmeta["limit"]
            if hdg is None and rmeta["heading"] is not None:
                hdg = rmeta["heading"]
                dt = 1

        # Inherit maxspeed & road bearing from parent highway way if missing!
        for w in node_ways.get(nid, []):
            wtags = w.get("tags") or {}
            if lim is None:
                lim = parse_speed(wtags.get("maxspeed")) or parse_speed(wtags.get("maxspeed:forward"))
            if hdg is None:
                nds = w.get("nodes") or []
                geom = w.get("geometry") or []
                if len(nds) == len(geom) and nid in nds and len(geom) >= 2:
                    idx = nds.index(nid)
                    i0 = max(0, idx - 1)
                    i1 = min(len(geom) - 1, idx + 1)
                    if i0 != i1:
                        brg = bearing_deg(geom[i0]["lat"], geom[i0]["lon"], geom[i1]["lat"], geom[i1]["lon"])
                        oneway = str(wtags.get("oneway", "")).lower() in ("yes", "1", "true", "-1")
                        if str(wtags.get("oneway", "")) == "-1":
                            brg = round((brg + 180.0) % 360.0, 1)
                        hdg = brg
                        dt = 1 if oneway else 2

        nm = (tags.get("name") or "").lower()
        enf_kind = (rmeta or {}).get("enforcement") or tags.get("enforcement") or ""
        is_mob = "trucam" in nm or "trepied" in nm or "mobil" in nm
        is_avg = enf_kind == "average_speed" or "medie" in nm
        is_red = enf_kind == "traffic_signals" or "semafor" in nm

        if is_mob:
            fam, t_label = "mobile", "Radar mobil"
        elif is_avg:
            fam, t_label = "fixed", "Viteză medie"
        elif is_red:
            fam, t_label = "fixed", "Semafor / roșu"
        else:
            fam, t_label = "fixed", "Cameră viteză"

        out.append({
            "id": f"osm-{nid}",
            "lat": round(lat, 6),
            "lon": round(lon, 6),
            "limit": lim,
            "family": fam,
            "type": t_label,
            "model": mdl,
            "heading": hdg if dt in (1, 2) else None,
            "dirType": dt if hdg is not None else (2 if dt == 2 else 0),
            "rear": False,
            "region": cc,
            "source": "osm",
        })
    return out


def extract_sdb_cameras(idx_path, rec_path, classify):
    idx = idx_path.read_bytes()
    rec = rec_path.read_bytes()
    _, _, size, ndesc, _, extra_len = struct.unpack_from("<8sHHIII", idx, 0)
    dsz = struct.calcsize("<hhIIIHHII")
    extra = json.loads(idx[24 + ndesc * dsz : 24 + ndesc * dsz + extra_len].decode("utf-8"))
    models_map = extra.get("models", {})

    out = []
    off = 24
    for _ in range(ndesc):
        _, _, boff, plen, _, count, _, _, _ = struct.unpack_from("<hhIIIHHII", idx, off)
        off += dsz
        raw = zlib.decompress(rec[boff : boff + plen])
        for j in range(count):
            r = raw[j * size : (j + 1) * size]
            lat = struct.unpack_from("<i", r, 0)[0] / 1e7
            lon = struct.unpack_from("<i", r, 4)[0] / 1e7
            if not (34.7 <= lat <= 48.6 and 19.3 <= lon <= 30.2):
                continue
            uid = struct.unpack_from("<I", r, 8)[0]
            tc = struct.unpack_from("<H", r, 12)[0]
            mcode = str(r[14])
            flags = r[15]
            is_est = bool(flags & 1)
            key = ("e" if is_est else "m") + str(tc)
            if key not in SDB_ALLOWED:
                continue
            cc = classify(lat, lon)
            if not cc:
                continue
            t_label, fam = SDB_ALLOWED[key]
            spd = struct.unpack_from("<H", r, 16)[0]
            dt_raw = struct.unpack_from("<H", r, 18)[0]
            hdg_raw = struct.unpack_from("<H", r, 20)[0]
            rear_flag = bool(r[24] & 0x10)
            mname = (models_map.get(mcode) or {}).get("name")
            if mname in GENERIC_MODELS:
                mname = None
            lim = spd if 15 <= spd <= 160 else None
            hdg = round(hdg_raw / 100.0, 1) if hdg_raw != 65535 and 0 <= hdg_raw < 36000 else None
            dt = dt_raw if dt_raw in (1, 2) and hdg is not None else 0
            src = "estrelka" if is_est else "mapcam"
            out.append({
                "id": f"{src}-{uid}",
                "lat": round(lat, 6),
                "lon": round(lon, 6),
                "limit": lim,
                "family": fam,
                "type": t_label,
                "model": mname,
                "heading": hdg,
                "dirType": dt,
                "rear": rear_flag,
                "region": cc,
                "source": src,
            })
    return out


def send_telegram_alert(message, tg_env_path=None):
    tok = os.environ.get("TELEGRAM_BOT_TOKEN")
    cid = os.environ.get("TELEGRAM_CHAT_ID")
    if (not tok or not cid) and tg_env_path and Path(tg_env_path).exists():
        env = {}
        for line in Path(tg_env_path).read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
        tok = tok or env.get("TELEGRAM_BOT_TOKEN")
        cid = cid or env.get("TELEGRAM_CHAT_ID")
    if not tok or not cid:
        return False
    payload = json.dumps({"chat_id": cid, "text": message}).encode("utf-8")
    req = urllib.request.Request(
        f"https://api.telegram.org/bot{tok}/sendMessage",
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=12) as r:
        r.read()
    return True


def count_genuinely_new(prev_cams, merged_cams):
    cell_size = 45.0 / 111320.0
    prev_ids = {c["id"] for c in prev_cams}
    prev_grid = {}
    for c in prev_cams:
        cy, cx = int(c["lat"] / cell_size), int(c["lon"] / cell_size)
        prev_grid.setdefault((cy, cx), []).append(c)

    new_cams = []
    for c in merged_cams:
        if c["id"] in prev_ids:
            continue
        cy, cx = int(c["lat"] / cell_size), int(c["lon"] / cell_size)
        near = False
        for gy in range(cy - 1, cy + 2):
            for gx in range(cx - 1, cx + 2):
                for o in prev_grid.get((gy, gx), []):
                    if haversine_m(c["lat"], c["lon"], o["lat"], o["lon"]) <= 45.0:
                        near = True
                        break
                if near:
                    break
            if near:
                break
        if not near:
            new_cams.append(c)
    return new_cams


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", type=Path, default=None, help="Cache folder (auto temp dir when --cleanup-cache)")
    ap.add_argument("--mgu-out", type=Path, default=None, help="Optional path to cameras_seed.js")
    ap.add_argument("--check", action="store_true", help="Read-only dry-run: compare upstream vs current seed")
    ap.add_argument("--notify-telegram", action="store_true", help="Send Telegram summary if new fixed cameras exist")
    ap.add_argument("--force-notify", action="store_true", help="Send Telegram summary even when 0 new cameras")
    ap.add_argument("--cleanup-cache", action="store_true", help="Delete temporary cache folder on exit")
    args = ap.parse_args()

    auto_temp = False
    if args.cache is None:
        if args.cleanup_cache:
            cache_dir = Path(tempfile.mkdtemp(prefix="radar-check-"))
            auto_temp = True
        else:
            cache_dir = DEFAULT_CACHE
    else:
        cache_dir = args.cache

    try:
        geo_path, idx_path, rec_path, osm_path = ensure_inputs(cache_dir)
        target_polys, foreign_polys = load_polygons(geo_path)
        classify = make_classifier(target_polys, foreign_polys)

        prev_all = []
        existing_md = []
        if SEED_PATH.exists():
            prev_all = json.loads(SEED_PATH.read_text(encoding="utf-8")).get("cameras", [])
            for c in prev_all:
                cc = classify(c["lat"], c["lon"])
                if cc == "MD":
                    if c.get("limit") == 10 and ("STOP" in str(c.get("type", "")) or "пешеход" in str(c.get("type", ""))):
                        continue
                    if c.get("family") == "dummy" or c.get("type") == "Муляж":
                        continue
                    item = dict(c)
                    item["region"] = "MD"
                    existing_md.append(item)

        sdb_cams = extract_sdb_cameras(idx_path, rec_path, classify)
        osm_cams = extract_osm_cameras(osm_path, classify)

        cell_size = 45.0 / 111320.0
        grid = {}
        by_id = {}
        merged = []

        def add_direct(cam):
            if cam["id"] in by_id:
                return
            by_id[cam["id"]] = cam
            merged.append(cam)
            cy, cx = int(cam["lat"] / cell_size), int(cam["lon"] / cell_size)
            grid.setdefault((cy, cx), []).append(cam)

        def insert_or_enrich(cam):
            if cam["id"] in by_id:
                ex = by_id[cam["id"]]
                if not ex.get("model") and cam.get("model"):
                    ex["model"] = cam["model"]
                if ex.get("limit") is None and cam.get("limit") is not None:
                    ex["limit"] = cam["limit"]
                if ex.get("heading") is None and cam.get("heading") is not None:
                    ex["heading"] = cam["heading"]
                    ex["dirType"] = cam["dirType"]
                return

            cy, cx = int(cam["lat"] / cell_size), int(cam["lon"] / cell_size)
            nearest = None
            nearest_d = 999.0
            for gy in range(cy - 1, cy + 2):
                for gx in range(cx - 1, cx + 2):
                    for o in grid.get((gy, gx), []):
                        d = haversine_m(cam["lat"], cam["lon"], o["lat"], o["lon"])
                        if d <= 45.0:
                            if (
                                o.get("dirType") == 1
                                and cam.get("dirType") == 1
                                and o.get("heading") is not None
                                and cam.get("heading") is not None
                                and angle_diff(o["heading"], cam["heading"]) >= 135.0
                                and o["family"] == "fixed"
                                and cam["family"] == "fixed"
                            ):
                                continue
                            if d < nearest_d:
                                nearest_d = d
                                nearest = o
            if nearest is not None:
                if not nearest.get("model") and cam.get("model"):
                    nearest["model"] = cam["model"]
                if nearest.get("limit") is None and cam.get("limit") is not None:
                    nearest["limit"] = cam["limit"]
                if nearest.get("heading") is None and cam.get("heading") is not None:
                    nearest["heading"] = cam["heading"]
                    nearest["dirType"] = cam["dirType"]
                return

            add_direct(cam)

        for c in existing_md:
            add_direct(c)
        for c in [x for x in sdb_cams if x["family"] == "fixed"]:
            insert_or_enrich(c)
        for c in [x for x in osm_cams if x["family"] == "fixed"]:
            insert_or_enrich(c)
        for c in [x for x in sdb_cams if x["family"] == "mobile"]:
            insert_or_enrich(c)
        for c in [x for x in osm_cams if x["family"] == "mobile"]:
            insert_or_enrich(c)

        ORDER = {"MD": 0, "RO": 1, "BG": 2, "GR": 3}
        merged.sort(key=lambda c: (ORDER.get(c["region"], 9), c["lat"], c["lon"], c["id"]))

        now_iso = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        new_cams = count_genuinely_new(prev_all, merged)
        new_fixed = [c for c in new_cams if c["family"] == "fixed"]
        by_reg = Counter(c["region"] for c in new_cams)

        if args.check:
            print(
                f"[CHECK {now_iso}] current={len(prev_all)} upstream={len(merged)} "
                f"new_total={len(new_cams)} new_fixed={len(new_fixed)} by_region={dict(by_reg)}"
            )
            if args.notify_telegram and (len(new_fixed) > 0 or len(new_cams) >= 3 or args.force_notify):
                reg_str = ", ".join(f"{r}: +{by_reg[r]}" for r in ("MD", "RO", "BG", "GR") if by_reg[r]) or "0 camere noi"
                msg = (
                    f"📡 X5 Radar Check ({now_iso[:10]})\n"
                    f"• În bază acum: {len(prev_all)} camere\n"
                    f"• Camere noi în OSM/SDB: +{len(new_cams)} ({len(new_fixed)} fixe) — {reg_str}"
                )
                if len(new_cams) > 0:
                    msg += "\n• Update: python3 portal/scripts/build-radar-seed.py --cleanup-cache && docker compose -f deploy/docker-compose.yml up -d --build"
                send_telegram_alert(msg)
            return

        payload = {
            "updatedAt": now_iso,
            "revision": f"poly10m-{now_iso[:10]}-{len(merged)}",
            "cameras": merged,
        }

        tmp_seed = SEED_PATH.with_suffix(".json.tmp")
        tmp_seed.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        os.replace(tmp_seed, SEED_PATH)

        if args.mgu_out:
            compact = []
            for c in merged:
                item = {
                    "id": c["id"],
                    "lat": round(c["lat"], 5),
                    "lon": round(c["lon"], 5),
                    "lim": c["limit"],
                    "fam": "m" if c["family"] == "mobile" else "f",
                    "t": c["type"],
                    "hdg": round(c["heading"]) if c["heading"] is not None else None,
                    "dt": c["dirType"] or 0,
                    "rear": 1 if c.get("rear") else 0,
                    "reg": c["region"],
                }
                if c.get("model"):
                    item["m"] = str(c["model"])[:32]
                compact.append(item)
            js = "'use strict';\nmodule.exports = " + json.dumps({"updatedAt": now_iso, "cameras": compact}, ensure_ascii=False, separators=(",", ":")) + ";\n"
            tmp_js = args.mgu_out.with_suffix(".js.tmp")
            tmp_js.write_text(js, encoding="utf-8")
            os.replace(tmp_js, args.mgu_out)

        print(f"Saved {len(merged)} verified cameras -> {SEED_PATH}")
        for reg in ("MD", "RO", "BG", "GR"):
            sub = [c for c in merged if c["region"] == reg]
            fix = sum(1 for c in sub if c["family"] == "fixed")
            mob = sum(1 for c in sub if c["family"] == "mobile")
            w_lim = sum(1 for c in sub if c["limit"] is not None)
            w_hdg = sum(1 for c in sub if c["heading"] is not None)
            w_mdl = sum(1 for c in sub if c.get("model"))
            print(f"  {reg}: total={len(sub):4d} | fixed={fix:4d} | mobile={mob:3d} | withLimit={w_lim:4d} ({100*w_lim/max(1,len(sub)):.0f}%) | withHeading={w_hdg:4d} ({100*w_hdg/max(1,len(sub)):.0f}%) | withModel={w_mdl:3d}")
    finally:
        if args.cleanup_cache and (auto_temp or cache_dir.exists()):
            shutil.rmtree(cache_dir, ignore_errors=True)


if __name__ == "__main__":
    main()
