// Ferramentas: liga cada linha às camadas do atlas. Contato: mapa de localização.
(function () {
  for (const row of document.querySelectorAll('.attr tbody tr')) {
    const cell = row.lastElementChild;
    for (const c of window.CAMADAS.filter(c => c.ferramentas.includes(row.dataset.tool)).slice(0, 4)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = c.titulo;
      b.addEventListener('click', () => {
        window.abrirCamada(c.id);
        document.getElementById('atlas').scrollIntoView();
      });
      cell.append(b);
    }
  }

  const svg = document.getElementById('locator');
  fetch('assets/data/rs/contorno.json').then(r => r.json()).then(aneis => {
    const k = Math.cos((30 * Math.PI) / 180);
    const xy = ([lon, lat]) => `${(lon * k).toFixed(3)} ${(-lat).toFixed(3)}`;
    const d = aneis.map(l => 'M' + l.map(xy).join('L') + 'Z').join('');
    const [px, py] = xy([-51.22, -30.03]).split(' ');
    svg.setAttribute('viewBox', `${-57.75 * k} 26.9 ${8.2 * k} 7`);
    svg.innerHTML = `<path d="${d}" fill="rgba(125,220,134,.08)" stroke="#7ddc86" stroke-width="0.022" stroke-linejoin="round"/>
      <circle cx="${px}" cy="${py}" r="0.12" fill="#7ddc86" stroke="#fff" stroke-width="0.045"/>`;
  });
})();
