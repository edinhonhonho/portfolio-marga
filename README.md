# Portfólio · Marga Moraes

Site estático (HTML, CSS e JavaScript, sem etapa de build).

```bash
python -m http.server 8000
```

- Textos do atlas: `camadas.js`
- Mapas produzidos nos projetos: coloque em `mapas/` e liste no campo `imagens` da camada
- Bases dos mapas: `assets/data/`, geradas por `scripts/gerar_dados.py`
- Base da capa (Porto Alegre): `scripts/gerar_capa.py`

Fontes das bases: AWS Terrain Tiles (SRTM e outros), ESA WorldCover 2021 (© ESA, CC BY 4.0),
malha municipal do IBGE via tbrugz/geodata-br. Leaflet em `vendor/` (BSD-2).
