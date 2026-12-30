"""Base da capa: Porto Alegre, o Delta do Jacuí e o Guaíba.

Uso: python scripts/gerar_capa.py <pasta_de_cache>
"""
import heapq, json, sys

import numpy as np
from PIL import Image
from scipy import ndimage
from shapely.geometry import LineString

import gerar_dados as g

BBOX = (-51.72, -30.31, -50.86, -29.86)
OUT = g.OUT / "capa"


def linha(pts, tol=0.0006):
    return [[round(x, 4), round(y, 4)] for x, y in LineString(pts).simplify(tol).coords]


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    dem, ext, res = g.dem_mosaic(BBOX, 12)
    h, w = dem.shape
    lc = g.landcover(ext, dem.shape)
    agua = ndimage.binary_opening((lc == 80) | ((lc == 0) & (dem <= 0)), iterations=1)
    to_ll = lambda c, r: g.lonlat(ext[0] + c * res, ext[3] - r * res)
    lat = (BBOX[1] + BBOX[3]) / 2
    cell = (res * np.cos(np.radians(lat))) ** 2 / 1e6

    # drenagem em terra, sem atravessar os corpos d'água
    smooth = ndimage.gaussian_filter(np.maximum(dem, 0.1), 1.2)
    smooth[agua] = 0
    down, acc, _ = g.flow(smooth)
    acc = np.where(agua, 0, acc)
    rios = g.rivers(np.where(agua, 0, smooth), down, acc, int(0.7 / cell), to_ll)

    # contornos da água
    lab, n = ndimage.label(agua)
    tam = ndimage.sum(agua, lab, range(1, n + 1))
    grandes = np.isin(lab, np.flatnonzero(tam * cell > 0.15) + 1)
    cg = g.contourpy.contour_generator(z=np.pad(ndimage.gaussian_filter(grandes.astype(float), 1), 1))
    margens = [linha([to_ll(c - .5, r - .5) for c, r in s]) for s in cg.lines(0.5) if len(s) > 20]

    # linhas de corrente no Guaíba: caminho de menor custo até a saída sul, preferindo o meio do canal
    f = 4
    lago = (lab == 1 + np.argmax(tam))[::f, ::f]
    H, W = lago.shape
    custo = 1 / (ndimage.distance_transform_edt(lago) + .3) ** 1.3
    linhas, cols = np.nonzero(lago)
    sul = linhas.max()
    dist, prox = np.full((H, W), np.inf), {}
    q = [(0.0, sul, c) for c in cols[linhas >= sul - 1]]
    for d, r, c in q:
        dist[r, c] = d
    heapq.heapify(q)
    while q:
        d, r, c = heapq.heappop(q)
        if d > dist[r, c]:
            continue
        for dr, dc in ((-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)):
            a, b = r + dr, c + dc
            if 0 <= a < H and 0 <= b < W and lago[a, b]:
                nd = d + custo[a, b] * (dr * dr + dc * dc) ** .5
                if nd < dist[a, b]:
                    dist[a, b], prox[(a, b)] = nd, (r, c)
                    heapq.heappush(q, (nd, a, b))
    rng = np.random.default_rng(7)
    cand = [(r, c) for r, c in zip(linhas, cols) if np.isfinite(dist[r, c]) and r < sul - 40]
    correntes = []
    for i in rng.choice(len(cand), size=min(90, len(cand)), replace=False):
        p, path = cand[i], []
        while p is not None:
            path.append(p)
            p = prox.get(p)
        if len(path) > 25:
            pts = ndimage.uniform_filter1d(np.array(path, float), 7, axis=0, mode="nearest")
            correntes.append(linha([to_ll(c * f + .5, r * f + .5) for r, c in pts], 0.0012))

    hs = g.shade(dem, res, lat, 2.5)
    t = np.clip(dem / 260, 0, 1)
    rgb = g.ramp(t, [(0, "#2f7d4a"), (.18, "#7fae57"), (.4, "#d9d27a"), (.65, "#d99f52"), (1, "#a4673f")]) * (.5 + .7 * hs)[..., None]
    rgb[agua] = (46, 121, 184)
    Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).save(OUT / "relevo.webp", "WEBP", quality=74, method=6)

    cg = g.contourpy.contour_generator(z=ndimage.gaussian_filter(np.where(agua, 0, dem), 2.5))
    curvas = [{"m": lv % 100 == 0, "c": linha([to_ll(c + .5, r + .5) for c, r in s], .0008)}
              for lv in range(20, int(dem.max()), 20) for s in cg.lines(lv) if len(s) > 40]

    w_, s_ = g.lonlat(ext[0], ext[1]); e_, n_ = g.lonlat(ext[2], ext[3])
    dados = {"bounds": [[s_, w_], [n_, e_]], "curvas": curvas, "margens": margens, "correntes": correntes,
             "rios": [{"o": ft["properties"]["o"], "c": linha(ft["geometry"]["coordinates"])} for ft in rios["features"]]}
    (OUT / "capa.json").write_text(json.dumps(dados, separators=(",", ":")))
    print(len(rios["features"]), "rios", len(correntes), "correntes", len(curvas), "curvas")


if __name__ == "__main__":
    main()
