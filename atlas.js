// Atlas interativo: categoria, produto, camadas calculadas no mapa e ficha do projeto.
(function () {
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const $ = id => document.getElementById(id);
  const narrow = () => window.innerWidth < 640;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = v => v.toLocaleString('pt-BR');

  const map = L.map('map', { zoomSnap: 0.25, zoomDelta: 0.5, scrollWheelZoom: false, preferCanvas: true });
  map.attributionControl.setPrefix(false);
  map.attributionControl.addAttribution('ESA WorldCover 2021 (CC BY 4.0) · SRTM/Terrain Tiles · IBGE · ANA');
  L.control.scale({ imperial: false }).addTo(map);
  map.createPane('base').style.zIndex = 200;
  map.createPane('tema').style.zIndex = 250;
  map.on('click', () => map.scrollWheelZoom.enable());
  map.on('mouseout', () => map.scrollWheelZoom.disable());

  const cache = new Map();
  const getJSON = url => {
    if (!cache.has(url)) cache.set(url, fetch(url).then(r => (r.ok ? r.json() : null)).catch(() => null));
    return cache.get(url);
  };
  const path = (area, file) => `assets/data/${area}/${file}`;
  const COM_BACIA = ['macae', 'uvas', 'joinville'];
  const COM_CALC = [...COM_BACIA, 'litoral', 'viana'];

  let grupo, current, data, tema, passo = 0, token = 0, timer = null;
  let temaLayer, baseLayer, vectorLayers = {};
  const active = new Set();

  const etiqueta = (onde, texto, classe) => L.marker(onde, { interactive: false, keyboard: false, icon: L.divIcon({ className: classe, html: esc(texto), iconSize: null }) });

  function vector(key, gj, area) {
    if (key === 'postos') {
      return L.layerGroup(gj.map(([lat, lon, nome]) => L.circleMarker([lat, lon], { radius: 4.5, color: '#fff', weight: 2, fillColor: '#14201a', fillOpacity: 1 }).bindTooltip(nome)));
    }
    if (key === 'drenagem') {
      return L.geoJSON(gj, { interactive: false, style: f => ({ color: '#0d62ab', weight: 0.1 + f.properties.o * (narrow() ? 0.25 : 0.4), opacity: 0.8 }) });
    }
    if (key === 'curvas') {
      return L.geoJSON(gj, { interactive: false, style: f => ({ color: '#8a6f52', weight: f.properties.m ? 0.8 : 0.3, opacity: 0.6 }) });
    }
    if (key === 'bacia') {
      return L.layerGroup([
        L.geoJSON(gj, { interactive: false, style: { color: '#fff', weight: 6, fill: false } }),
        L.geoJSON(gj, { interactive: false, style: { color: '#04540a', weight: 2.5, fill: false } }),
      ]);
    }
    const group = L.layerGroup([L.geoJSON(gj, { interactive: false, style: { color: '#39433c', weight: area === 'rs' ? 0.5 : 1.1, dashArray: area === 'rs' ? null : '5 4', fill: false } })]);
    for (const f of gj.features) {
      const destaque = (current.destaque || []).includes(f.properties.nome);
      if (area === 'rs' || tema === 'muni' || !(destaque || (f.properties.grande && !narrow()))) continue;
      group.addLayer(etiqueta(f.properties.rotulo, f.properties.nome, destaque ? 'mun-label hi' : 'mun-label'));
    }
    return group;
  }

  // Ordem de desenho fixa, qualquer que seja a ordem dos cliques
  function drawVectors() {
    for (const l of Object.values(vectorLayers)) map.removeLayer(l);
    vectorLayers = {};
    for (const key of ['municipios', 'curvas', 'drenagem', 'bacia', 'postos']) {
      if (!active.has(key) || !data.vetores[key]) continue;
      vectorLayers[key] = vector(key, data.vetores[key], current.area).addTo(map);
    }
  }

  // camada calculada do arquivo calc.json ou, nas áreas sem cálculo, uma das bases gerais
  function camada(k) {
    if (data.calc && data.calc.camadas[k]) return data.calc.camadas[k];
    const m = data.meta;
    return {
      uso: { nome: 'Uso e cobertura do solo', base: 'uso', legenda: m.uso.map(u => [u.cor, u.nome, u.pct]), como: 'ESA WorldCover 2021, pixel de 10 m.' },
      declividade: { nome: 'Declividade', base: 'declividade', legenda: [['#f5f3e0', '0 a 3%'], ['#cde0a0', '3 a 8%'], ['#f0d66c', '8 a 20%'], ['#e59442', '20 a 45%'], ['#bc4832', '45 a 75%'], ['#70222d', 'acima de 75%']], como: 'Inclinação calculada no modelo digital de terreno.' },
      relevo: { nome: 'Hipsometria', base: 'relevo', rampa: ['#2f7d4a', '#7fae57', '#d9d27a', '#d99f52', '#a4673f', '#8c7466', '#f1ece4'], extremos: [`${num(m.hyps[0])} m`, `${num(m.hyps[1])} m`], como: 'Altitude do modelo digital de terreno (SRTM).' },
      sombra: { nome: 'Relevo sombreado', base: 'sombra', como: 'Sombreamento do modelo digital de terreno (SRTM).' },
    }[k];
  }

  function parar() {
    clearInterval(timer);
    timer = null;
  }

  function desenha() {
    const vis = tema === 'banco' || tema === 'fluxo';
    document.querySelector('.board').classList.toggle('sem-mapa', tema === 'fluxo');
    achado();
    $('sheet').hidden = !vis;
    $('vectors').hidden = vis;
    if (temaLayer) { map.removeLayer(temaLayer); temaLayer = null; }
    for (const b of $('temas').children) b.setAttribute('aria-checked', b.dataset.k === tema);
    if (tema === 'fluxo') {
      $('passos').hidden = true;
      $('legend').innerHTML = '';
      $('como').textContent = '';
      $('sheet').innerHTML = `<ol class="fluxo">${current.fluxo.map(([t, d]) => `<li><b>${esc(t)}</b><span>${esc(d)}</span></li>`).join('')}</ol>
        <p class="aviso">Os dados das comunidades são do projeto e não são publicados aqui.</p>`;
      return;
    }
    if (vis) {
      const tabela = (n, tipo) => `<li><i class="${tipo}"></i>${esc(n)}</li>`;
      $('sheet').innerHTML = `<div class="db"><p><i class="vetor"></i>vetor <i class="raster"></i>raster</p><div>${current.banco.map(([nome, vet, ras]) =>
        `<section><h4>${esc(nome)}<small>${vet.length + ras.length}</small></h4><ul>${vet.map(n => tabela(n, 'vetor')).join('')}${ras.map(n => tabela(n, 'raster')).join('')}</ul></section>`).join('')}</div></div>`;
      $('sheet').scrollTop = 0;
      $('passos').hidden = true;
      $('legend').innerHTML = '';
      $('como').textContent = 'Nomes das camadas organizadas no banco de dados do projeto.';
      return;
    }
    const t = camada(tema), p = t.passos && t.passos[passo], b = data.meta.bounds;
    if (p) temaLayer = L.imageOverlay(path(current.area, p.img), data.calc.bounds, { pane: 'tema', alt: '', opacity: 0.92 });
    else if (t.img) temaLayer = L.imageOverlay(path(current.area, t.img), data.calc.bounds, { pane: 'tema', alt: '', opacity: 0.92 });
    else if (t.base && t.base !== 'sombra') temaLayer = L.imageOverlay(path(current.area, `${t.base}.webp`), b, { pane: 'tema', alt: '', opacity: 0.85 });
    else if (t.geo) {
      temaLayer = L.layerGroup([L.geoJSON(t.geo, { interactive: false, style: f => ({ color: '#fff', weight: 1.5, fillColor: f.properties.cor, fillOpacity: 0.88 }) })]);
      if (!narrow()) for (const f of t.geo.features.filter(f => f.properties.pct >= 2)) temaLayer.addLayer(etiqueta(f.properties.rotulo, f.properties.nome, 'mun-label'));
    } else if (t.pontos) {
      temaLayer = L.layerGroup(t.pontos.map(([lat, lon, nome]) => L.circleMarker([lat, lon], { radius: 5, color: '#fff', weight: 2, fillColor: '#14201a', fillOpacity: 1 }).bindTooltip(nome)));
    }
    if (temaLayer) temaLayer.addTo(map);

    $('passos').hidden = !p;
    if (p) {
      const max = Math.max(...t.passos.map(x => x.valor));
      $('passos').innerHTML = `<div class="meses n${t.passos.length}">${t.passos.map((x, i) =>
        `<button type="button" data-i="${i}" aria-pressed="${i === passo}"><i style="height:${Math.max(2, Math.round((x.valor / max) * 22))}px"></i>${x.rotulo}</button>`).join('')}</div>
        <p><b>${esc(p.rotulo)}</b> · ${num(p.valor)} ${esc(t.unidade)}${p.nota ? `<br>${esc(p.nota)}` : ''}</p>
        ${t.passos.length > 6 ? `<button type="button" class="play">${timer ? 'Parar' : 'Animar os meses'}</button>` : ''}`;
    }
    const linha = ([cor, nome, pct]) => `<span class="key"><span class="sw" style="background:${cor}"></span>${esc(nome)}${pct === undefined ? '' : `<em>${num(pct)}%</em>`}</span>`;
    $('legend').innerHTML = t.rampa
      ? `<span class="ramp" style="background:linear-gradient(90deg, ${t.rampa.join(', ')})"></span><span class="ends"><em>${t.extremos[0]}</em><em>${t.extremos[1]}</em></span>`
      : (t.legenda || []).filter(l => l[2] === undefined || l[2] > 0).map(linha).join('');
    $('como').textContent = t.como;
  }

  // o número que resume a camada na tela
  function achado() {
    const el = $('achado');
    el.hidden = true;
    if (tema === 'banco' || tema === 'fluxo') return;
    const t = camada(tema), virg = v => num(v) + '%';
    const soma = (i, j) => Math.round(t.legenda.slice(i, j).reduce((s, l) => s + l[2], 0) * 10) / 10;
    let a = t.achado;
    if (tema === 'app_uso') a = [virg(t.legenda[1][2]), 'das APPs estão sob campo, pastagem, lavoura ou construção'];
    if (tema === 'app') a = [virg(soma(0)), 'da bacia cai em APP de margem, nascente, represa ou encosta'];
    if (tema === 'erosao') { const p = t.passos[passo]; a = [p.nota.split(' ')[0], `da bacia em potencial alto ou muito alto ${passo ? 'em ' + p.rotulo.toLowerCase() : 'na média do ano'}`]; }
    if (tema === 'chuva') { const p = t.passos[passo]; a = [`${num(p.valor)} mm`, `por mês na média da região, ${passo ? 'no período: ' + p.rotulo.toLowerCase() : 'ao longo do ano'}`]; }
    if (tema === 'decl') a = [virg(soma(3)), 'da área tem declividade acima de 20%'];
    if (tema === 'hips') a = [`${t.extremos[0]} a ${t.extremos[1]}`, 'de desnível dentro da área'];
    if (tema === 'uso') a = [virg(t.legenda[0][2]), `em ${t.legenda[0][1].toLowerCase()}`];
    if (tema === 'muni') a = [virg(t.legenda[0][2]), `da área está em ${t.legenda[0][1]}`];
    if (!a) return;
    el.innerHTML = `<b>${esc(a[0])}</b><span>${esc(a[1])}</span>`;
    el.hidden = false;
  }

  function painel() {
    const c = current;
    const itens = c.temas.map(k => [k, camada(k).nome]);
    if (c.banco) itens.push(['banco', 'Organização do banco de dados']);
    if (c.fluxo) itens.push(['fluxo', 'Etapas do diagnóstico']);
    $('temas').innerHTML = itens.map(([k, n]) => `<button type="button" role="radio" data-k="${k}" aria-checked="false">${esc(n)}</button>`).join('');
    const m = data.meta;
    const nomes = { bacia: c.area === 'macae' ? 'Limite da RH VIII' : c.area === 'joinville' ? 'Bacias do Cubatão e do Piraí' : 'Limite da bacia', drenagem: 'Drenagem', municipios: 'Divisas municipais', curvas: `Curvas de ${m.curva} m`, postos: 'Postos pluviométricos' };
    $('vectors').innerHTML = '<span>Sobrepor</span>' + Object.keys(nomes).filter(k => data.vetores[k]).map(k =>
      `<label><input type="checkbox" value="${k}"${active.has(k) ? ' checked' : ''}>${nomes[k]}</label>`).join('');
  }

  function info() {
    const c = current;
    $('info').innerHTML = `
      <header><p class="kind">${esc(c.periodo)}</p><h3>${esc(c.titulo)}</h3><p class="project">${esc(c.projeto)}</p>
        <ul class="chips">${c.ferramentas.map(f => `<li>${esc(f)}</li>`).join('')}</ul></header>
      <div class="cols">
        <div><h4>O que é</h4><p>${esc(c.oque)}</p></div>
        <div><h4>O que foi feito</h4><p>${esc(c.feito)}</p></div>
        <div><h4>Como foi feito</h4><ol>${c.como.map(s => `<li>${esc(s)}</li>`).join('')}</ol></div>
      </div>
      ${c.nota ? `<p class="note">${esc(c.nota)}</p>` : ''}`;
  }

  async function select(id, animate) {
    const c = CAMADAS.find(x => x.id === id);
    if (!c) return;
    const mine = ++token;
    mark(c);
    const keys = ['drenagem', 'curvas', 'municipios', 'bacia'];
    const [meta, calc, ...gjs] = await Promise.all([getJSON(path(c.area, 'meta.json')), COM_CALC.includes(c.area) ? getJSON(path(c.area, 'calc.json')) : null,
      ...keys.map(k => (k === 'bacia' && !COM_BACIA.includes(c.area) ? null : getJSON(path(c.area, `${k}.json`))))]);
    if (mine !== token) return;
    if (!meta) {
      $('info').innerHTML = '<p>Não foi possível carregar este produto. Abra o site por um servidor local ou publicado, não direto do arquivo.</p>';
      return;
    }
    parar();
    const sameArea = current && current.area === c.area;
    current = c;
    data = { meta, calc, vetores: Object.fromEntries(keys.map((k, i) => [k, gjs[i]])) };
    data.vetores.postos = calc && calc.camadas.postos && c.id === 'macae-clima' ? calc.camadas.postos.pontos : null;
    tema = c.temas[0] || (c.fluxo ? 'fluxo' : 'banco');
    passo = 0;
    active.clear();
    c.vetores.forEach(k => active.add(k));

    if (baseLayer) map.removeLayer(baseLayer);
    baseLayer = L.imageOverlay(path(c.area, 'sombra.webp'), meta.bounds, { pane: 'base', alt: '' }).addTo(map);
    map.setMinZoom(0);
    const bacia = data.vetores.bacia;
    const viana = c.area === 'viana' ? [[-29.66, -55.72], [-29.34, -55.26]] : null;
    const alvo = bacia ? L.geoJSON(bacia).getBounds() : L.latLngBounds(c.foco || viana || meta.bounds);
    const zoom = map.getBoundsZoom(alvo, false, L.point(24, 24));
    if (animate && !calm && sameArea) map.flyTo(alvo.getCenter(), zoom, { duration: 0.8 });
    else map.setView(alvo.getCenter(), zoom, { animate: false });
    map.setMinZoom(zoom - 1.5);

    painel();
    desenha();
    drawVectors();
    info();
  }

  // mostra os produtos da categoria e marca o escolhido
  function mark(c) {
    if (c.grupo !== grupo) {
      grupo = c.grupo;
      $('layers').innerHTML = CAMADAS.filter(x => x.grupo === grupo).map(x =>
        `<button type="button" role="option" data-id="${x.id}"><b>${esc(x.titulo)}</b><span>${esc(x.mostra)}</span></button>`).join('');
      for (const b of $('filters').children) b.setAttribute('aria-pressed', b.dataset.g === grupo);
    }
    for (const b of $('layers').children) {
      b.setAttribute('aria-selected', b.dataset.id === c.id);
      if (b.dataset.id === c.id) $('layers').scrollLeft = b.offsetLeft - $('layers').offsetLeft;
    }
  }

  $('filters').innerHTML = GRUPOS.map(g =>
    `<button type="button" data-g="${g.id}" aria-pressed="false">${g.nome}<sup>${CAMADAS.filter(c => c.grupo === g.id).length}</sup></button>`).join('');

  $('filters').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b && b.dataset.g !== grupo) select(CAMADAS.find(c => c.grupo === b.dataset.g).id, true);
  });
  $('layers').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b) select(b.dataset.id, true);
  });
  $('temas').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    parar();
    tema = b.dataset.k;
    passo = 0;
    desenha();
    drawVectors();
  });
  $('passos').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.classList.contains('play')) {
      if (timer) parar();
      else timer = setInterval(() => { passo = (passo % 12) + 1; desenha(); }, 900);
    } else {
      parar();
      passo = Number(b.dataset.i);
    }
    desenha();
  });
  $('vectors').addEventListener('change', e => {
    e.target.checked ? active.add(e.target.value) : active.delete(e.target.value);
    drawVectors();
  });
  window.abrirCamada = id => select(id, true);
  map.setView([-22.3, -42.1], 9);
  select(CAMADAS[0].id, false);
})();
