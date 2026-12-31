// Um bando de gaivotas cruza o céu da trajetória uma única vez e some da tela.
(function () {
  const secao = document.getElementById('trajetoria');
  if (!secao || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const NS = 'http://www.w3.org/2000/svg';
  const sorte = (a, b) => a + Math.random() * (b - a);
  const ceu = document.createElementNS(NS, 'svg');
  ceu.setAttribute('class', 'birds');
  ceu.setAttribute('aria-hidden', 'true');

  // formação: atraso em px atrás da líder, altura a partir do topo da seção, envergadura
  const LARGO = [[0, 112, 58], [90, 80, 42], [120, 148, 40], [210, 62, 32], [260, 128, 46], [350, 100, 28]];
  const ESTREITO = [[0, 100, 40], [70, 74, 28], [110, 134, 26], [180, 98, 22]];
  const DURACAO = 8; // segundos para cruzar a tela
  let aves = [], antes = 0, tempo = 0;

  function montar() {
    aves = (window.innerWidth > 900 ? LARGO : ESTREITO).map(([atraso, y, env]) => {
      const g = document.createElementNS(NS, 'g'), corpo = document.createElementNS(NS, 'path');
      corpo.setAttribute('fill', '#17301f');
      g.append(corpo);
      ceu.append(g);
      return { g, corpo, atraso, x: -80, y, k: env / 100, fase: sorte(0, 6), bate: 1, alvo: 1, ate: sorte(1, 2.2), ritmo: sorte(7.5, 9.5), t: sorte(0, 20) };
    });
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
    const x = a.x + Math.sin(a.t * 0.91) * 5;
    const y = a.y + Math.sin(a.t * 0.53) * 9 - s * f * 2.4 - tempo * 6; // sobe aos poucos
    a.g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(Math.sin(a.t * 0.41) * 7).toFixed(1)}) scale(${a.k})`);
  }

  function passo(agora) {
    const dt = Math.min(0.05, (agora - antes) / 1000 || 0);
    antes = agora;
    tempo += dt;
    const largura = ceu.clientWidth, velocidade = (largura + 500) / DURACAO;
    for (const a of aves) {
      a.t += dt;
      a.ate -= dt;
      if (a.ate <= 0) {
        a.alvo = a.alvo ? 0 : 1;
        a.ate = a.alvo ? sorte(0.8, 1.8) : sorte(0.6, 1.6);
      }
      a.bate += (a.alvo - a.bate) * Math.min(1, dt * 4);
      a.fase += dt * a.ritmo * (0.35 + 0.65 * a.bate);
      a.x = -70 + velocidade * tempo - a.atraso;
      pinta(a);
    }
    if (aves.every(a => a.x > largura + 70)) ceu.remove();
    else requestAnimationFrame(passo);
  }

  // só na primeira vez que o título da seção aparece
  const olho = new IntersectionObserver(([en]) => {
    if (!en.isIntersecting) return;
    olho.disconnect();
    secao.append(ceu);
    montar();
    antes = performance.now();
    requestAnimationFrame(passo);
  }, { rootMargin: '0px 0px -20% 0px' });
  olho.observe(secao.querySelector('.sec-head'));
})();
