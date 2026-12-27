# -*- coding: utf-8 -*-
"""
把 tools/china-geo.json（来源：github.com/zkeyoned/map-of-us-template, MIT）投影、简化，
生成页面直接引用的 map-data.js。

用法： python tools/build_map_data.py
"""
import json, math, os

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SRC = os.path.join(HERE, "china-geo.json")
OUT = os.path.join(ROOT, "map-data.js")

W, PAD = 1000, 26
TOL = 0.9  # 简化容差（viewBox 单位）

geo = json.load(open(SRC, encoding="utf-8"))

def mx(lon): return math.radians(lon)
def my(lat): return math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))

def polys_of(geom, min_lat=None):
    t, c = geom["type"], geom["coordinates"]
    polys = [c] if t == "Polygon" else list(c) if t == "MultiPolygon" else []
    out = []
    for poly in polys:
        if min_lat is not None and max(p[1] for p in poly[0]) < min_lat:
            continue
        out.append(poly)
    return out

def dp(points, tol):
    if len(points) < 3:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        if b <= a + 1:
            continue
        ax, ay = points[a]; bx, by = points[b]
        dx, dy = bx - ax, by - ay; den = dx * dx + dy * dy
        md, idx = -1.0, -1
        for i in range(a + 1, b):
            px, py = points[i]
            if den == 0:
                d = (px - ax) ** 2 + (py - ay) ** 2
            else:
                t = max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / den))
                d = (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2
            if d > md:
                md, idx = d, i
        if md > tol * tol:
            keep[idx] = True
            stack += [(a, idx), (idx, b)]
    return [p for p, k in zip(points, keep) if k]

def ring_area(pts):
    a = 0.0
    for i in range(len(pts)):
        x1, y1 = pts[i]; x2, y2 = pts[(i + 1) % len(pts)]
        a += x1 * y2 - x2 * y1
    return abs(a) / 2

feats = [f for f in geo["features"] if str(f["properties"].get("adcode")) != "100000_JD"]
lons, lats, prov_polys = [], [], {}
for f in feats:
    ad = str(f["properties"]["adcode"]); name = f["properties"]["name"]
    polys = polys_of(f["geometry"], min_lat=17.5 if ad == "460000" else None)
    prov_polys[ad] = (name, polys)
    for poly in polys:
        for p in poly[0]:
            lons.append(p[0]); lats.append(p[1])

mxMin, mxMax = mx(min(lons)), mx(max(lons))
myMin, myMax = my(min(lats)), my(max(lats))
s = (W - 2 * PAD) / (mxMax - mxMin)
H = round((myMax - myMin) * s + 2 * PAD)

def project(lon, lat):
    return (PAD + (mx(lon) - mxMin) * s, PAD + (myMax - my(lat)) * s)

out_provs = []
for ad, (name, polys) in prov_polys.items():
    d_parts = []
    for poly in polys:
        for ring in poly:
            pts = [project(p[0], p[1]) for p in ring]
            if len(pts) > 1 and pts[0] == pts[-1]:
                pts = pts[:-1]
            simp = dp(pts, TOL)
            if len(simp) < 3 or ring_area(simp) < 0.4:
                continue
            d_parts.append("M" + " ".join(f"{x:.1f},{y:.1f}" for x, y in simp) + "Z")
    out_provs.append({"ad": ad, "name": name, "d": "".join(d_parts)})

# 南海诸岛（断续线）小图
jd = [f for f in geo["features"] if str(f["properties"].get("adcode")) == "100000_JD"][0]
IW, IH, IP = 108, 150, 8
jd_polys = polys_of(jd["geometry"])
jlons = [p[0] for poly in jd_polys for p in poly[0]]
jlats = [p[1] for poly in jd_polys for p in poly[0]]
jmx0, jmx1 = mx(min(jlons)), mx(max(jlons)); jmy0, jmy1 = my(min(jlats)), my(max(jlats))
js = min((IW - 2 * IP) / (jmx1 - jmx0), (IH - 2 * IP) / (jmy1 - jmy0))
jox = (IW - (jmx1 - jmx0) * js) / 2; joy = (IH - (jmy1 - jmy0) * js) / 2
jd_parts = []
for poly in jd_polys:
    for ring in poly:
        pts = [(jox + (mx(p[0]) - jmx0) * js, joy + (jmy1 - my(p[1])) * js) for p in ring]
        simp = dp(pts, 0.6)
        if len(simp) >= 3:
            jd_parts.append("M" + " ".join(f"{x:.1f},{y:.1f}" for x, y in simp) + "Z")

data = {
    "viewBox": f"0 0 {W} {H}", "w": W, "h": H, "pad": PAD,
    "proj": {"s": round(s, 6), "mxMin": mxMin, "myMax": myMax, "ox": PAD, "oy": PAD},
    "provinces": out_provs,
    "dash": {"w": IW, "h": IH, "d": "".join(jd_parts)},
    "credit": "中国省级边界数据源自 zkeyoned/map-of-us-template (MIT) · data/china-geo.json，经简化与墨卡托投影预生成",
}
js = ("/* 中国地图预生成数据（省界路径 + 投影参数）\n   " + data["credit"] + " */\n"
      "window.CHINA_MAP = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n")
open(OUT, "w", encoding="utf-8").write(js)
print("wrote", OUT, round(os.path.getsize(OUT) / 1024, 1), "KB,", len(out_provs), "provinces")
