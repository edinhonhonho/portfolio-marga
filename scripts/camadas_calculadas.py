"""Calcula as camadas exibidas no atlas (APPs, erosão potencial, chuva, municípios...).

Tudo sai de dados abertos: nada aqui usa arquivos dos projetos. Rodar depois de gerar_dados.py.
Chuva: postos pluviométricos da ANA publicados no GHCN-Daily (NOAA).

Uso: python scripts/camadas_calculadas.py <pasta_de_cache>
"""
import csv, json, math
from collections import defaultdict

import numpy as np
from PIL import Image
from scipy import ndimage
from rasterio.features import rasterize
from rasterio.transform import from_bounds
from shapely.geometry import shape, mapping, Point, LineString
from shapely.ops import unary_union, transform as reproj
from shapely.validation import make_valid

from gerar_dados import (AREAS, UF, LC, OUT, ROOT, CACHE, fetch, merc, lonlat, dem_mosaic, landcover, flow, upstream, ramp, shade)

PROJETOS = ["uvas", "macae", "joinville"]
MESES = "Jan Fev Mar Abr Mai Jun Jul Ago Set Out Nov Dez".split()
GHCN = "https://noaa-ghcn-pds.s3.amazonaws.com/"
rgb = lambda h: [int(h[k:k + 2], 16) for k in (1, 3, 5)]


def estacoes(bbox, folga=0.3):
    """Postos com pelo menos 10 anos de cada mês e suas médias mensais (mm)."""
    w, s, e, n = bbox
    out = []
    for l in fetch(GHCN + "ghcnd-stations.txt", "ghcnd-stations.txt").read_text().splitlines():
        i, lat, lon = l[:11], float(l[12:20]), float(l[21:30])
        if not (i.startswith("BR") and s - folga < lat < n + folga and w - folga < lon < e + folga):
            continue
        try:
            f = fetch(f"{GHCN}csv/by_station/{i}.csv", f"ghcn_{i}.csv")
        except Exception:
            continue
        mes = defaultdict(list)
        for row in csv.reader(f.open()):
            if len(row) > 5 and row[2] == "PRCP" and not row[5]:
                mes[row[1][:6]].append(int(row[3]) / 10)
        por_mes = defaultdict(list)
        for ym, v in mes.items():
            if len(v) >= 27:
                por_mes[int(ym[4:])].append(sum(v))
        if all(len(por_mes[m]) >= 10 for m in range(1, 13)):
            anos = sorted(int(ym[:4]) for ym, v in mes.items() if len(v) >= 27)
            out.append({"nome": l[41:71].strip().title(), "lat": lat, "lon": lon, "de": anos[0], "ate": anos[-1],
                        "mm": [float(np.mean(por_mes[m])) for m in range(1, 13)]})
    return out


class Area:
    def __init__(self, nome):
        bbox, z, _ = AREAS[nome]
        self.nome, self.bbox, self.dir = nome, bbox, OUT / nome
        dem, ext, res = dem_mosaic(bbox, z)
        lc = landcover(ext, dem.shape)
        mar = (dem <= 0) & np.isin(lc, [0, 80])
        dem = np.where(mar, 0, np.maximum(dem, 0.1))
        lat = (lonlat(ext[0], ext[1])[1] + lonlat(ext[2], ext[3])[1]) / 2
        self.ground = res * math.cos(math.radians(lat))
        self.smooth = ndimage.gaussian_filter(dem, 1.0)
        self.down, self.acc, self.order = flow(self.smooth)
        gj = json.loads((self.dir / "bacia.json").read_text(encoding="utf-8"))
        geoms = [shape(f["geometry"]) for f in gj.get("features", [gj])]
        self.bacia = unary_union(geoms)
        tr = from_bounds(*ext, dem.shape[1], dem.shape[0])
        dentro = rasterize([mapping(reproj(lambda x, y: (np.radians(x) * 6378137.0, np.log(np.tan(np.pi / 4 + np.radians(y) / 2)) * 6378137.0), self.bacia))],
                           out_shape=dem.shape, transform=tr).astype(bool)
        r, c = np.nonzero(dentro)
        r0, r1, c0, c1 = max(0, r.min() - 6), min(dem.shape[0], r.max() + 7), max(0, c.min() - 6), min(dem.shape[1], c.max() + 7)
        self.corte = (slice(r0, r1), slice(c0, c1))
        self.ext = (ext[0] + c0 * res, ext[3] - r1 * res, ext[0] + c1 * res, ext[3] - r0 * res)
        self.res, self.full_ext = res, ext
        w_, s_ = lonlat(self.ext[0], self.ext[1]); e_, n_ = lonlat(self.ext[2], self.ext[3])
        self.bounds = [[s_, w_], [n_, e_]]
        self.dem, self.lc, self.dentro = dem[self.corte], lc[self.corte], dentro[self.corte]
        self.hs = shade(dem, res, lat, 2.2)[self.corte]
        gy, gx = np.gradient(self.smooth, self.ground)
        self.slope = np.hypot(gx, gy)[self.corte]  # m/m
        self.cell_km2 = self.ground ** 2 / 1e6
        self.camadas = {}
        (self.dir / "calc").mkdir(exist_ok=True)

    def salva(self, nome, cor, alfa, sombra=True):
        """cor (h, w, 3) e alfa (h, w) viram um PNG transparente fora da bacia."""
        hs = self.hs
        if cor.shape[:2] != hs.shape:
            hs = ndimage.zoom(hs, cor.shape[0] / hs.shape[0], order=1)
        if sombra:
            cor = cor * (0.62 + 0.5 * hs)[..., None]
        a = np.dstack([np.clip(cor, 0, 255), alfa]).astype(np.uint8)
        Image.fromarray(a, "RGBA").save(self.dir / "calc" / f"{nome}.webp", "WEBP", quality=82, method=5)
        return f"calc/{nome}.webp"

    def classes(self, nome, idx, cores, mask=None, sombra=True):
        mask = self.dentro if mask is None else mask
        return self.salva(nome, np.array([rgb(c) for c in cores], float)[idx], np.where(mask, 255, 0), sombra)

    def pct(self, mask):
        return round(float((mask & self.dentro).sum()) / self.dentro.sum() * 100, 1)

    def terreno(self):
        v = self.dem[self.dentro]
        lo, hi = np.percentile(v, [1, 99])
        paradas = [(0, "#2f7d4a"), (.2, "#7fae57"), (.4, "#d9d27a"), (.6, "#d99f52"), (.8, "#a4673f"), (1, "#e9dfd4")]
        self.camadas["hips"] = {"nome": "Hipsometria", "img": self.salva("hips", ramp(np.clip((self.dem - lo) / max(1, hi - lo), 0, 1), paradas), np.where(self.dentro, 255, 0)),
                                "rampa": [c for _, c in paradas], "extremos": [f"{int(lo)} m", f"{int(hi)} m"],
                                "como": "Altitude do modelo digital de terreno (SRTM), recortada pela bacia."}
        cl = np.digitize(self.slope * 100, [3, 8, 20, 45, 75])
        cores = ["#f5f3e0", "#cde0a0", "#f0d66c", "#e59442", "#bc4832", "#70222d"]
        nomes = ["Plano (0 a 3%)", "Suave ondulado (3 a 8%)", "Ondulado (8 a 20%)", "Forte ondulado (20 a 45%)", "Montanhoso (45 a 75%)", "Escarpado (acima de 75%)"]
        self.camadas["decl"] = {"nome": "Declividade", "img": self.classes("decl", cl, cores),
                                "legenda": [[c, n, self.pct(cl == i)] for i, (c, n) in enumerate(zip(cores, nomes))],
                                "como": "Inclinação do terreno calculada no modelo digital, nas classes da Embrapa."}
        usados = [(k, n, c) for k, (n, c) in LC.items() if self.pct(self.lc == k) >= 0.5]
        cor = np.full(self.lc.shape + (3,), 225.0)
        for k, _, c in [(k, n, c) for k, (n, c) in LC.items()]:
            cor[self.lc == k] = rgb(c)
        self.camadas["uso"] = {"nome": "Uso e cobertura do solo", "img": self.salva("uso", cor, np.where(self.dentro, 255, 0)),
                               "legenda": sorted([[c, n, self.pct(self.lc == k)] for k, n, c in usados], key=lambda x: -x[2]),
                               "como": "ESA WorldCover 2021, pixel de 10 m, recortado pela bacia."}

    def municipios(self):
        itens = []
        for uf in UF[self.nome]:
            f = fetch(f"https://raw.githubusercontent.com/tbrugz/geodata-br/master/geojson/geojs-{uf}-mun.json", f"mun_{uf}.json")
            for ft in json.loads(f.read_text(encoding="utf-8", errors="replace"))["features"]:
                g = make_valid(shape(ft["geometry"]))  # buffer(0) descartava parte de polígonos inválidos
                parte = g.intersection(self.bacia)
                share = parte.area / self.bacia.area * 100
                if share >= 1:
                    itens.append((round(share, 1), ft["properties"]["name"], parte))
        itens.sort(key=lambda x: -x[0])
        tons = ["#0b5e16", "#2f8a3a", "#63ad5f", "#9bcd8f", "#cde8c2"]
        feats = []
        for i, (share, nome, parte) in enumerate(itens):
            cor = tons[min(4, i * 5 // max(5, len(itens)))]
            p = parte.representative_point()
            feats.append({"type": "Feature", "geometry": mapping(parte.simplify(0.0008)),
                          "properties": {"nome": nome, "pct": share, "cor": cor, "rotulo": [round(p.y, 4), round(p.x, 4)]}})
        self.camadas["muni"] = {"nome": "Municípios na bacia", "geo": {"type": "FeatureCollection", "features": feats},
                                "legenda": [[f["properties"]["cor"], f["properties"]["nome"], f["properties"]["pct"]] for f in feats],
                                "como": "Interseção da bacia com a malha municipal do IBGE: parte da bacia que cabe a cada município."}

    def construida(self):
        m = (self.lc == 50) & self.dentro
        gordo = ndimage.binary_dilation(m, iterations=1) & self.dentro
        self.camadas["urbano"] = {"nome": "Área construída", "img": self.classes("urbano", gordo.astype(int), ["#000000", "#c8412f"], gordo, False),
                                  "legenda": [["#c8412f", "Área construída", self.pct(m)]],
                                  "como": "Classe de área construída do ESA WorldCover 2021."}

    def apps(self):
        """APPs da Lei 12.651 que dá para derivar do terreno, numa grade 3 vezes mais fina."""
        k = 3
        h, w = self.dem.shape
        tr = from_bounds(*self.ext, w * k, h * k)
        px = self.ground / k
        full_w = self.smooth.shape[1]
        thr = int(0.6 / self.cell_km2)
        canal = (self.acc.ravel() >= thr)
        xy = lambda i: (self.full_ext[0] + (i % full_w + .5) * self.res, self.full_ext[3] - (i // full_w + .5) * self.res)
        recebe = np.zeros(canal.size, bool)
        linhas = []
        for i in np.flatnonzero(canal):
            d = self.down[i]
            if d >= 0 and canal[d]:
                recebe[d] = True
                linhas.append({"type": "LineString", "coordinates": [xy(i), xy(d)]})
        nasc = [i for i in np.flatnonzero(canal) if not recebe[i]]
        linha = rasterize(linhas, out_shape=(h * k, w * k), transform=tr).astype(bool)
        pontos = rasterize([{"type": "Point", "coordinates": xy(i)} for i in nasc], out_shape=(h * k, w * k), transform=tr).astype(bool)
        dentro = np.repeat(np.repeat(self.dentro, k, 0), k, 1)
        agua = np.repeat(np.repeat(self.lc == 80, k, 0), k, 1)
        lab, n = ndimage.label((self.lc == 80) & self.dentro)
        represa = lab == 1 + np.argmax(ndimage.sum(np.ones_like(lab), lab, range(1, n + 1)))
        represa = np.repeat(np.repeat(represa, k, 0), k, 1)
        dist = lambda m: ndimage.distance_transform_edt(~m) * px
        ingreme = np.repeat(np.repeat(self.slope >= 1.0, k, 0), k, 1)
        tipos = [("Declividade acima de 45°", "#8e2f6b", ingreme),
                 ("Margem de curso d'água (30 m)", "#1f78c8", dist(linha) <= 30),
                 ("Nascente (raio de 50 m)", "#12b5a5", dist(pontos) <= 50),
                 ("Entorno da represa (100 m)", "#f08a1d", dist(represa) <= 100)]
        cls = np.zeros((h * k, w * k), np.uint8)
        for i, (_, _, m) in enumerate(tipos, 1):
            cls[m & dentro & ~agua] = i
        base = dentro.sum()
        self.camadas["app"] = {"nome": "Áreas de preservação permanente", "img": self.salva("app", np.array([[0, 0, 0]] + [rgb(c) for _, c, _ in tipos], float)[cls], np.where(cls > 0, 255, 0), False),
                               "legenda": [[c, n_, round(float((cls == i).sum()) / base * 100, 1)] for i, (n_, c, _) in enumerate(tipos, 1)],
                               "como": "Faixas da Lei 12.651/2012 sobre a drenagem derivada do relevo e o espelho d'água. Topos de morro não estão incluídos."}
        lc = np.repeat(np.repeat(self.lc, k, 0), k, 1)
        sit = np.where(np.isin(lc, [10, 20, 90, 95]), 1, 2) * (cls > 0)
        total = max(1, (cls > 0).sum())
        self.camadas["app_uso"] = {"nome": "Uso dentro das APPs", "img": self.salva("app_uso", np.array([[0, 0, 0], rgb("#1f7a34"), rgb("#e0562b")], float)[sit], np.where(sit > 0, 255, 0), False),
                                   "legenda": [["#1f7a34", "Com vegetação nativa ou plantada", round(float((sit == 1).sum()) / total * 100, 1)],
                                               ["#e0562b", "Campo, pastagem, lavoura ou construção", round(float((sit == 2).sum()) / total * 100, 1)]],
                                   "como": "Cruzamento das APPs com o uso do solo. O WorldCover não separa silvicultura de mata nativa."}

    def interpola(self, est, valores):
        """IDW das médias dos postos, numa grade grosseira reamostrada para a área."""
        h, w = self.dem.shape
        gx, gy = np.meshgrid(np.linspace(self.bounds[0][1], self.bounds[1][1], 120), np.linspace(self.bounds[1][0], self.bounds[0][0], 120))
        num = den = 0
        for e, v in zip(est, valores):
            d2 = ((gx - e["lon"]) * math.cos(math.radians(e["lat"]))) ** 2 + (gy - e["lat"]) ** 2 + 2e-3
            num, den = num + v / d2, den + 1 / d2
        return ndimage.zoom(num / den, (h / 120, w / 120), order=1)

    def chuva(self, est):
        periodos = [("Ano", range(12), 12), ("Verão", (11, 0, 1), 3), ("Outono", (2, 3, 4), 3), ("Inverno", (5, 6, 7), 3), ("Primavera", (8, 9, 10), 3)]
        grades = [self.interpola(est, [sum(e["mm"][m] for m in ms) / n for e in est]) for _, ms, n in periodos]
        todos = np.concatenate([g[self.dentro] for g in grades])
        lo, hi = float(np.percentile(todos, 1)), float(np.percentile(todos, 99))
        paradas = [(0, "#f4e7b5"), (.25, "#b9dca0"), (.5, "#62bfb4"), (.75, "#2c7fb8"), (1, "#27347e")]
        imgs = [self.salva(f"chuva{i}", ramp(np.clip((g - lo) / (hi - lo), 0, 1), paradas), np.where(self.dentro, 255, 0)) for i, g in enumerate(grades)]
        self.camadas["chuva"] = {"nome": "Chuva média mensal", "passos": [{"rotulo": p[0], "img": img, "valor": round(float(g[self.dentro].mean()))} for p, img, g in zip(periodos, imgs, grades)],
                                 "unidade": "mm por mês", "rampa": [c for _, c in paradas], "extremos": [f"{round(lo)} mm", f"{round(hi)} mm"],
                                 "como": f"Interpolação (inverso da distância) das médias de {len(est)} postos da ANA. A mesma escala vale para todos os períodos."}

    def postos(self, est):
        self.camadas["postos"] = {"nome": "Postos pluviométricos", "pontos": [[round(e["lat"], 3), round(e["lon"], 3), f"{e['nome']} · {e['de']} a {e['ate']}"] for e in est],
                                  "legenda": [["#14201a", f"Posto da ANA com ao menos 10 anos de dados ({len(est)})"]],
                                  "como": "Postos pluviométricos da ANA publicados no GHCN, na bacia e no entorno. Não inclui vazão nem qualidade da água."}

    def erosao(self, est):
        """Potencial relativo = erosividade da chuva no mês x fator topográfico (LS)."""
        acc = self.acc[self.corte]
        area = np.minimum(acc * self.ground, 300)  # área específica de contribuição (m)
        sen = np.sin(np.arctan(self.slope))
        ls = 1.4 * (area / 22.13) ** 0.4 * (sen / 0.0896) ** 1.3
        ls[self.lc == 80] = 0
        mm = np.array([[e["mm"][m] for e in est] for m in range(12)])
        anual = mm.sum(0)
        chuva = [self.interpola(est, 68.73 * (mm[m] ** 2 / anual) ** 0.841) for m in range(12)]  # Lombardi Neto e Moldenhauer
        pot = [ndimage.gaussian_filter(r * ls, 0.8) for r in chuva]
        media = sum(pot) / 12
        terra = self.dentro & (self.lc != 80)
        cortes = [float(np.percentile(np.concatenate([g[terra] for g in pot]), q)) for q in (45, 65, 80, 92)]  # sobre os 12 meses
        cores = ["#fdf6d8", "#f6d77a", "#e99a3c", "#c8502a", "#7a1f1c"]
        nomes = ["Muito baixo", "Baixo", "Médio", "Alto", "Muito alto"]
        passos = []
        for i, (rot, g, r) in enumerate(zip(["Média"] + MESES, [media] + pot, [sum(chuva) / 12] + chuva)):
            cl = np.digitize(g, cortes)
            forte = round(float(((cl >= 3) & self.dentro).sum()) / self.dentro.sum() * 100, 1)
            passos.append({"rotulo": rot, "img": self.classes(f"erosao{i}", cl, cores, self.dentro & (self.lc != 80)),
                           "valor": round(float(r[self.dentro].mean())), "nota": f"{str(forte).replace('.', ',')}% da bacia em potencial alto ou muito alto"})
        self.camadas["erosao"] = {"nome": "Erosão potencial", "passos": passos, "unidade": "erosividade da chuva (MJ·mm/ha·h)",
                                  "legenda": [[c, n] for c, n in zip(cores, nomes)],
                                  "como": "Erosividade da chuva de cada mês (postos da ANA) multiplicada pelo fator topográfico LS. Não considera o tipo de solo nem a cobertura; as classes são relativas e iguais em todos os meses."}

    def grava(self):
        (self.dir / "calc.json").write_text(json.dumps({"bounds": self.bounds, "camadas": self.camadas}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def areia(nome, faixa_km=None, municipio=None):
    """Areia exposta e área construída, numa faixa de costa ou dentro de um município."""
    bbox, z, _ = AREAS[nome]
    dem, ext, res = dem_mosaic(bbox, z)
    lc = landcover(ext, dem.shape)
    tr = from_bounds(*ext, dem.shape[1], dem.shape[0])
    proj = lambda g: reproj(lambda x, y: (np.radians(x) * 6378137.0, np.log(np.tan(np.pi / 4 + np.radians(y) / 2)) * 6378137.0), g)
    feats = []
    for uf in UF[nome]:
        f = fetch(f"https://raw.githubusercontent.com/tbrugz/geodata-br/master/geojson/geojs-{uf}-mun.json", f"mun_{uf}.json")
        feats += json.loads(f.read_text(encoding="utf-8", errors="replace"))["features"]
    nomes = municipio or ["Cidreira", "Tramandaí", "Imbé", "Osório", "Xangri-lá", "Capão da Canoa", "Terra de Areia", "Arroio do Sal"]
    zona = unary_union([make_valid(shape(f["geometry"])) for f in feats if f["properties"]["name"] in nomes])
    dentro = rasterize([mapping(proj(zona))], out_shape=dem.shape, transform=tr).astype(bool)
    if faixa_km:  # só os primeiros quilômetros a partir do mar
        mar = (dem <= 0) & np.isin(lc, [0, 80])
        lab, _ = ndimage.label(mar)
        mar = lab == np.bincount(lab[mar]).argmax()
        lat = (bbox[1] + bbox[3]) / 2
        dentro &= ndimage.distance_transform_edt(~mar) * res * math.cos(math.radians(lat)) <= faixa_km * 1000
    cls = np.where(lc == 60, 1, np.where(lc == 50, 2, 0)) * dentro
    ha = lambda k: int(round(float((cls == k).sum()) * (res * math.cos(math.radians((bbox[1] + bbox[3]) / 2))) ** 2 / 1e4, -1))
    a = np.dstack([np.array([[0, 0, 0], rgb("#d98a00"), rgb("#b4232a")], float)[cls], np.where(cls > 0, 255, 0)]).astype(np.uint8)
    d = OUT / nome
    (d / "calc").mkdir(exist_ok=True)
    Image.fromarray(a, "RGBA").save(d / "calc" / "areia.webp", "WEBP", quality=88)
    w, s = lonlat(ext[0], ext[1]); e, n = lonlat(ext[2], ext[3])
    onde = "nos 3 km junto ao mar" if faixa_km else "no município"
    camada = {"nome": "Areia exposta e área construída", "img": "calc/areia.webp",
              "legenda": [["#d98a00", "Areia e solo exposto"], ["#b4232a", "Área construída"]],
              "achado": [f"{ha(1):,}".replace(",", ".") + " ha", f"de areia ou solo exposto {onde}" + (", contra " + f"{ha(2):,}".replace(",", ".") + " ha construídos" if faixa_km else "")],
              "como": "Classes de solo exposto e área construída do ESA WorldCover 2021."}
    (d / "calc.json").write_text(json.dumps({"bounds": [[s, w], [n, e]], "camadas": {"areia": camada}}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def main():
    areia("litoral", faixa_km=3)
    areia("viana", municipio=["Manoel Viana"])
    for nome in PROJETOS:
        print(nome)
        a = Area(nome)
        a.terreno(); a.municipios(); a.construida()
        if nome != "joinville":
            est = estacoes(a.bbox)
            print("  postos", len(est))
            if nome == "uvas":
                a.apps(); a.erosao(est)
            else:
                a.chuva(est); a.postos(est)
        a.grava()


if __name__ == "__main__":
    main()
