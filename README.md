# Portfólio · Marga Moraes

Site estático (HTML, CSS e JavaScript, sem etapa de build).

```bash
python -m http.server 8000
```

- Textos do atlas: `camadas.js`
- Os mapas entregues nos projetos são de propriedade da empresa e não entram no site
- Bases dos mapas: `assets/data/`, geradas por `scripts/gerar_dados.py`
- Camadas calculadas do atlas (APPs, erosão potencial, chuva, municípios): `scripts/camadas_calculadas.py`, só com dados abertos
- Base da capa (Porto Alegre): `scripts/gerar_capa.py`

Fontes das bases: AWS Terrain Tiles (SRTM e outros), ESA WorldCover 2021 (© ESA, CC BY 4.0),
malha municipal do IBGE via tbrugz/geodata-br. Leaflet em `vendor/` (BSD-2).
