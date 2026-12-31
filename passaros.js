// Gaivotas pairando no céu da trajetória, sempre no mesmo lugar.
// Cada uma alterna séries de batidas de asa com planeios, em ritmo próprio.
(function () {
  const secao = document.getElementById('trajetoria');
  if (!secao) return;
  const NS = 'http://www.w3.org/2000/svg';
  const calmo = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sorte = (a, b) => a + Math.random() * (b - a);
  const ceu = document.createElementNS(NS, 'svg');
  ceu.setAttribute('class', 'birds');
  ceu.setAttribute('aria-hidden', 'true');
  secao.append(ceu);

  // posição: fração da largura, altura em px a partir do topo da seção, envergadura em px
  const LARGO = [[0.45, 118, 58], [0.53, 84, 40], [0.585, 140, 30], [0.83, 92, 48], [0.89, 134, 32]];
  const ESTREITO = [[0.66, 104, 40], [0.8, 80, 28], [0.87, 134, 24]];
  let aves = [], quadro = null, antes = 0;

  function montar() {
    ceu.replaceChildren();
    aves = (window.innerWidth > 900 ? LARGO : ESTREITO).map(([fx, y, env]) => {
      const g = document.createElementNS(NS, 'g'), corpo = document.createElementNS(NS, 'path');
      corpo.setAttribute('fill', '#17301f');
      g.append(corpo);
      ceu.append(g);
      return { g, corpo, x: fx * secao.clientWidth, y, k: env / 100, fase: sorte(0, 6), bate: 0, alvo: Math.random() < 0.5 ? 1 : 0, ate: sorte(0.5, 2.5), ritmo: sorte(7.5, 9.5), t: sorte(0, 20) };
    });
    aves.forEach(a => pinta(a));
  }

  // duas juntas por asa (ombro e punho); a ponta acompanha o ombro com atraso
  function pinta(a) {
    const f = a.bate, s = Math.sin(a.fase);
    const ombro = 0.2 * (1 - f) + (0.1 + 0.55 * s) * f;
    const ponta = -0.14 * (1 - f) + (-0.05 + 0.7 * Math.sin(a.fase - 1)) * f;
    const cx = 22 * Math.cos(ombro), cy = -22 * Math.sin(ombro);
    const px = cx + 28 * Math.cos(ponta), py = cy - 28 * Math.sin(ponta);
    const asa = l => `M0 -2.5Q${l * cx * 0.55} ${cy - 5} ${l * cx} ${cy - 3.2}Q${l * (cx + px) * 0.52} ${(cy + py) / 2 - 2.6} ${l * px} ${py}` +
      `Q${l * (cx + px) * 0.48} ${(cy + py) / 2 + 2.4} ${l * cx} ${cy + 2.6}Q${l * cx * 0.45} ${cy * 0.5 + 4.5} 0 3Z`;
    a.corpo.setAttribute('d', asa(1) + asa(-1) + 'M-3.4 0a3.4 4.6 0 1 0 6.8 0a3.4 4.6 0 1 0 -6.8 0');
    const x = a.x + Math.sin(a.t * 0.37) * 7 + Math.sin(a.t * 0.91) * 3;
    const y = a.y + Math.sin(a.t * 0.53) * 6 - s * f * 2.4;
    a.g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(Math.sin(a.t * 0.41) * 7).toFixed(1)}) scale(${a.k})`);
  }

  function passo(agora) {
    const dt = Math.min(0.05, (agora - antes) / 1000 || 0);
    antes = agora;
    for (const a of aves) {
      a.t += dt;
      a.ate -= dt;
      if (a.ate <= 0) {
        a.alvo = a.alvo ? 0 : 1;
        a.ate = a.alvo ? sorte(0.8, 1.8) : sorte(1.4, 4);
      }
      a.bate += (a.alvo - a.bate) * Math.min(1, dt * 4);
      a.fase += dt * a.ritmo * (0.35 + 0.65 * a.bate);
      pinta(a);
    }
    quadro = requestAnimationFrame(passo);
  }

  montar();
  let largura = window.innerWidth;
  window.addEventListener('resize', () => { if (window.innerWidth !== largura) { largura = window.innerWidth; montar(); } });
  if (calmo) return;
  new IntersectionObserver(([en]) => {
    cancelAnimationFrame(quadro);
    if (en.isIntersecting) { antes = performance.now(); quadro = requestAnimationFrame(passo); }
  }).observe(secao);
})();
