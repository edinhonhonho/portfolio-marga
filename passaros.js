// Um bando atravessa a tela quando a trajetória aparece.
(function () {
  const alvo = document.getElementById('trajetoria');
  if (!alvo || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const sorte = (a, b) => a + Math.random() * (b - a);
  let voando = false, dentro = false;

  function bando() {
    voando = true;
    const ceu = document.createElement('div');
    ceu.className = 'birds';
    ceu.setAttribute('aria-hidden', 'true');
    document.body.append(ceu);
    const W = window.innerWidth, H = window.innerHeight, base = sorte(0.35, 0.6) * H;
    const voos = Array.from({ length: W > 640 ? 11 : 6 }, (_, i) => {
      const s = sorte(30, 62);
      ceu.insertAdjacentHTML('beforeend', `<svg width="${s}" height="${s / 2}" viewBox="0 0 40 20"><path d="M1 9Q11 0 20 10Q29 0 39 9Q29 5 20 14Q11 5 1 9Z"/></svg>`);
      const ave = ceu.lastElementChild;
      ave.firstElementChild.style.animationDelay = `${-Math.random()}s`;
      const y = base + sorte(-H * 0.22, H * 0.22), sobe = sorte(H * 0.15, H * 0.4), onda = sorte(10, 34);
      const quadros = Array.from({ length: 9 }, (_, k) => {
        const t = k / 8;
        return { transform: `translate(${-60 + (W + 120) * t}px, ${y - sobe * t + Math.sin(t * Math.PI * 3 + i) * onda}px)` };
      });
      ave.style.transform = 'translate(-60px, 0)';
      return ave.animate(quadros, { duration: sorte(4200, 6800), delay: sorte(0, 1400), fill: 'both', easing: 'linear' }).finished;
    });
    Promise.all(voos).then(() => { ceu.remove(); voando = false; });
  }

  new IntersectionObserver(([en]) => {
    if (en.isIntersecting && !dentro && !voando) bando();
    dentro = en.isIntersecting;
  }, { rootMargin: '-30% 0px -30% 0px' }).observe(alvo);
})();
