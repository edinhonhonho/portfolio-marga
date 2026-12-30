// Ferramentas: liga cada linha às camadas do atlas. Contato: mapa de localização.
(function () {
  for (const row of document.querySelectorAll('.attr tbody tr')) {
    const cell = row.lastElementChild;
    for (const c of window.CAMADAS.filter(c => c.ferramentas.includes(row.dataset.tool)).slice(0, 4)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = c.titulo;
      b.addEventListener('click', () => {
        document.querySelector('#filters [data-g=""]').click();
        document.querySelector(`.layer[data-id="${c.id}"]`).click();
        document.getElementById('atlas').scrollIntoView();
      });
      cell.append(b);
    }
  }

  const svg = document.getElementById('locator');
  fetch('assets/data/rs/municipios.json').then(r => r.json()).then(gj => {
    const rs = gj.features; // divisas municipais do recorte
    const k = Math.cos((30 * Math.PI) / 180);
    const xy = ([lon, lat]) => `${(lon * k).toFixed(3)} ${(-lat).toFixed(3)}`;
    const lines = g => (g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []);
    const d = rs.flatMap(f => lines(f.geometry)).map(l => 'M' + l.map(xy).join('L')).join('');
    const [px, py] = xy([-51.22, -30.03]).split(' ');
    svg.setAttribute('viewBox', `${-57.75 * k} 26.9 ${8.2 * k} 7`);
    svg.innerHTML = `<path d="${d}" fill="none" stroke="#5f6b63" stroke-width="0.008"/>
      <path d="M${px} 26.9V33.9M${-57.75 * k} ${py}H${-49.55 * k}" stroke="#007d0c" stroke-width="0.012" stroke-dasharray="0.08 0.06"/>
      <circle cx="${px}" cy="${py}" r="0.13" fill="#007d0c" stroke="#fff" stroke-width="0.05"/>`;
  });
})();
