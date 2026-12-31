"""Gera as bases dos mapas do site a partir de dados abertos.

Relevo: AWS Terrain Tiles (SRTM e outros). Uso do solo: ESA WorldCover 2021 (CC BY 4.0).
Limites municipais: github.com/tbrugz/geodata-br (IBGE).

Uso: python scripts/gerar_dados.py <pasta_de_cache> [area ...]
Depende de: numpy pillow rasterio scipy shapely contourpy
"""
import heapq, io, json, math, os, sys, urllib.request
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage
import contourpy
import rasterio
from rasterio.enums import Resampling
from rasterio.features import rasterize, shapes
from rasterio.transform import from_bounds
from rasterio.vrt import WarpedVRT
from shapely.geometry import shape, box, mapping, LineString
from shapely.ops import unary_union
from shapely.validation import make_valid

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "data"
CACHE = Path(sys.argv[1] if len(sys.argv) > 1 else ".cache"); CACHE.mkdir(parents=True, exist_ok=True)
R = 6378137.0

# nome: (oeste, sul, leste, norte), zoom, exutório para delimitar a bacia
AREAS = {
    "macae":     ((-42.66, -22.64, -41.66, -21.98), 11, ("ponto", -41.782, -22.374)),
    "uvas":      ((-43.86, -21.70, -43.36, -21.18), 12, ("represa",)),
    "joinville": ((-49.36, -26.50, -48.70, -25.96), 11, ("bacias", [("Cubatão", -48.800, -26.177), ("Piraí", -48.787, -26.478)])),
    "litoral":   ((-50.95, -30.32, -49.35, -29.42), 11, None),
    "viana":     ((-55.82, -29.78, -55.14, -29.26), 11, None),
    "poa":       ((-51.36, -30.28, -50.98, -29.93), 11, None),
    "rs":        ((-57.75, -33.85, -49.55, -27.00), 8, None),
}
UF = {"macae": [33], "uvas": [31], "joinville": [42], "litoral": [43], "viana": [43], "poa": [43], "rs": [43]}
LC = {10: ("Floresta", "#1f6b2c"), 20: ("Arbustiva", "#8a9a3c"), 30: ("Campo e pastagem", "#cfd46a"),
      40: ("Lavoura", "#e9a23b"), 50: ("Área construída", "#c8412f"), 60: ("Solo exposto e areia", "#e8d9b0"),
      80: ("Água", "#3d7fc1"), 90: ("Área úmida", "#57b3a4"), 95: ("Mangue", "#2f8f7a")}


def fetch(url, name):
    p = CACHE / name
    if not p.exists():
        with urllib.request.urlopen(url, timeout=120) as r:
            p.write_bytes(r.read())
    return p


def merc(lon, lat):
    return R * math.radians(lon), R * math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))


def lonlat(x, y):
    return math.degrees(x / R), math.degrees(2 * math.atan(math.exp(y / R)) - math.pi / 2)


def dem_mosaic(bbox, z):
    w, s, e, n = bbox
    size = 256 * 2 ** z
    px = lambda lon: (lon + 180) / 360 * size
    py = lambda lat: (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * size
    x0, x1, y0, y1 = int(px(w)), int(px(e)), int(py(n)), int(py(s))
    dem = np.zeros((y1 - y0, x1 - x0), np.float32)
    for tx in range(x0 // 256, (x1 - 1) // 256 + 1):
        for ty in range(y0 // 256, (y1 - 1) // 256 + 1):
            f = fetch(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{tx}/{ty}.png", f"dem_{z}_{tx}_{ty}.png")
            a = np.asarray(Image.open(f).convert("RGB"), np.float32)
            t = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
            ox, oy = tx * 256 - x0, ty * 256 - y0
            sx0, sy0 = max(0, -ox), max(0, -oy)
            sx1, sy1 = min(256, x1 - x0 - ox), min(256, y1 - y0 - oy)
            dem[oy + sy0:oy + sy1, ox + sx0:ox + sx1] = t[sy0:sy1, sx0:sx1]
    res = 2 * math.pi * R / size
    ext = (x0 * res - math.pi * R, math.pi * R - y1 * res, x1 * res - math.pi * R, math.pi * R - y0 * res)
    return dem, ext, res


def landcover(ext, shp):
    """Reamostra o WorldCover para a mesma grade do MDE."""
    w, s = lonlat(ext[0], ext[1]); e, n = lonlat(ext[2], ext[3])
    out = np.zeros(shp, np.uint8)
    tr = from_bounds(*ext, shp[1], shp[0])
    for la in range(math.floor(s / 3) * 3, math.floor(n / 3) * 3 + 1, 3):
        for lo in range(math.floor(w / 3) * 3, math.floor(e / 3) * 3 + 1, 3):
            tag = f"{'S' if la < 0 else 'N'}{abs(la):02d}{'W' if lo < 0 else 'E'}{abs(lo):03d}"
            url = f"/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{tag}_Map.tif"
            cache = CACHE / f"wc_{tag}_{int(ext[0])}_{int(ext[1])}_{shp[1]}.npy"
            if cache.exists():
                a = np.load(cache)
            else:
                try:
                    with rasterio.open(url) as src, WarpedVRT(src, crs="EPSG:3857", transform=tr, width=shp[1], height=shp[0],
                                                               resampling=Resampling.nearest, nodata=0) as v:
                        a = v.read(1)
                except rasterio.errors.RasterioIOError as err:
                    print("  sem WorldCover", tag, err); continue
                np.save(cache, a)
            out = np.where(out == 0, a, out)
    return out


def flow(dem):
    """Priority-flood: direção e acumulação de fluxo."""
    h, w = dem.shape
    N = h * w
    z = dem.ravel().tolist()
    down = [-1] * N
    seen = bytearray(N)
    q = []
    for i in range(N):
        r, c = divmod(i, w)
        if r in (0, h - 1) or c in (0, w - 1) or z[i] <= 0:
            q.append((z[i], i)); seen[i] = 1
    heapq.heapify(q)
    # ruído mínimo: evita canais retos e paralelos nas áreas planas
    ruido = (np.random.default_rng(1).random(N) * 0.05).tolist()
    order = []
    while q:
        lvl, i = heapq.heappop(q)
        order.append(i)
        r, c = divmod(i, w)
        for dr, dc in ((-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)):
            rr, cc = r + dr, c + dc
            if 0 <= rr < h and 0 <= cc < w:
                j = rr * w + cc
                if not seen[j]:
                    seen[j] = 1
                    down[j] = i
                    heapq.heappush(q, (max(lvl, z[j]) + ruido[j], j))
    acc = [1] * N
    for i in reversed(order):
        d = down[i]
        if d >= 0:
            acc[d] += acc[i]
    return down, np.array(acc).reshape(h, w), order


def rivers(dem, down, acc, thr, to_ll):
    h, w = dem.shape
    mask = (acc.ravel() >= thr) & (dem.ravel() > 0)
    cells = np.flatnonzero(mask)
    nin = {}
    for i in cells:
        d = down[i]
        if d >= 0 and mask[d]:
            nin[d] = nin.get(d, 0) + 1
    feats = []
    starts = [i for i in cells if nin.get(i, 0) != 1]
    flat = acc.ravel()
    for s in starts:
        path = [int(s)]
        j = down[s]
        while j >= 0 and mask[j]:
            path.append(j)
            if nin.get(j, 0) != 1:
                break
            j = down[j]
        if len(path) < 3:
            continue
        pts = [to_ll(p % w + .5, p // w + .5) for p in path]
        line = LineString(pts).simplify(0.0006 if w < 2000 else 0.001)
        order = min(5, 1 + int(math.log(max(1, flat[path[len(path) // 2]] / thr), 3)))
        feats.append({"type": "Feature", "properties": {"o": order},
                      "geometry": {"type": "LineString", "coordinates": [[round(a, 5), round(b, 5)] for a, b in line.coords]}})
    return {"type": "FeatureCollection", "features": feats}


def upstream(down, order, seed, shp):
    inside = np.zeros(shp[0] * shp[1], bool)
    inside[seed] = True
    for i in order:  # do exutório para as cabeceiras
        d = down[i]
        if d >= 0 and inside[d]:
            inside[i] = True
    return inside.reshape(shp)


def ramp(v, stops):
    xs = [s[0] for s in stops]
    return np.stack([np.interp(v, xs, [int(s[1][k:k + 2], 16) for s in stops]) for k in (1, 3, 5)], -1)


def shade(dem, res, lat, exag):
    gy, gx = np.gradient(dem, res * math.cos(math.radians(lat)))
    slope = np.arctan(np.hypot(gx, gy) * exag)
    aspect = np.arctan2(-gx, gy)
    out = 0
    for az, wt in ((315, .6), (270, .2), (360, .2)):
        a, alt = math.radians(az), math.radians(45)
        out = out + wt * np.clip(np.sin(alt) * np.cos(slope) + np.cos(alt) * np.sin(slope) * np.cos(a - aspect), 0, 1)
    return out


def save(rgb, path, q=78):
    Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).save(path, "WEBP", quality=q, method=6)


def municipalities(name, bbox):
    frame = box(*bbox)
    feats = []
    for uf in UF[name]:
        f = fetch(f"https://raw.githubusercontent.com/tbrugz/geodata-br/master/geojson/geojs-{uf}-mun.json", f"mun_{uf}.json")
        for ft in json.loads(f.read_text(encoding="utf-8", errors="replace"))["features"]:
            g = make_valid(shape(ft["geometry"]))  # buffer(0) descartava parte de polígonos inválidos
            if not g.intersects(frame):
                continue
            g = g.simplify(0.012 if name == "rs" else 0.0008)
            parte = g.intersection(frame)
            if parte.area < frame.area * .002 and name != "rs":
                continue
            c = parte.representative_point()
            divisa = g.boundary.intersection(frame.buffer(-0.001))  # só as divisas dentro da moldura
            if divisa.is_empty:
                continue
            feats.append({"type": "Feature", "geometry": mapping(divisa), "properties": {
                "nome": ft["properties"]["name"], "rotulo": [round(c.y, 4), round(c.x, 4)],
                "grande": bool(parte.area > frame.area * .025)}})
    return {"type": "FeatureCollection", "features": feats}


def main():
    so = sys.argv[2:]
    for name, (bbox, z, outlet) in AREAS.items():
        if so and name not in so:
            continue
        print(name)
        d = OUT / name; d.mkdir(parents=True, exist_ok=True)
        dem, ext, res = dem_mosaic(bbox, z)
        h, w = dem.shape
        w_, s_ = lonlat(ext[0], ext[1]); e_, n_ = lonlat(ext[2], ext[3])
        lat = (s_ + n_) / 2
        ground = res * math.cos(math.radians(lat))
        cell_km2 = ground ** 2 / 1e6
        to_ll = lambda col, row: lonlat(ext[0] + col * res, ext[3] - row * res)
        lc = landcover(ext, dem.shape)
        sea = (dem <= 0) & np.isin(lc, [0, 80])
        dem = np.where(sea, 0, np.maximum(dem, 0.1))
        smooth = ndimage.gaussian_filter(dem, 1.0)

        print("  fluxo", dem.shape)
        down, acc, order = flow(smooth)
        thr = max(60, int((45 if name == "rs" else 1.2 if name != "uvas" else .6) / cell_km2))
        riv = rivers(smooth, down, acc, thr, to_ll)

        basin, basin_gj, area = None, None, None
        tr = from_bounds(*ext, w, h)

        def seed_at(lon, lat_, raio):
            x, y = merc(lon, lat_)
            col, row = int((x - ext[0]) / res), int((ext[3] - y) / res)
            k = int(raio / ground)
            win = acc[max(0, row - k):row + k, max(0, col - k):col + k]
            rr, cc = np.unravel_index(win.argmax(), win.shape)
            return (max(0, row - k) + rr) * w + max(0, col - k) + cc

        def contorno(mask):
            polys = [shape(p) for p, v in shapes(mask.astype(np.uint8), mask=mask, transform=tr)]
            p = max(polys, key=lambda q: q.area).simplify(res * 2.5)
            return {"type": "Polygon", "coordinates": [[[round(v, 5) for v in lonlat(*xy)] for xy in p.exterior.coords]]}

        limite = ROOT / "scripts" / "limites" / f"{name}.json"
        if limite.exists():  # limite oficial do projeto, no lugar do calculado pelo relevo
            basin_gj = json.loads(limite.read_text(encoding="utf-8"))
            geom = shape(basin_gj["geometry"])
            proj = [{"type": "Polygon", "coordinates": [[merc(*c) for c in p.exterior.coords]]} for p in geom.geoms]
            basin = rasterize(proj, out_shape=dem.shape, transform=tr).astype(bool)
            area = basin_gj["properties"]["km2"]
        elif outlet and outlet[0] == "bacias":
            basin, feats = np.zeros(dem.shape, bool), []
            for nome, lon, lat_ in outlet[1]:
                m = upstream(down, order, seed_at(lon, lat_, 800), dem.shape)
                km2 = round(float(m.sum() * cell_km2))
                print("  bacia", nome, km2)
                basin |= m
                c = shape(contorno(m)).representative_point()
                feats.append({"type": "Feature", "properties": {"nome": nome, "km2": km2, "rotulo": [round(c.y, 4), round(c.x, 4)]}, "geometry": contorno(m)})
            basin_gj = {"type": "FeatureCollection", "features": feats}
            area = float(basin.sum() * cell_km2)
        elif outlet:
            if outlet[0] == "ponto":
                seed = seed_at(outlet[1], outlet[2], 2500)
            else:  # maior corpo d'água do recorte = represa; exutório = célula de maior acumulação nela
                lab, n = ndimage.label(lc == 80)
                big = lab == 1 + np.argmax(ndimage.sum(lc == 80, lab, range(1, n + 1)))
                seed = int(np.argmax(np.where(ndimage.binary_dilation(big, iterations=2), acc, 0)))
            basin = upstream(down, order, seed, dem.shape)
            area = float(basin.sum() * cell_km2)
            print("  bacia km2", round(area))
            basin_gj = {"type": "Feature", "properties": {}, "geometry": contorno(basin)}

        hs = shade(dem, res, lat, 2.2 if name != "rs" else 8)
        light = (0.45 + 0.75 * hs)[..., None]
        land = dem[dem > 0]
        lo, hi = np.percentile(land, [0.5, 99.5])
        t = np.clip((dem - lo) / max(1, hi - lo), 0, 1)
        hyps = ramp(t, [(0, "#2f7d4a"), (.18, "#7fae57"), (.36, "#d9d27a"), (.55, "#d99f52"), (.75, "#a4673f"), (.9, "#8c7466"), (1, "#f1ece4")])
        water = np.array([184, 214, 232])
        relief = hyps * light
        relief[sea] = water
        save(relief, d / "relevo.webp")

        gy, gx = np.gradient(smooth, ground)
        slope = np.hypot(gx, gy) * 100
        classes = np.digitize(slope, [3, 8, 20, 45, 75])
        cols = np.array([[245, 243, 224], [205, 224, 160], [240, 214, 108], [229, 148, 66], [188, 72, 50], [112, 34, 45]])
        sl = cols[classes] * (0.7 + 0.4 * hs)[..., None]
        sl[sea] = water
        save(sl, d / "declividade.webp")

        lcrgb = np.full(dem.shape + (3,), 236.0)
        for code, (_, hexc) in LC.items():
            lcrgb[lc == code] = [int(hexc[k:k + 2], 16) for k in (1, 3, 5)]
        lcrgb *= (0.72 + 0.38 * hs)[..., None]
        lcrgb[sea] = water
        save(lcrgb, d / "uso.webp", 74)

        base = 250 * (0.62 + 0.45 * hs)[..., None] * np.array([1.0, 0.995, 0.97])
        base[sea] = water
        base[(lc == 80) & ~sea] = [120, 170, 214]
        save(base, d / "sombra.webp")

        # miniaturas da lista de camadas
        for base_nome in ("relevo", "declividade", "uso", "sombra"):
            im = Image.open(d / f"{base_nome}.webp")
            lado = min(im.size)
            esq, topo = (im.width - lado) // 2, (im.height - lado) // 2
            im.crop((esq, topo, esq + lado, topo + lado)).resize((128, 128), Image.LANCZOS).save(d / f"mini_{base_nome}.webp", "WEBP", quality=80)

        # curvas de nível
        step = 100 if hi - lo > 700 else 50 if hi - lo > 300 else 20
        if name == "rs":
            step = 200
        cg = contourpy.contour_generator(z=ndimage.gaussian_filter(dem, 2.5))
        curves = []
        for lv in range(step, int(dem.max()), step):
            for seg in cg.lines(lv):
                if len(seg) < 40:
                    continue
                line = LineString([to_ll(c + .5, r + .5) for c, r in seg]).simplify(0.0007 if name != "rs" else .005)
                curves.append({"type": "Feature", "properties": {"z": lv, "m": lv % (step * 5) == 0},
                               "geometry": {"type": "LineString", "coordinates": [[round(a, 5), round(b, 5)] for a, b in line.coords]}})

        zone = basin if basin is not None else ~sea
        total = max(1, zone.sum())
        stats = [{"nome": n, "cor": c, "pct": round(float(((lc == k) & zone).sum()) / total * 100, 1)} for k, (n, c) in LC.items()]
        stats = sorted([s for s in stats if s["pct"] >= 0.5], key=lambda s: -s["pct"])
        sst = [round(float(((classes == i) & zone).sum()) / total * 100, 1) for i in range(6)]

        meta = {"bounds": [[s_, w_], [n_, e_]], "alt": [int(land.min()), int(dem.max())], "hyps": [int(lo), int(hi)],
                "curva": step, "areaBacia": None if area is None else round(area), "uso": stats, "declividade": sst,
                "limiarDrenagem": round(thr * cell_km2, 1)}
        for fn, obj in (("meta", meta), ("drenagem", riv), ("curvas", {"type": "FeatureCollection", "features": curves}),
                        ("municipios", municipalities(name, (w_, s_, e_, n_))), ("bacia", basin_gj)):
            if obj is not None:
                (d / f"{fn}.json").write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    main()
