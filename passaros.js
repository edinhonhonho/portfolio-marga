// Um bando de gaivotas cruza o céu da trajetória uma única vez e some da tela.
(function () {
  const secao = document.getElementById('trajetoria');
  if (!secao || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const NS = 'http://www.w3.org/2000/svg';
  const sorte = (a, b) => a + Math.random() * (b - a);

  // A gaivota é modelada em três dimensões (x para a frente, y para quem olha, z para cima)
  // e projetada na tela, vista de leve por cima. Assim a asa continua inteira em qualquer posição.
  const GUINADA = 0.5, ALTURA = 0.6;
  const tela = ([x, y, z]) => {
    const lado = x * Math.cos(GUINADA) - y * Math.sin(GUINADA), fundo = x * Math.sin(GUINADA) + y * Math.cos(GUINADA);
    return [lado, -(z * Math.cos(ALTURA) - fundo * Math.sin(ALTURA))];
  };
  // curva suave fechada que passa pelos pontos; quinas marcadas ficam vivas
  function curva(pontos, quinas = []) {
    const n = pontos.length, f = v => v.toFixed(1);
    let d = `M${f(pontos[0][0])} ${f(pontos[0][1])}`;
    for (let i = 0; i < n; i++) {
      const [a, b, c, e] = [i - 1, i, i + 1, i + 2].map(j => pontos[(j + n) % n]);
      const k1 = quinas.includes(i) ? 0 : 1 / 6, k2 = quinas.includes((i + 1) % n) ? 0 : 1 / 6;
      d += `C${f(b[0] + (c[0] - a[0]) * k1)} ${f(b[1] + (c[1] - a[1]) * k1)} ${f(c[0] - (e[0] - b[0]) * k2)} ${f(c[1] - (e[1] - b[1]) * k2)} ${f(c[0])} ${f(c[1])}`;
    }
    return d + 'Z';
  }

  // planta da asa: [posição na envergadura, bordo de ataque, bordo de fuga]
  const PLANTA = [[0, 17, -20], [0.2, 23, -17], [0.42, 27, -12], [0.62, 19, -13], [0.78, 9, -17], [0.9, -3, -21]];
  const ENVERGADURA = 108, PUNHO = 0.42, PONTA = [1, -24];
  function ponto(lado, s, x, ombro, mao, recuo) {
    const dentro = Math.min(s, PUNHO), fora = Math.max(0, s - PUNHO);
    return tela([x - fora * recuo, lado * (5 + (dentro * Math.cos(ombro) + fora * Math.cos(mao)) * ENVERGADURA),
      4 + (dentro * Math.sin(ombro) + fora * Math.sin(mao)) * ENVERGADURA]);
  }
  function asa(lado, fase, batida) {
    const t = fase * Math.PI * 2;
    const ombro = 0.24 * (1 - batida) + (0.14 + 0.6 * Math.sin(t)) * batida;
    const mao = -0.02 * (1 - batida) + (0.02 + 0.82 * Math.sin(t - 0.9)) * batida;
    const recuo = 9 + 22 * batida * Math.max(0, Math.cos(t)); // a mão recolhe na subida
    const ataque = PLANTA.map(([s, x]) => ponto(lado, s, x, ombro, mao, recuo));
    const fuga = PLANTA.map(([s, , x]) => ponto(lado, s, x, ombro, mao, recuo));
    const bico = ponto(lado, PONTA[0], PONTA[1], ombro, mao, recuo);
    return [
      curva([...ataque, bico, ...fuga.slice().reverse()], [0, ataque.length, ataque.length * 2]),
      curva([...ataque.slice(4), bico, ...fuga.slice(4).reverse()], [0, 2, 4]),
    ];
  }

  const perfil = [[44, 11], [37, 18], [27, 15], [8, 13], [-18, 9], [-36, 4], [-36, -3], [-14, -10], [8, -13], [26, -9], [39, -1]].map(([x, z]) => tela([x, 0, z]));
  const CORPO = curva(perfil);
  const CAUDA = curva([[-28, 0, 4], [-55, 14, 2], [-60, 0, 2], [-55, -14, 2]].map(tela), [1, 2, 3]);
  const BICO = curva([[43, 0, 11], [58, 0, 6], [56, 0, 3], [42, 0, 4]].map(tela), [0, 1, 2, 3]);
  const OLHO = tela([37, 4, 10]);

  function criar(pai) {
    const g = document.createElementNS(NS, 'g');
    const el = (tag, attrs) => {
      const e = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
      g.append(e);
      return e;
    };
    const traco = { stroke: '#3a4a55', 'stroke-width': 1.3, 'stroke-linejoin': 'round' };
    const longe = [el('path', { fill: '#93a1ab', ...traco }), el('path', { fill: '#2a343c' })];
    el('path', { fill: '#fff', d: CAUDA, ...traco });
    el('path', { fill: '#fff', d: CORPO, ...traco });
    el('path', { fill: '#e3a21a', d: BICO });
    el('circle', { fill: '#1f2a32', cx: OLHO[0], cy: OLHO[1], r: 2.2 });
    const perto = [el('path', { fill: '#bac6ce', ...traco }), el('path', { fill: '#1f2a32' })];
    pai.append(g);
    const bater = (fase, batida) => [[-1, longe], [1, perto]].forEach(([lado, partes]) =>
      asa(lado, fase, batida).forEach((d, i) => partes[i].setAttribute('d', d)));
    return { g, bater };
  }

  // formação: atraso em px atrás da líder, altura a partir do topo do céu (acima do título), tamanho
  const LARGO = [[0, 112, 104], [150, 92, 80], [220, 138, 70], [370, 104, 56]];
  const ESTREITO = [[0, 104, 72], [110, 78, 54], [190, 128, 46]];
  const DURACAO = 9; // segundos para cruzar a tela
  const ceu = document.createElementNS(NS, 'svg');
  ceu.setAttribute('class', 'birds');
  ceu.setAttribute('aria-hidden', 'true');
  let aves = [], antes = 0, tempo = 0;

  function passo(agora) {
    const dt = Math.min(0.05, (agora - antes) / 1000 || 0);
    antes = agora;
    tempo += dt;
    const largura = ceu.clientWidth, velocidade = (largura + 500) / DURACAO;
    for (const a of aves) {
      a.ate -= dt;
      if (a.ate <= 0) {
        a.batendo = !a.batendo;
        a.ate = a.batendo ? sorte(1.4, 2.6) : sorte(0.6, 1.2);
      }
      a.batida += ((a.batendo ? 1 : 0) - a.batida) * Math.min(1, dt * 4); // transição entre bater e planar
      a.fase += dt * a.ritmo * (0.25 + 0.75 * a.batida);
      const x = -100 + velocidade * tempo - a.atraso;
      const y = a.y + Math.sin(tempo * 1.3 + a.atraso) * 7 - Math.sin(a.fase * Math.PI * 2) * 3 * a.batida - tempo * 6;
      a.g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(-6 + Math.sin(tempo + a.atraso) * 3).toFixed(1)}) scale(${a.tam / 150})`);
      a.bater(a.fase, a.batida);
    }
    if (aves.every(a => -100 + velocidade * tempo - a.atraso > largura + 20)) ceu.remove();
    else requestAnimationFrame(passo);
  }

  // só na primeira vez que o título da seção aparece
  const olho = new IntersectionObserver(([en]) => {
    if (!en.isIntersecting) return;
    olho.disconnect();
    secao.append(ceu);
    aves = (window.innerWidth > 900 ? LARGO : ESTREITO).map(([atraso, y, tam]) =>
      ({ ...criar(ceu), atraso, y, tam, fase: Math.random(), batendo: true, batida: 1, ate: sorte(0.8, 2), ritmo: sorte(1.5, 1.9) }));
    antes = performance.now();
    requestAnimationFrame(passo);
  }, { rootMargin: '0px 0px -20% 0px' });
  olho.observe(secao.querySelector('.sec-head'));
})();
