// Atlas interativo: seletor de camadas, mapa e painel explicativo.
(function () {
  const BASES = { relevo: 'Relevo', uso: 'Uso do solo', declividade: 'Declividade', sombra: 'Sombreado' };
  const VETORES = { drenagem: 'Drenagem', curvas: 'Curvas', municipios: 'Municípios', bacia: 'Bacia' };
  const SLOPE = [['0–3 %', '#f5f3e0'], ['3–8 %', '#cde0a0'], ['8–20 %', '#f0d66c'], ['20–45 %', '#e59442'], ['45–75 %', '#bc4832'], ['> 75 %', '#70222d']];
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const $ = id => document.getElementById(id);
  const narrow = () => window.innerWidth < 640;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = v => v.toLocaleString('pt-BR');

  const map = L.map('map', { zoomSnap: 0.25, zoomDelta: 0.5, scrollWheelZoom: false, preferCanvas: true, attributionControl: true });
  map.attributionControl.setPrefix(false);
  map.attributionControl.addAttribution('ESA WorldCover 2021 (CC BY 4.0) · SRTM/Terrain Tiles · IBGE');
  L.control.scale({ imperial: false }).addTo(map);
  map.createPane('base').style.zIndex = 200;
  map.createPane('compare').style.zIndex = 250;
  map.on('click', () => map.scrollWheelZoom.enable());
  map.on('mouseout', () => { map.scrollWheelZoom.disable(); $('coords').textContent = ''; });
  map.on('mousemove', e => {
    const dms = (v, p, n) => {
      const a = Math.abs(v), d = Math.floor(a), m = Math.floor((a - d) * 60), s = Math.round(((a - d) * 60 - m) * 60) % 60;
      return `${d}°${String(m).padStart(2, '0')}′${String(s).padStart(2, '0')}″ ${v >= 0 ? p : n}`;
    };
    $('coords').textContent = `${dms(e.latlng.lat, 'N', 'S')}  ${dms(e.latlng.lng, 'L', 'O')}`;
  });

  const cache = new Map();
  const getJSON = url => {
    if (!cache.has(url)) {
      cache.set(url, fetch(url).then(r => (r.ok ? r.json() : null)).catch(() => null));
    }
    return cache.get(url);
  };

  let grupo, current, data, base, compareOn = false, split = 0.5, token = 0;
  let baseLayer, topLayer, vectorLayers = {};
  const active = new Set();

  const path = (area, file) => `assets/data/${area}/${file}`;

  function vector(key, gj, area) {
    if (key === 'drenagem') {
      return L.geoJSON(gj, { interactive: false, style: f => ({ color: '#4a90c2', weight: f.properties.o * (narrow() ? 0.22 : 0.32), opacity: 0.75 }) });
    }
    if (key === 'curvas') {
      return L.geoJSON(gj, { interactive: false, style: f => ({ color: '#a58c6f', weight: f.properties.m ? 0.8 : 0.3, opacity: 0.55 }) });
    }
    if (key === 'bacia') {
      return L.layerGroup([
        L.geoJSON(gj, { interactive: false, style: { color: '#fff', weight: 5, fill: false } }),
        L.geoJSON(gj, { interactive: false, style: { color: '#007d0c', weight: 2, fill: false } }),
      ]);
    }
    const group = L.layerGroup([L.geoJSON(gj, { interactive: false, style: { color: '#8b948d', weight: area === 'rs' ? 0.4 : 0.7, dashArray: area === 'rs' ? null : '4 4', fill: false } })]);
    for (const f of gj.features) {
      const destaque = (current.destaque || []).includes(f.properties.nome);
      if (area === 'rs' || !(destaque || (f.properties.grande && !narrow()))) continue;
      group.addLayer(L.marker(f.properties.rotulo, { interactive: false, keyboard: false, icon: L.divIcon({ className: destaque ? 'mun-label hi' : 'mun-label', html: esc(f.properties.nome), iconSize: null }) }));
    }
    return group;
  }

  // Ordem de desenho fixa, qualquer que seja a ordem dos cliques
  function drawVectors() {
    for (const key of ['municipios', 'curvas', 'drenagem', 'bacia']) {
      const layer = vectorLayers[key];
      if (!layer) continue;
      map.removeLayer(layer);
      if (active.has(key)) layer.addTo(map);
    }
  }

  function setBase() {
    if (baseLayer) map.removeLayer(baseLayer);
    if (topLayer) map.removeLayer(topLayer);
    topLayer = null;
    const b = data.meta.bounds;
    baseLayer = L.imageOverlay(path(current.area, `${compareOn ? 'relevo' : base}.webp`), b, { pane: 'base', alt: '' }).addTo(map);
    if (compareOn) {
      topLayer = L.imageOverlay(path(current.area, 'uso.webp'), b, { pane: 'compare', alt: '' }).addTo(map);
      topLayer.on('load', clip);
    }
    $('swipe').hidden = $('tag-left').hidden = $('tag-right').hidden = !compareOn;
    $('tag-left').textContent = BASES.relevo;
    $('tag-right').textContent = BASES.uso;
    clip();
  }

  function clip() {
    const x = map.getSize().x * split;
    $('swipe').style.left = `${x}px`;
    const el = topLayer && topLayer.getElement();
    if (!el || !data) return;
    const left = map.latLngToContainerPoint(L.latLngBounds(data.meta.bounds).getNorthWest()).x;
    el.style.clipPath = `inset(0 0 0 ${Math.max(0, x - left)}px)`;
  }
  map.on('move zoom zoomend moveend resize viewreset', clip);

  const handle = $('swipe').firstElementChild;
  const setSplit = v => { split = Math.min(0.98, Math.max(0.02, v)); clip(); };
  handle.addEventListener('pointerdown', e => {
    handle.setPointerCapture(e.pointerId);
    const move = ev => {
      const r = map.getContainer().getBoundingClientRect();
      setSplit((ev.clientX - r.left) / r.width);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', () => handle.removeEventListener('pointermove', move), { once: true });
  });
  handle.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') setSplit(split - 0.05);
    if (e.key === 'ArrowRight') setSplit(split + 0.05);
  });

  function toolbar() {
    $('bases').innerHTML = Object.entries(BASES).map(([k, n]) =>
      `<button type="button" data-k="${k}" aria-pressed="${!compareOn && k === base}">${n}</button>`).join('');
    $('vectors').innerHTML = Object.entries(VETORES).filter(([k]) => vectorLayers[k]).map(([k, n]) =>
      `<button type="button" data-k="${k}" aria-pressed="${active.has(k)}">${n}</button>`).join('');
    $('compare').setAttribute('aria-pressed', compareOn);
  }

  function legend() {
    const m = data.meta, items = [];
    const key = (cor, nome, cls = 'sw') => `<span class="key"><span class="${cls}" style="background:${cor}"></span>${nome}</span>`;
    const show = compareOn ? ['relevo', 'uso'] : [base];
    if (show.includes('relevo')) items.push(`<span class="key"><em>${num(m.hyps[0])} m</em><span class="ramp"></span><em>${num(m.hyps[1])} m</em></span>`);
    if (show.includes('uso')) items.push(...m.uso.map(u => key(u.cor, u.nome)));
    if (show.includes('declividade')) items.push(...SLOPE.map(([n, c]) => key(c, n)));
    if (active.has('drenagem')) items.push(key('#4a90c2', `Drenagem derivada do relevo (a partir de ${num(m.limiarDrenagem)} km²)`, 'line'));
    if (active.has('curvas')) items.push(key('#a58c6f', `Curvas de ${m.curva} m`, 'line'));
    if (active.has('bacia')) items.push(key('#007d0c', `Bacia delimitada pelo relevo: ${num(m.areaBacia)} km²`, 'line'));
    if (active.has('municipios')) items.push(key('#8b948d', 'Limites municipais', 'line'));
    $('legend').innerHTML = items.join('');
  }

  function info() {
    const c = current, m = data.meta, el = $('info');
    const zona = m.areaBacia ? 'na bacia' : 'no recorte do mapa';
    const stats = c.base === 'uso'
      ? `<div class="stats"><p>Cobertura do solo ${zona} em 2021 (ESA WorldCover): ${m.uso.slice(0, 4).map(u => `${u.nome.toLowerCase()} ${num(u.pct)}%`).join(', ')}.</p>
           <div class="bar">${m.uso.map(u => `<span title="${u.nome}: ${num(u.pct)}%" style="width:${u.pct}%;background:${u.cor}"></span>`).join('')}</div></div>`
      : '';
    const shots = (c.imagens || []).map(i => `<button type="button" data-src="${esc(i.src)}" data-alt="${esc(i.legenda)}"><img loading="lazy" src="${esc(i.src.replace('mapas/', 'mapas/mini/'))}" alt="${esc(i.legenda)}"><span>${esc(i.legenda)}</span></button>`).join('');
    el.innerHTML = `
      <p class="kind">${esc(c.periodo)}</p>
      <h3>${esc(c.titulo)}</h3>
      <p class="project">${esc(c.projeto)}</p>
      <div class="cols">
        <div><h4>O que é</h4><p>${esc(c.oque)}</p></div>
        <div><h4>O que foi feito</h4><p>${esc(c.feito)}</p></div>
        <div><h4>Como foi feito</h4><ol>${c.como.map(s => `<li>${esc(s)}</li>`).join('')}</ol></div>
      </div>
      <ul class="chips">${c.ferramentas.map(f => `<li>${esc(f)}</li>`).join('')}</ul>
      ${c.nota ? `<p class="note">${esc(c.nota)}</p>` : ''}
      ${stats}`;
    el.scrollTop = 0;
    const gallery = $('gallery');
    gallery.innerHTML = shots ? `<h4>Mapas produzidos no projeto</h4><div class="shots">${shots}</div>` : '';
    // imagem ausente: tira o item e, se não sobrar nenhum, a galeria inteira
    for (const img of gallery.querySelectorAll('.shots img')) {
      img.addEventListener('error', () => {
        const box = img.closest('.shots');
        img.closest('button').remove();
        if (!box.children.length) gallery.innerHTML = '';
      });
    }
    el.classList.remove('enter');
    void el.offsetWidth;
    el.classList.add('enter');
  }

  async function select(id, animate) {
    const c = CAMADAS.find(x => x.id === id);
    if (!c) return;
    const mine = ++token;
    mark(c);
    const keys = Object.keys(VETORES);
    const [meta, ...gjs] = await Promise.all([getJSON(path(c.area, 'meta.json')),
      ...keys.map(k => (k === 'bacia' && !['macae', 'uvas'].includes(c.area) ? null : getJSON(path(c.area, `${k}.json`))))]);
    if (mine !== token) return;
    if (!meta) {
      $('info').innerHTML = '<p>Não foi possível carregar esta camada. Abra o site por um servidor local ou publicado, não direto do arquivo.</p>';
      return;
    }
    const sameArea = current && current.area === c.area;
    current = c;
    data = { meta };
    base = c.base;
    for (const l of Object.values(vectorLayers)) map.removeLayer(l);
    vectorLayers = {};
    keys.forEach((k, i) => { if (gjs[i]) vectorLayers[k] = vector(k, gjs[i], c.area); });
    active.clear();
    c.vetores.forEach(k => vectorLayers[k] && active.add(k));

    map.setMaxBounds(null);
    map.setMinZoom(0);
    const full = L.latLngBounds(meta.bounds);
    // Com bacia ou foco, enquadra o recorte de interesse; sem eles, preenche a moldura
    const target = vectorLayers.bacia ? vectorLayers.bacia.getLayers()[0].getBounds().pad(0.06) : c.foco ? L.latLngBounds(c.foco) : null;
    const zoom = target ? map.getBoundsZoom(target) : map.getBoundsZoom(full, c.area !== 'rs');
    const center = (target || full).getCenter();
    if (animate && !calm && sameArea) map.flyTo(center, zoom, { duration: 0.8 });
    else map.setView(center, zoom, { animate: false });
    map.setMaxBounds(full.pad(0.25));
    map.setMinZoom(map.getBoundsZoom(full) - 0.25);

    setBase();
    drawVectors();
    toolbar();
    legend();
    info();
  }

  // mostra as camadas do tema e marca a escolhida
  function mark(c) {
    if (c.grupo !== grupo) {
      grupo = c.grupo;
      $('layers').innerHTML = CAMADAS.filter(x => x.grupo === grupo).map(x =>
        `<button type="button" role="option" class="layer" data-id="${x.id}">
           <img loading="lazy" src="${path(x.area, `mini_${x.base}.webp`)}" alt=""><b>${esc(x.titulo)}</b></button>`).join('');
      $('layers').scrollLeft = 0;
      for (const b of $('filters').children) b.setAttribute('aria-pressed', b.dataset.g === grupo);
    }
    for (const b of $('layers').children) b.setAttribute('aria-selected', b.dataset.id === c.id);
  }

  $('filters').innerHTML = GRUPOS.map(g =>
    `<button type="button" data-g="${g.id}" aria-pressed="false">${g.nome}<sup>${CAMADAS.filter(c => c.grupo === g.id).length}</sup></button>`).join('');

  $('filters').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b && b.dataset.g !== grupo) select(CAMADAS.find(c => c.grupo === b.dataset.g).id, true);
  });
  $('layers').addEventListener('click', e => {
    const b = e.target.closest('.layer');
    if (b) select(b.dataset.id, true);
  });
  $('bases').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    compareOn = false;
    base = b.dataset.k;
    setBase(); toolbar(); legend();
  });
  $('vectors').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    active.has(b.dataset.k) ? active.delete(b.dataset.k) : active.add(b.dataset.k);
    drawVectors(); toolbar(); legend();
  });
  $('compare').addEventListener('click', () => {
    compareOn = !compareOn;
    setBase(); toolbar(); legend();
  });
  $('gallery').addEventListener('click', e => {
    const b = e.target.closest('.shots button');
    if (!b) return;
    const img = $('modal').querySelector('img');
    img.src = b.dataset.src;
    img.alt = b.dataset.alt;
    $('modal').showModal();
  });
  $('modal').addEventListener('click', e => { if (e.target === $('modal')) $('modal').close(); });

  window.abrirCamada = id => select(id, true);
  map.setView([-22.3, -42.1], 9);
  select(CAMADAS[0].id, false);
})();
