// Um bando atravessa a tela quando a trajetória aparece.
(function () {
  const alvo = document.getElementById('trajetoria');
  if (!alvo || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const sorte = (a, b) => a + Math.random() * (b - a);
  let voando = false, dentro = false;

  // asa em quatro posições; o SMIL interpola entre elas
  const ASA = ['M62 34C60 20 48 6 22 0C34 12 36 26 40 36Z', 'M62 34C52 28 34 24 6 28C22 34 32 37 40 38Z',
    'M62 36C56 48 46 60 26 66C32 54 34 44 40 38Z', 'M62 34C52 28 34 24 6 28C22 34 32 37 40 38Z'];
  const asa = (dur, cor, extra) => `<path fill="${cor}" d="${ASA[0]}" ${extra}><animate attributeName="d" dur="${dur}s" repeatCount="indefinite" values="${[...ASA, ASA[0]].join(';')}"/></path>`;
  const ave = (s, dur) => `<svg width="${s}" height="${s * 0.7}" viewBox="0 0 100 70">
    ${asa(dur, '#7fa888', 'transform="translate(9 -3)"')}
    <path fill="#0f3d19" d="M2 30C14 33 26 34 38 34C48 31 62 29 72 31C76 26 85 26 88 32L99 35L88 37C82 43 68 46 54 44C40 43 28 40 20 40L4 46L14 37Z"/>
    ${asa(dur, '#1c5a29', '')}
    <circle cx="83" cy="32" r="1.6" fill="#fff"/></svg>`;

  function bando() {
    voando = true;
    const ceu = document.createElement('div');
    ceu.className = 'birds';
    ceu.setAttribute('aria-hidden', 'true');
    document.body.append(ceu);
    const W = window.innerWidth, H = window.innerHeight, base = sorte(0.35, 0.6) * H;
    const grande = W > 640, n = grande ? 7 : 4;
    // formação solta: cada ave segue a líder um pouco atrás, alternando os lados
    const voos = Array.from({ length: n }, (_, i) => {
      const fila = Math.ceil(i / 2), lado = i % 2 ? -1 : 1;
      const s = (grande ? 58 : 40) - fila * 5 + sorte(-3, 3);
      ceu.insertAdjacentHTML('beforeend', ave(s, sorte(0.7, 0.9)));
      const el = ceu.lastElementChild;
      const atrasoX = fila * (grande ? 74 : 46) + sorte(-12, 12), afasta = lado * fila * (grande ? 34 : 24) + sorte(-10, 10);
      const quadros = Array.from({ length: 13 }, (_, k) => {
        const t = k / 12;
        const x = -80 + (W + 160 + 4 * 74) * t - atrasoX;
        const y = base - H * 0.28 * t + Math.sin(t * Math.PI * 2 + i * 0.5) * 16 + afasta;
        return { transform: `translate(${x}px, ${y}px) rotate(${-6 - Math.cos(t * Math.PI * 2 + i * 0.5) * 5}deg)` };
      });
      el.style.transform = 'translate(-90px, 0)';
      return el.animate(quadros, { duration: 7500, delay: fila * 90, fill: 'both', easing: 'linear' }).finished;
    });
    Promise.all(voos).then(() => { ceu.remove(); voando = false; });
  }

  new IntersectionObserver(([en]) => {
    if (en.isIntersecting && !dentro && !voando) bando();
    dentro = en.isIntersecting;
  }, { rootMargin: '-30% 0px -30% 0px' }).observe(alvo);
})();
